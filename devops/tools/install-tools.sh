#!/usr/bin/env bash
# install-tools.sh: the command-line tools the DevOps lab uses, installed for
# you only, in ~/.local/bin. No sudo, nothing system-wide.
#
#   bash install-tools.sh                    all of them
#   bash install-tools.sh kind kubectl       only these
#
# Each download is checked against the SHA-256 checksum its maker publishes
# next to it; a mismatch stops the script before that tool is installed.
# Run it again any time: a tool already at the pinned version is skipped.
set -euo pipefail

KIND_VERSION=v0.33.0          # Kubernetes clusters in Docker (lesson 6)
KUBECTL_VERSION=v1.37.3       # talks to Kubernetes (lesson 6)
TERRAFORM_VERSION=1.17.2      # infrastructure as code (lesson 9)
UV_VERSION=0.13.10            # installs Python programs: here, Ansible
ANSIBLE_CORE_VERSION=2.22.1   # sets up servers (lesson 9)

bin="$HOME/.local/bin"
path_before=":$PATH:"
mkdir -p "$bin"
export PATH="$bin:$PATH"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

if [ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]; then
  echo "These are the Linux x86_64 builds; this machine is $(uname -s) $(uname -m)." >&2
  exit 1
fi

download() { curl -fsSL --retry 3 -o "$2" "$1"; }

# verify <file> <expected sha256>
verify() {
  if ! echo "$2  $1" | sha256sum --check --status; then
    echo "CHECKSUM MISMATCH for $(basename "$1"): not installed" >&2
    exit 1
  fi
}

say() { printf '%-9s %s\n' "$1" "$2"; }

install_kind() {
  if kind version 2>/dev/null | grep -qF "kind $KIND_VERSION "; then say kind "already $KIND_VERSION"; return; fi
  local url="https://github.com/kubernetes-sigs/kind/releases/download/$KIND_VERSION/kind-linux-amd64"
  download "$url" "$tmp/kind"
  download "$url.sha256sum" "$tmp/kind.sha256"
  verify "$tmp/kind" "$(cut -d' ' -f1 "$tmp/kind.sha256")"
  install -m 0755 "$tmp/kind" "$bin/kind"
  say kind "installed $KIND_VERSION"
}

install_kubectl() {
  if kubectl version --client 2>/dev/null | grep -qF "Client Version: $KUBECTL_VERSION"; then say kubectl "already $KUBECTL_VERSION"; return; fi
  local url="https://dl.k8s.io/release/$KUBECTL_VERSION/bin/linux/amd64/kubectl"
  download "$url" "$tmp/kubectl"
  download "$url.sha256" "$tmp/kubectl.sha256"
  verify "$tmp/kubectl" "$(cut -d' ' -f1 "$tmp/kubectl.sha256")"
  install -m 0755 "$tmp/kubectl" "$bin/kubectl"
  say kubectl "installed $KUBECTL_VERSION"
}

install_terraform() {
  if terraform version 2>/dev/null | grep -qxF "Terraform v$TERRAFORM_VERSION"; then say terraform "already $TERRAFORM_VERSION"; return; fi
  local zip="terraform_${TERRAFORM_VERSION}_linux_amd64.zip"
  local base="https://releases.hashicorp.com/terraform/$TERRAFORM_VERSION"
  download "$base/$zip" "$tmp/$zip"
  download "$base/terraform_${TERRAFORM_VERSION}_SHA256SUMS" "$tmp/terraform.sums"
  verify "$tmp/$zip" "$(grep " $zip\$" "$tmp/terraform.sums" | cut -d' ' -f1)"
  python3 -m zipfile -e "$tmp/$zip" "$tmp/terraform-files"   # Ubuntu has no unzip by default
  install -m 0755 "$tmp/terraform-files/terraform" "$bin/terraform"
  say terraform "installed $TERRAFORM_VERSION"
}

install_ansible() {
  if ! uv --version 2>/dev/null | grep -qF "uv $UV_VERSION"; then
    local tgz="uv-x86_64-unknown-linux-gnu.tar.gz"
    local url="https://github.com/astral-sh/uv/releases/download/$UV_VERSION/$tgz"
    download "$url" "$tmp/$tgz"
    download "$url.sha256" "$tmp/uv.sha256"
    verify "$tmp/$tgz" "$(cut -d' ' -f1 "$tmp/uv.sha256")"
    tar -xzf "$tmp/$tgz" -C "$tmp"
    install -m 0755 "$tmp/uv-x86_64-unknown-linux-gnu/uv" "$tmp/uv-x86_64-unknown-linux-gnu/uvx" "$bin/"
    say uv "installed $UV_VERSION"
  fi
  if ansible --version 2>/dev/null | head -1 | grep -qF "[core $ANSIBLE_CORE_VERSION]"; then say ansible "already $ANSIBLE_CORE_VERSION"; return; fi
  # uv checks each Python package's hash against PyPI's records as it installs.
  uv tool install --quiet --force "ansible-core==$ANSIBLE_CORE_VERSION"
  say ansible "installed ansible-core $ANSIBLE_CORE_VERSION"
}

tools=("$@")
[ ${#tools[@]} -gt 0 ] || tools=(kind kubectl terraform ansible)
for t in "${tools[@]}"; do
  case "$t" in
    kind) install_kind ;;
    kubectl) install_kubectl ;;
    terraform) install_terraform ;;
    ansible) install_ansible ;;
    *) echo "unknown tool: $t (choose from kind kubectl terraform ansible)" >&2; exit 1 ;;
  esac
done

# CI machines (CI=true) add the folder to their PATH themselves.
case "$path_before" in
  *":$bin:"*) ;;
  *) [ -n "${CI:-}" ] || echo "Close this Ubuntu window and open a new one: Ubuntu puts ~/.local/bin on your PATH when it starts." ;;
esac
