# Lesson 5: Nginx

**The picture.** A receptionist at the door of a building. Every visitor says which room they want. The receptionist sends them to the room (a file), says "that moved, go to this address instead" (a redirect), says "no such room" (404), and writes every visitor in the guest book (the log). A **web server** like Nginx is that receptionist; **Apache** is another one.

A **reverse proxy** is a receptionist for other receptionists: visitors only ever talk to the one at the front door, who passes each request to one of several people behind and hands back the answer.

About an hour. Docker Desktop must be running.

---

## Part 1: start the site and read its settings

    cd /mnt/d/GitSwitch/devops/site
    docker compose up --build -d
    cat nginx/site.conf

Open http://localhost:8081. `site.conf` is the whole behaviour of the site. Each `location` block handles one kind of address:

| Block | Handles | Answer |
|---|---|---|
| `location /` | the pages | the file, or 404 |
| `include .../downloads.conf` | `/download/windows`, `/download/macos`, ... | **302**: a redirect to the file on GitHub |
| `location = /health` | "are you alive?" | `ok`, not logged |
| `location = /whoami` | "which copy answered?" | the server's name |
| `error_page 404 /404.html` | anything unknown | the friendly 404 page |

Above them: `server_tokens off` (don't announce the Nginx version) and four `add_header` lines, the **security headers** that tell browsers what the page may do.

The second `server` block listens on port 8080 for `/nginx_status`: Nginx's own counters, which lesson 7's exporter reads. Port 8080 is never published, so only programs next to the site reach it.

---

## Part 2: ask it questions with curl

`curl -i` prints the answer's headers and body; `curl -I` only the headers.

    curl -i http://127.0.0.1:8081/health

    HTTP/1.1 200 OK
    Server: nginx
    Content-Type: text/plain
    X-Content-Type-Options: nosniff
    X-Frame-Options: DENY
    Referrer-Policy: no-referrer
    Content-Security-Policy: default-src 'self'; script-src 'none'; frame-ancestors 'none'

    ok

`Server: nginx` with no version: that's `server_tokens off`.

    curl -I http://127.0.0.1:8081/download/windows

    HTTP/1.1 302 Moved Temporarily
    Location: https://github.com/Kshitijkb28/GitSwitch/releases/download/v0.2.4/GitSwitch_0.2.4_x64-setup.exe

**302** says "it's over there"; a browser then fetches the `Location`. The installer itself comes from GitHub, but the visit was written in *this* site's log. That's how lessons 7 and 8 count downloads per system.

    curl -i http://127.0.0.1:8081/nope | head -1        # HTTP/1.1 404 Not Found
    curl http://127.0.0.1:8081/whoami                   # the container's name

---

## Part 3: the guest book

    docker compose logs --tail 2

    {"time":"2026-12-01T11:03:34+00:00","client":"172.17.0.1","method":"HEAD","uri":"/download/windows","status":302,"bytes":0,"seconds":0.000,"referrer":"","browser":"curl/8.5.0","server":"32363f418198"}

One line per request, as JSON. The format is defined in `nginx/00-log-formats.conf`. `seconds` is how long Nginx took: under a millisecond here.

---

## Part 4: break it on purpose

Open `nginx/site.conf` in VS Code (`D:\GitSwitch\devops\site\nginx\site.conf`), change `server_tokens off;` to `server_tokenz off;`, save, and rebuild:

    docker compose up --build -d

    nginx: [emerg] unknown directive "server_tokenz" in /etc/nginx/conf.d/default.conf:15
    nginx: configuration file /etc/nginx/nginx.conf test failed

The build stopped at `RUN nginx -t`, and **the running site was not touched**: a broken setting never reached it. Change it back, rebuild, and it works again.

Not every mistake is caught this way. Delete the `;` after `index index.html` instead: Nginx reads the next line as more index file names, prints a warning and passes the test. That's why the site also has `smoke-test.sh`: each check catches what the one before can't. Put the `;` back.

---

## Part 5: a reverse proxy in front of two copies

    docker compose down                  # stop the single site first
    cd ../05-nginx
    cat proxy.conf
    docker compose up -d --build

Three containers: `proxy`, `site-a`, `site-b`. Only the proxy has a port on your PC (8085). Ask who answers:

    for i in 1 2 3 4 5 6 7 8; do curl -s http://127.0.0.1:8085/whoami; done

    site-a
    site-b
    site-a
    site-b
    ...

The proxy takes turns ("round robin"). Now stop one copy and ask again:

    docker compose stop site-b
    for i in 1 2 3 4; do curl -s http://127.0.0.1:8085/whoami; done

Every answer comes from `site-a`, and no visitor gets an error: the proxy notices site-b is gone and skips it. That's how one site stays up while a server is updated or broken. Kubernetes (lesson 6) does the same thing, by itself.

One line in `proxy.conf` is worth reading: `zone site_copies 64k;`. Nginx runs several worker processes, and without a shared zone each keeps its own turn counter, so every new connection starts at site-a. Without that line, every request in the loop above went to `site-a`.

    docker compose down

---

## Check

Tell Claude **"lesson 5 done"**, with the line `curl -I http://127.0.0.1:8081/download/macos` printed (start the site first with `docker compose up -d` in `devops/site`).

## Words

- **web server**: answers web requests (Nginx, Apache)
- **location**: a block of Nginx settings for some addresses
- **status code**: 200 OK, 302 moved, 404 not found, 500 server error
- **redirect**: an answer that says "go to this address instead"
- **header**: a line of information before the answer's body
- **reverse proxy**: the front door that passes requests to servers behind it
- **upstream**: the servers behind a proxy
- **round robin**: taking turns
