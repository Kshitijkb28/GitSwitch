# A stand-in for a rented cloud server (lesson 9): a plain Ubuntu machine you
# reach over SSH, where only the key Terraform makes can log in. Nothing of
# the site is on it yet: Ansible sets that up.
FROM ubuntu:noble-20261110

# No exact package versions: Ubuntu's archive keeps only the newest version of
# each package, so a pinned one would break the build at the next update.
# hadolint ignore=DL3008
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      openssh-server python3 python3-apt sudo ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 # A user for deployments: key login only, sudo without a password.
 && useradd --create-home --shell /bin/bash deploy \
 && usermod --password '*' deploy \
 && echo 'deploy ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/deploy \
 && chmod 0440 /etc/sudoers.d/deploy \
 # No passwords over SSH, no root login.
 && printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n' \
      > /etc/ssh/sshd_config.d/lab.conf \
 # Each server makes its own host keys when it starts (start.sh).
 && rm -f /etc/ssh/ssh_host_* \
 && mkdir -p /run/sshd

COPY start.sh /usr/local/bin/start.sh
EXPOSE 22 80
CMD ["sh", "/usr/local/bin/start.sh"]
