"""site-exporter: turns the download site's log into numbers for Prometheus.

An "exporter" is any small program that answers http://.../metrics with
numbers in Prometheus' text format. This one follows the site's JSON log,
/var/log/site/access.json (one line per request, written by Nginx), and
serves running totals on port 9180:

  site_requests_total{status="200"}             requests, by answer code
  site_downloads_total{platform="windows"}      downloads, by platform
  site_request_seconds_bucket{le="0.005"} ...   how long the answers took

Prometheus reads the page every 10 seconds and keeps the history; this
program only counts. It uses Python's standard library alone. (Real
exporters usually use the prometheus_client library, which writes the same
text.)
"""
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOG = os.environ.get("SITE_LOG", "/var/log/site/access.json")
PORT = int(os.environ.get("PORT", "9180"))
BUCKETS = (0.0005, 0.001, 0.005, 0.01, 0.05, 0.1, 0.5)  # seconds
DOWNLOAD = re.compile(r"^/download/([a-z-]+)$")

lock = threading.Lock()
requests_by_status = {}
downloads_by_platform = {}
bucket_counts = [0] * len(BUCKETS)
seconds_sum = 0.0
seconds_count = 0
lines_skipped = 0


def count(entry):
    """Add one request (one log line) to the totals."""
    global seconds_sum, seconds_count
    status = str(int(entry["status"]))
    seconds = float(entry["seconds"])
    download = DOWNLOAD.match(str(entry.get("uri", "")).split("?")[0])
    with lock:
        requests_by_status[status] = requests_by_status.get(status, 0) + 1
        if download and status == "302":
            platform = download.group(1)
            downloads_by_platform[platform] = downloads_by_platform.get(platform, 0) + 1
        for i, upper in enumerate(BUCKETS):
            if seconds <= upper:
                bucket_counts[i] += 1
        seconds_sum += seconds
        seconds_count += 1


def follow():
    """Read the log like `tail -F`: from the start, then each new line.
    If the file is replaced or emptied, start reading it again."""
    global lines_skipped
    while True:
        try:
            log = open(LOG, encoding="utf-8")
        except FileNotFoundError:
            time.sleep(1)
            continue
        inode = os.fstat(log.fileno()).st_ino
        pending = ""
        while True:
            pending += log.readline()
            if pending.endswith("\n"):
                try:
                    count(json.loads(pending))
                except (ValueError, KeyError, TypeError):
                    with lock:
                        lines_skipped += 1
                pending = ""
                continue
            time.sleep(0.5)
            try:
                now = os.stat(LOG)
            except FileNotFoundError:
                break
            if now.st_ino != inode or now.st_size < log.tell():
                break
        log.close()


def metrics():
    """The /metrics page: Prometheus' text format, one number per line."""
    lines = []
    with lock:
        lines += ["# HELP site_requests_total Requests the site answered, by HTTP status code.",
                  "# TYPE site_requests_total counter"]
        lines += [f'site_requests_total{{status="{s}"}} {n}' for s, n in sorted(requests_by_status.items())]
        lines += ["# HELP site_downloads_total Download links followed, by platform.",
                  "# TYPE site_downloads_total counter"]
        lines += [f'site_downloads_total{{platform="{p}"}} {n}' for p, n in sorted(downloads_by_platform.items())]
        lines += ["# HELP site_request_seconds How long the site took to answer.",
                  "# TYPE site_request_seconds histogram"]
        lines += [f'site_request_seconds_bucket{{le="{upper}"}} {n}' for upper, n in zip(BUCKETS, bucket_counts)]
        lines += [f'site_request_seconds_bucket{{le="+Inf"}} {seconds_count}',
                  f"site_request_seconds_sum {seconds_sum}",
                  f"site_request_seconds_count {seconds_count}"]
        lines += ["# HELP site_log_lines_skipped_total Log lines that were not a request in JSON.",
                  "# TYPE site_log_lines_skipped_total counter",
                  f"site_log_lines_skipped_total {lines_skipped}"]
    return "\n".join(lines) + "\n"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/metrics":
            self.send_error(404)
            return
        body = metrics().encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass  # Prometheus asks every 10 seconds; don't log each visit


if __name__ == "__main__":
    threading.Thread(target=follow, daemon=True).start()
    print(f"site-exporter: following {LOG}, serving http://0.0.0.0:{PORT}/metrics", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
