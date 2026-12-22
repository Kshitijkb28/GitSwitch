# Lesson 7: Prometheus and Grafana

**The picture.** A car's dashboard. Sensors measure speed, fuel and engine heat; a recorder keeps the readings; the dashboard shows them; a warning light comes on when something is wrong. For a website:

- **Exporters** are the sensors. Each answers one web page, `/metrics`, with numbers.
- **Prometheus** is the recorder. Every 10 seconds it reads ("scrapes") each exporter and keeps the history. Its **alert rules** are the warning lights.
- **Grafana** is the dashboard: graphs drawn from Prometheus' numbers.

This answers lesson 0's question, "which step is GitSwitch missing?": Monitor.

About an hour. The six containers use about 500 MB, 400 of it Grafana.

---

## Part 1: start everything

    cd /mnt/d/GitSwitch/devops/07-prometheus-grafana
    docker compose up -d --build

| Container | Role | Address |
|---|---|---|
| site | the download site, also logging to a shared folder | http://localhost:8083 |
| site-exporter | **our own** exporter: the site's log as numbers | inside only |
| nginx-exporter | NGINX's official exporter: Nginx's own counters | inside only |
| blackbox | visits `/health` from outside, like a visitor | inside only |
| prometheus | collects and keeps the numbers, checks the alerts | http://localhost:9090 |
| grafana | the dashboard | http://localhost:3001 |

Open http://localhost:3001: Grafana opens on the **GitSwitch site** dashboard, no login needed (looking is allowed, changing isn't). It's nearly empty: nobody has visited yet.

---

## Part 2: send visitors, watch the dashboard move

    bash ../tools/traffic.sh http://127.0.0.1:8083 120

For two minutes it pretends to be visitors: pages, downloads, mistyped addresses. (A download only follows the site's redirect, never GitHub's file, so nothing is downloaded.) Watch the dashboard, which refreshes every 10 seconds:

- **Is the site up?** "Up", from Blackbox's visits.
- **Downloads**, **Requests**: totals for the time range at the top right.
- **Answers per second, by status code**: 200 pages, 302 download links, 404 mistakes.
- **Downloads by platform**: Windows wins. When this lesson was written: 59 Windows, 35 macOS, 30 rpm, ... out of 218 downloads in 390 requests.
- **Answer time**: Nginx itself answers in under half a millisecond; the outside health check takes about 3 ms.

---

## Part 3: what an exporter is

An exporter is just a program that answers a web page with numbers. Look at ours, `site-exporter.py` (about 80 lines of Python: it reads the site's log and counts):

    docker compose exec site-exporter wget -qO- http://127.0.0.1:9180/metrics | grep -v '^#'

    site_requests_total{status="200"} 127
    site_requests_total{status="302"} 218
    site_requests_total{status="404"} 45
    site_downloads_total{platform="windows"} 59
    site_downloads_total{platform="macos"} 35
    ...

Each line is a **metric**: a name, **labels** in `{}`, and a number. These only ever go up (they're **counters**); Prometheus works out the rates.

---

## Part 4: ask Prometheus yourself

Open http://localhost:9090.

- **Status → Target health**: the four things Prometheus reads, all `UP`.
- **Query**: type each of these, press Execute, and switch between **Table** and **Graph**:

| Query (PromQL) | Means |
|---|---|
| `site_requests_total` | the counters, as they are |
| `rate(site_requests_total[1m])` | requests per second, over the last minute |
| `sum by (platform) (site_downloads_total)` | downloads per platform, all copies added up |
| `probe_success` | 1 = Blackbox reached the site, 0 = it didn't |
| `histogram_quantile(0.95, sum by (le) (rate(site_request_seconds_bucket[1m])))` | 95% of answers were faster than this |

Every panel in Grafana is one of these queries. The dashboard itself is a file: `grafana/dashboards/site.json` ("dashboards as code").

---

## Part 5: the warning light

`prometheus/alerts.yml` has two rules. Open http://localhost:9090/alerts, then break the site:

    docker compose stop site

When this lesson was written, it went like this (Blackbox looks every 10 seconds, and the rule waits 30 seconds before believing it):

    after 15 s: SiteDown is pending
    after 45 s: SiteDown is firing

Grafana's **Alarms firing** turns red, and **Is the site up?** says "Down". Mend it:

    docker compose start site

About 10 seconds later the alert is gone. Real setups send firing alerts to people (email, chat, a phone) with a program called **Alertmanager**.

**Your turn:** make the second rule, `ManyNotFound`, fire. It wants more than a fifth of all answers to be 404 for a minute:

    for i in $(seq 300); do curl -s -o /dev/null http://127.0.0.1:8083/no-such-page; sleep 0.2; done

---

## Part 6: stop it

    docker compose down -v      # -v also forgets the recorded numbers

---

## Check

Tell Claude **"lesson 7 done"**, with what the **Downloads by platform** panel showed you, and how long `ManyNotFound` took to fire.

## Words

- **metric**: a named number, with labels
- **label**: a tag on a metric, like `status="404"` or `platform="macos"`
- **counter**: a metric that only goes up
- **exporter**: a program that serves metrics at `/metrics`
- **scrape**: Prometheus reading an exporter
- **PromQL**: Prometheus' query language
- **alert rule**: a query that, when true for long enough, fires an alert
- **dashboard**: panels of graphs and numbers
