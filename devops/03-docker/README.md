# Lesson 3: Docker

**The picture.** A shipping container. Whatever is inside, the ship, the crane and the truck handle it the same way. Docker does that for programs: the program and everything it needs travel in one box, and the box runs the same on your PC, on a GitHub machine and on a server.

- An **image** is the packed box: read-only, ready to ship.
- A **container** is a box that is open and running. One image can run as many containers.
- A **Dockerfile** is the packing list: the steps that make the image.
- A **registry** (Docker Hub) is the warehouse images come from.

The box you pack is the **GitSwitch download site**: a web page with a download button per system, served by Nginx (lesson 5 explains Nginx).

About an hour. Docker Desktop must be running (Start menu → Docker Desktop).

---

## Part 1: look around

In Ubuntu:

    docker version          # the docker command, and Docker Desktop's engine behind it
    docker ps               # running containers
    docker image ls         # images on this PC

`docker image ls` also shows images from your other projects. Leave those alone; this course only adds and removes its own (`gitswitch-...`).

---

## Part 2: read the packing list

    cd /mnt/d/GitSwitch/devops/site
    cat Dockerfile

It has two **stages**:

1. **build** starts from Alpine Linux (a 4 MB system), copies the page templates and runs `build-site.sh`, which fills in the version and writes the download links.
2. The image you run starts from **Nginx** and copies in only the finished files. Stage 1's tools stay behind, so the image stays small.

Lines worth noticing:

| Line | Meaning |
|---|---|
| `FROM nginx:1.30.8-alpine` | start from this image, an exact version |
| `ARG VERSION=""` | a setting you can pass at build time |
| `COPY --from=build ...` | take files from stage 1 |
| `RUN nginx -t` | test the Nginx settings now: a mistake stops the build instead of the site |
| `HEALTHCHECK ...` | Docker asks `/health` every 10 seconds |

---

## Part 3: build, run, look inside

    docker build -t gitswitch-site:0.2.4 .

`-t` gives the image a name and a tag (the tag is the version). The `.` means "the files in this folder". Run the same command again: it finishes at once, because every step is **cached**.

    docker run -d --name my-site -p 127.0.0.1:8081:80 gitswitch-site:0.2.4

- `-d`: run in the background.
- `-p 127.0.0.1:8081:80`: your PC's port 8081 (this computer only) leads to port 80 inside the container.

Open http://localhost:8081: the download page. Wait 10 seconds, then:

    docker ps

    NAMES     IMAGE                  STATUS                    PORTS
    my-site   gitswitch-site:0.2.4   Up 12 seconds (healthy)   127.0.0.1:8081->80/tcp

`(healthy)` is the HEALTHCHECK's answer. Now look inside the running box:

    docker exec my-site ls /usr/share/nginx/html
    docker exec my-site cat /etc/nginx/site/downloads.conf

The first shows the four files of the site. The second shows the links `build-site.sh` wrote, one per installer:

    location = /download/windows { return 302 https://github.com/Kshitijkb28/GitSwitch/releases/download/v0.2.4/GitSwitch_0.2.4_x64-setup.exe; }

And its log, one JSON line per request:

    docker logs --tail 3 my-site

**In GitSwitch's Ports page**, port 8081 belongs to `com.docker.backend`: Docker Desktop holds the port on Windows and carries each connection into the container.

---

## Part 4: test it like a pipeline does

    sh smoke-test.sh http://127.0.0.1:8081

    ok    /health says ok
    ok    the page shows GitSwitch 0.2.4
    ...
    RESULT: all 15 checks passed

This same script runs in Jenkins (lesson 4), in GitHub Actions (lesson 2) and against Kubernetes (lesson 6).

Clean up:

    docker stop my-site
    docker rm my-site

---

## Part 5: Docker Compose

Typing `docker run` with every option gets long. **Compose** keeps the options in a file, `compose.yaml`:

    cat compose.yaml
    docker compose up --build -d     # build if needed, start
    docker compose ps
    docker compose logs -f           # each request as it arrives; Ctrl+C stops watching
    docker compose down              # stop and remove

The later lessons are all Compose files: Jenkins (1 container), monitoring (6), ELK (5).

---

## Part 6: another version from the same packing list

    docker build --build-arg VERSION=0.2.3 -t gitswitch-site:0.2.3 .
    docker run -d --name old-site -p 127.0.0.1:8086:80 gitswitch-site:0.2.3

http://localhost:8086 says 0.2.3 and links to 0.2.3's installers. Same Dockerfile, different setting. Lesson 6 updates from one to the other without stopping the site. Then:

    docker rm -f old-site

---

## Part 7 (optional, long): GitSwitch's own Dockerfile

The project's main `Dockerfile` (in `D:\GitSwitch`) builds GitSwitch itself for Linux, with three targets: `builder` (the .deb, .rpm and AppImage installers), `app` (the built app, shown in your browser) and `dev`. Read it: it's the same ideas, bigger. Building it compiles all of GitSwitch's Rust code, which takes 30 minutes or more and about 4 GB of memory, so it's optional:

    cd /mnt/d/GitSwitch
    docker compose run --rm builder     # the installers land in dist-linux/

---

## Check

Tell Claude **"lesson 3 done"**. Claude checks that the images `gitswitch-site:0.2.4` and `gitswitch-site:0.2.3` exist and that no `my-site` or `old-site` container is left running.

## Words

- **image, container, Dockerfile, registry**: see the top
- **tag**: an image's version name (`:0.2.4`)
- **stage**: one `FROM` section of a Dockerfile
- **cache**: Docker reuses steps that haven't changed
- **port mapping** (`-p`): a door from your PC into the container
- **volume**: a folder that outlives the container (lessons 4, 7 and 8 use them)
- **Compose**: containers and their options, written in a file
