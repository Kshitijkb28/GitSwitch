#!/usr/bin/env bash
# start.sh: start the lab's Jenkins on http://localhost:8090.
#
# The first time, it makes a random admin password and keeps it in .env
# next to this file. .env is listed in devops/.gitignore: it never reaches
# the public repository.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  password=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | cut -c1-20)
  # The group that owns the Docker socket, as containers see it.
  docker_gid=$(docker run --rm -v /var/run/docker.sock:/var/run/docker.sock alpine:3.24.4 stat -c %g /var/run/docker.sock)
  printf 'JENKINS_ADMIN_PASSWORD=%s\nDOCKER_GID=%s\n' "$password" "$docker_gid" > .env
  echo "Made .env with a new admin password."
fi

docker compose up -d --build

echo "Waiting for Jenkins to start (a minute or two)..."
for _ in $(seq 90); do
  if curl -fsS -o /dev/null http://127.0.0.1:8090/login 2>/dev/null; then
    echo "Jenkins is up: http://localhost:8090"
    echo "  user:     admin"
    echo "  password: $(grep '^JENKINS_ADMIN_PASSWORD=' .env | cut -d= -f2)"
    exit 0
  fi
  sleep 2
done
echo "Jenkins did not answer within 3 minutes. Its log: docker compose logs jenkins" >&2
exit 1
