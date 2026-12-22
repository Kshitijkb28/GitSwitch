# DevOps Lab

Learning DevOps from zero on a real project: GitSwitch.

The lessons use `/mnt/d/GitSwitch` (`D:\GitSwitch` on Windows). If your clone is somewhere else, use that path instead.

Every lesson has the same three steps:

1. **The idea**, in plain words.
2. **Do it** on GitSwitch, on your own PC.
3. **Check it**: you run the check, Claude looks at the result.

## The lessons

| # | Lesson | You learn | You do | Memory |
|---|---|---|---|---|
| 0 | [What DevOps is](00-what-is-devops/README.md) | the idea, the loop, where each tool fits | look at GitSwitch's own 0.2.4 pipeline | |
| 1 | [Linux basics](01-linux-basics/README.md) | the terminal, files, permissions, processes, ports, scripts | a script that reports on the project | |
| 2 | [Git, GitHub, GitHub Actions](02-github-actions/README.md) | commits, branches, tags, workflows, jobs, matrix, secrets | read build.yml; the lab's own workflow | |
| 3 | [Docker](03-docker/README.md) | images, containers, Dockerfiles, Compose | build and run the download site | 10 MB |
| 4 | [Jenkins](04-jenkins/README.md) | a CI server you run yourself, pipelines as code | GitSwitch's checks + the site, on Jenkins | 1 GB |
| 5 | [Nginx](05-nginx/README.md) | web servers, redirects, logs, reverse proxies | the site's settings; a proxy in front of two copies | 10 MB |
| 6 | [Kubernetes](06-kubernetes/README.md) | pods, deployments, services, rolling updates | the site on a kind cluster, 3 copies | 700 MB |
| 7 | [Prometheus + Grafana](07-prometheus-grafana/README.md) | metrics, exporters, dashboards, alerts | watch the site, fire an alarm | 500 MB |
| 8 | [ELK](08-elk/README.md) | collecting and searching logs | search the site's logs in Kibana | about 4 GB |
| 9 | [Terraform + Ansible](09-terraform-ansible/README.md) | infrastructure as code, configuration | make servers, set them up, scale, destroy | 150 MB |

Lessons 3 to 9 all use one small app: the **GitSwitch download site** (`site/`). It's a page with a download button per system, served by Nginx. Each download link redirects to the installer on GitHub, so the site's own logs count downloads.

## Before lessons 3 to 9

- **Docker Desktop** running (Start menu → Docker Desktop). Ubuntu reaches it by itself.
- **The tools**, once, for lessons 6 and 9: `bash /mnt/d/GitSwitch/devops/tools/install-tools.sh`, then open a new Ubuntu window. It installs kind, kubectl, Terraform and Ansible for your user only, and checks every download's checksum.
- **One lesson at a time.** Each lesson ends with a "stop it" step; do it, and the memory comes back.

## The ports, all on "this computer only" (127.0.0.1)

| Port | What | Lesson |
|---|---|---|
| 8080 | Python's test server | 1 |
| 8081 | the download site | 3, 5 |
| 8082 | the site on Kubernetes | 6 |
| 8083, 9090, 3001 | the site, Prometheus, Grafana | 7 |
| 8084, 9200, 5601 | the site, Elasticsearch, Kibana | 8 |
| 8085 | the reverse proxy | 5 |
| 8086 | the site, version 0.2.3 | 3 |
| 8088, 8089 / 2322, 2323 | the Terraform servers: website / SSH | 9 |
| 8090 | Jenkins | 4 |

GitSwitch's **Ports** page shows each of them while a lesson runs. A container's port belongs to `com.docker.backend`: Docker Desktop holds it on Windows and passes each connection into the container.

## What's where

| Folder | What |
|---|---|
| `site/` | the download site: pages, Nginx settings, Dockerfile, `build-site.sh`, `smoke-test.sh` |
| `tools/` | `install-tools.sh` (the lab's tools), `traffic.sh` (pretend visitors) |
| `0N-.../` | one folder per lesson: its README and its files |
| `../.github/workflows/devops-lab.yml` | the lab's own GitHub Actions workflow (lesson 2) |

## Ground rules

- This folder is on `main`. Lab changes go through a pull request, like any other change.
- Nothing is committed or pushed without asking you first.
- No passwords, keys or tokens here: the repository is public. The passwords the lab makes (Jenkins), Terraform's state and the lab's SSH key stay on your PC (`.gitignore`).
- Every image and tool is pinned to an exact version, so the lab builds the same way next month.
- Lesson 9's cloud part (AWS or Azure) costs money: only with your own account and your OK.
