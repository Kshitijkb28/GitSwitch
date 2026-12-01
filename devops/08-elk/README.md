# Lesson 8: ELK (Elasticsearch, Logstash, Kibana)

**The picture.** A library. Every log line is a book arriving at the back door.

- **Logstash** is the librarian at the door: reads each book, writes a label (when, which download, which browser) and passes it on.
- **Elasticsearch** is the shelves and the card index: it stores every book and can find any of them in a moment.
- **Kibana** is the reading room: you ask "every macOS download in the last hour" and it shows them, or draws a chart.

Lesson 7 counted things (numbers over time). ELK keeps **every single request** and lets you search them: the tool you reach for when you need to know what exactly happened at 17:50.

About an hour. **It needs about 4 GB of free memory** (Kibana 1.8 GB, Elasticsearch 1.5 GB, Logstash 0.7 GB): close Chrome and other big apps first. GitSwitch's **Ports** page shows what's using memory too.

---

## Part 1: start it

    cd /mnt/d/GitSwitch/devops/08-elk
    docker compose up -d --build
    docker compose ps -a

Elasticsearch starts first; Logstash and Kibana wait until it is healthy; then a one-off helper, `kibana-setup`, tells Kibana where the logs are and stops. When this lesson was written, everything was ready after 132 seconds:

    elasticsearch: running Up 2 minutes (healthy)
    kibana: running Up About a minute (healthy)
    kibana-setup: exited Exited (0) 4 seconds ago
    logstash: running Up About a minute
    site: running Up 2 minutes (healthy)

`Exited (0)` is right for the helper: 0 means "done, no error". Its last words:

    docker compose logs kibana-setup

    kibana-setup: the data view "GitSwitch site logs" (site-logs-*) is ready

---

## Part 2: send visitors, follow one log line

    bash ../tools/traffic.sh http://127.0.0.1:8084 60

**The way a line travels:**

1. Nginx writes it to `/var/log/site/access.json`, a folder (a **volume**) the site and Logstash share.
2. Logstash reads it with `logstash/pipeline/site.conf`. `input`: follow the file. `filter`: use Nginx's time, work out the browser and system from the browser text, add `platform` to downloads. `output`: send it to Elasticsearch, one **index** per day.
3. Elasticsearch stores it with the types in `logstash/site-logs-template.json`: `client` is an IP address, `status` a number.

Ask Elasticsearch directly:

    curl -s 'http://127.0.0.1:9200/_cat/indices/site-logs-*?v'
    curl -s 'http://127.0.0.1:9200/site-logs-*/_count'
    curl -s 'http://127.0.0.1:9200/site-logs-*/_count?q=status:404'

When this lesson was written: 376 requests sent, **376 stored**, 41 of them 404. One stored request:

    {
      "@timestamp": "2026-12-01T12:19:49.000Z",
      "browser": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0",
      "client": "172.21.0.1",
      "method": "GET",
      "platform": "macos",
      "status": 302,
      "uri": "/download/macos",
      "visitor": {
        "name": "Chrome",
        "os": { "name": "Windows", "full": "Windows 10" },
        ...
      },
      ...
    }

Nginx only wrote the browser text. `platform` and everything under `visitor` were added by Logstash.

---

## Part 3: search in Kibana

Open http://localhost:5601 → menu (☰) → **Discover**. The data view at the top left is **GitSwitch site logs**; set the time at the top right to **Last 30 minutes**.

Kibana shows a pop-up, **"Your data is not secure"**. It's right: security is off in this lab, which only this PC can reach (127.0.0.1). A real server always has it on. Click **Dismiss**.

Type each search in the bar (it's **KQL**, Kibana's query language) and press Enter:

| Search | Finds |
|---|---|
| `platform : *` | every download (198 when this was written) |
| `platform : windows` | Windows downloads only |
| `status >= 400` | every mistake (the 404s) |
| `visitor.name : Firefox` | visitors using Firefox |
| `platform : * and visitor.os.name : Ubuntu` | downloads by Ubuntu users |

Click a line's arrow to see all its fields. On the left, click **platform** → **Visualize**: Kibana draws downloads by platform as a bar chart. When this was written: Windows 46, macOS 36, VS Code 29, AppImage 23, checksums 21, .msi 15, .deb 14, .rpm 14.

Lesson 7's dashboard showed *how many*; here every one of them is a line you can open.

---

## Part 4: stop it

    docker compose down -v      # -v also deletes the stored logs

The memory comes back at once.

---

## Check

Tell Claude **"lesson 8 done"**, with how many requests `status >= 400` found, and the bar chart's top two platforms.

## Words

- **log**: one line per event (here, per request)
- **pipeline** (Logstash): input → filter → output
- **index**: a collection of documents in Elasticsearch (here, one per day)
- **document**: one stored item: one request, with its fields
- **field, mapping**: a named value, and its type (ip, number, keyword)
- **data view**: which indices Kibana searches, and their time field
- **KQL**: Kibana Query Language, the search bar's language
- **aggregation**: counting by a field (Kibana's charts are aggregations)
