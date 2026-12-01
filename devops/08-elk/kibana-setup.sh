#!/usr/bin/env bash
# Runs once, after Kibana is up: makes the data view "GitSwitch site logs"
# (every index named site-logs-*) and makes it Discover's default.
set -euo pipefail
kibana=http://kibana:5601
headers=(-H 'kbn-xsrf: true' -H 'Content-Type: application/json')

curl -fsS -X POST "$kibana/api/data_views/data_view" "${headers[@]}" -o /dev/null -d '{
  "override": true,
  "data_view": {
    "id": "site-logs",
    "name": "GitSwitch site logs",
    "title": "site-logs-*",
    "timeFieldName": "@timestamp"
  }
}'
curl -fsS -X POST "$kibana/api/data_views/default" "${headers[@]}" -o /dev/null \
  -d '{"data_view_id": "site-logs", "force": true}'

echo "kibana-setup: the data view \"GitSwitch site logs\" (site-logs-*) is ready"
