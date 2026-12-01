# Lesson 9: infrastructure as code, on your PC.
#
# In the cloud, Terraform rents servers from AWS or Azure. Here it makes the
# same kind of thing with Docker: a network, a server image and a number of
# "servers" (containers you reach over SSH), plus the key to log in with and
# the list of servers Ansible reads.
#
#   terraform init        download the providers named below (once)
#   terraform plan        show what would change, change nothing
#   terraform apply       make it so
#   terraform destroy     remove all of it

terraform {
  required_version = ">= 1.9"
  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.7"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.4"
    }
    local = {
      source  = "hashicorp/local"
      version = "~> 2.9"
    }
  }
}

# Talks to Docker Desktop through /var/run/docker.sock.
provider "docker" {}

variable "servers" {
  description = "How many servers to make."
  type        = number
  default     = 1

  # Two at most: their website ports are 8088 and 8089 (8090 is Jenkins').
  validation {
    condition     = var.servers >= 1 && var.servers <= 2
    error_message = "1 or 2 servers: each one is a container on your PC."
  }
}

# The key Ansible logs in with. The private half goes to ~/.ssh in Ubuntu.
# It is also stored in terraform.tfstate, one reason that file never goes
# into git (devops/.gitignore).
resource "tls_private_key" "deploy" {
  algorithm = "ED25519"
}

resource "local_sensitive_file" "deploy_key" {
  filename        = pathexpand("~/.ssh/gitswitch-lab")
  content         = tls_private_key.deploy.private_key_openssh
  file_permission = "0600"
}

resource "docker_network" "lab" {
  name = "gitswitch-lab"
}

resource "docker_image" "server" {
  name = "gitswitch-lab-server:1"

  build {
    context = "${path.module}/../server"
  }

  # Build again whenever a file of the server changes.
  triggers = {
    files = sha1(join("", [for f in fileset("${path.module}/../server", "*") : filesha1("${path.module}/../server/${f}")]))
  }
}

resource "docker_container" "web" {
  count    = var.servers
  name     = "gitswitch-web-${count.index + 1}"
  hostname = "web-${count.index + 1}"
  image    = docker_image.server.image_id
  env      = ["SSH_PUBLIC_KEY=${tls_private_key.deploy.public_key_openssh}"]

  networks_advanced {
    name = docker_network.lab.name
  }

  # SSH for Ansible, and the website. Both on this computer only.
  ports {
    internal = 22
    external = 2322 + count.index
    ip       = "127.0.0.1"
  }
  ports {
    internal = 80
    external = 8088 + count.index
    ip       = "127.0.0.1"
  }
}

# The list of servers, in the format Ansible reads.
resource "local_file" "inventory" {
  filename        = "${path.module}/../ansible/inventory.ini"
  file_permission = "0644"
  content = templatefile("${path.module}/inventory.tftpl", {
    servers  = [for i, c in docker_container.web : { name = c.hostname, ssh_port = 2322 + i, http_port = 8088 + i }]
    key_file = local_sensitive_file.deploy_key.filename
  })
}

output "servers" {
  description = "Each server: how to log in to it, and its website."
  value = [for i, c in docker_container.web : {
    name = c.hostname
    ssh  = "ssh -i ~/.ssh/gitswitch-lab -p ${2322 + i} deploy@127.0.0.1"
    site = "http://localhost:${8088 + i}"
  }]
}
