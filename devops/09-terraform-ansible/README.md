# Lesson 9: Terraform and Ansible, on your PC

**The picture.** Furnishing an office.

- **Terraform** is the order form. You write down "1 desk, 2 chairs, 1 lamp" and send it. Send the same form again and nothing new arrives. Change it to "3 chairs" and only one chair arrives. The form is the truth about what should exist.
- **Ansible** is the person who sets up each desk with a checklist: plug in the lamp, put the screen there, install the phone. For each point it first looks: already done? Then it skips it.

In the cloud, Terraform's form orders real servers from AWS or Azure, and that costs money. Here it orders stand-in "servers" from Docker: plain Ubuntu containers you reach over SSH. The commands and the ideas are the same; only the provider changes.

About an hour. Tools: `bash /mnt/d/GitSwitch/devops/tools/install-tools.sh` (lesson 6's Part 0), then a new Ubuntu window.

| Folder | What's there |
|---|---|
| `server/` | the stand-in server: Ubuntu, SSH (key only, no passwords), a `deploy` user |
| `terraform/main.tf` | the order form: a key, a network, the server image, N servers, and the list Ansible reads |
| `ansible/site.yml` | the checklist (a **playbook**): make a server a GitSwitch download site |

---

## Part 1: Terraform makes the servers

    cd /mnt/d/GitSwitch/devops/09-terraform-ansible/terraform
    terraform init

`init` downloads the **providers**, the plugins that know how to talk to Docker, make keys and write files:

    - Installed hashicorp/local v2.9.1 (signed by HashiCorp)
    - Installed kreuzwerker/docker v4.7.0 (self-signed, key ID 0DCE698927DAF8EC)
    - Installed hashicorp/tls v4.4.2 (signed by HashiCorp)

The exact versions and their checksums are written to `.terraform.lock.hcl`, which is committed: everyone gets the same providers.

    terraform plan

    # docker_container.web[0] will be created
    # docker_image.server will be created
    # docker_network.lab will be created
    # local_file.inventory will be created
    # local_sensitive_file.deploy_key will be created
    # tls_private_key.deploy will be created
    Plan: 6 to add, 0 to change, 0 to destroy.

`plan` changes nothing; it shows what `apply` would do. Read it before every apply.

    terraform apply          # type yes

    Apply complete! Resources: 6 added, 0 changed, 0 destroyed.

    servers = [
      {
        "name" = "web-1"
        "site" = "http://localhost:8088"
        "ssh" = "ssh -i ~/.ssh/gitswitch-lab -p 2322 deploy@127.0.0.1"
      },
    ]

Log in to your new server with that line: `hostname` says `web-1`; `exit` leaves. The first time, ssh asks whether you trust this server's key: type `yes`. After a destroy and a new apply, the server has a new key and ssh refuses ("REMOTE HOST IDENTIFICATION HAS CHANGED"): it can't tell a rebuilt server from an impostor. For the lab, `ssh-keygen -R "[127.0.0.1]:2322"` makes it forget the old key. Terraform also wrote `../ansible/inventory.ini`, the list of servers for Ansible. Have a look.

Terraform remembers what it made in `terraform.tfstate`. That file holds the private key too, which is why it never goes into git (`devops/.gitignore`).

**Why port 2322?** The first try used 2222 and failed: `ports are not available: exposing port TCP 127.0.0.1:2222`. Something on this PC already listened there: a Windows SSH service. GitSwitch's **Ports** page shows who holds any port; the lab moved to 2322.

---

## Part 2: Ansible sets them up

    cd ../ansible
    ansible-playbook -i inventory.ini site.yml

Each task prints `ok` (already as it should be) or `changed` (Ansible did it). At the end, the playbook runs the site's smoke test against the server:

    "msg": "RESULT: all 15 checks passed"

    PLAY RECAP
    web-1   : ok=15   changed=9    unreachable=0    failed=0

It installed Nginx, put the site's settings and pages in place and started it: http://localhost:8088. The bottom line says "answered by web-1": Ubuntu's own Nginx, on a server, set up by a checklist. Now run the very same command again:

    web-1   : ok=14   changed=0    unreachable=0    failed=0

**changed=0**: everything was already right, so Ansible did nothing. This property is called **idempotent**, and it's what makes a playbook safe to run any time.

---

## Part 3: one more server

    cd ../terraform
    terraform apply -var servers=2

    Plan: 2 to add, 0 to change, 1 to destroy.

Two to add: `web-2`, and a new `inventory.ini` (the old one is the one destroyed: Terraform replaces a file to change it). Then:

    cd ../ansible
    ansible-playbook -i inventory.ini site.yml

    web-1   : ok=14   changed=0    unreachable=0    failed=0
    web-2   : ok=14   changed=9    unreachable=0    failed=0

Ansible left web-1 alone and set up only web-2: http://localhost:8089 says "answered by web-2".

(The playbook's first step waits for SSH: a server Terraform has just made needs a few seconds. Without that wait, web-2 was "unreachable" the first time this was tried.)

---

## Part 4: remove it all

    cd ../terraform
    terraform destroy -var servers=2        # type yes

    Destroy complete! Resources: 7 destroyed.

The servers, the network, the image, the key in `~/.ssh` and `inventory.ini` are gone. The form (`main.tf`) stays: `terraform apply` brings it all back in about 10 seconds.

---

## And in the cloud?

The same steps against AWS: the provider becomes `hashicorp/aws`, the server resource becomes `aws_instance` (a virtual machine of a chosen size and region), the network becomes a VPC and a security group, and the playbook doesn't change at all. It costs money from the first minute, so it only happens with your own AWS or Azure account and your OK.

---

## Check

Tell Claude **"lesson 9 done"**, with the `PLAY RECAP` lines of your second playbook run.

## Words

- **infrastructure as code**: servers and networks described in files
- **provider**: Terraform's plugin for one service (Docker, AWS, Azure, ...)
- **resource**: one thing Terraform makes (a container, a key, a file)
- **plan, apply, destroy**: preview, make it so, remove it all
- **state**: Terraform's record of what it made (`terraform.tfstate`)
- **inventory**: Ansible's list of servers
- **playbook, task, handler**: the checklist, one point of it, a task that runs only when another changed something (here: reload Nginx)
- **idempotent**: running it again changes nothing
