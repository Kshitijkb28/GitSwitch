#!/bin/sh
# Starts the stand-in server: puts Terraform's public key in place, makes this
# server's own host keys, then runs the SSH server.
set -eu
: "${SSH_PUBLIC_KEY:?Terraform passes the public key in SSH_PUBLIC_KEY}"

install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
printf '%s\n' "$SSH_PUBLIC_KEY" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

ssh-keygen -A
exec /usr/sbin/sshd -D -e
