# GitSwitch

[![GitHub stars](https://img.shields.io/github/stars/Kshitijkb28/GitSwitch?style=flat)](https://github.com/Kshitijkb28/GitSwitch/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/Kshitijkb28/GitSwitch?style=flat)](https://github.com/Kshitijkb28/GitSwitch/forks)
[![Latest release](https://img.shields.io/github/v/release/Kshitijkb28/GitSwitch)](https://github.com/Kshitijkb28/GitSwitch/releases/latest)
[![Release downloads](https://img.shields.io/github/downloads/Kshitijkb28/GitSwitch/total)](https://github.com/Kshitijkb28/GitSwitch/releases)
[![Open issues](https://img.shields.io/github/issues/Kshitijkb28/GitSwitch)](https://github.com/Kshitijkb28/GitSwitch/issues)
[![Build](https://github.com/Kshitijkb28/GitSwitch/actions/workflows/build.yml/badge.svg)](https://github.com/Kshitijkb28/GitSwitch/actions/workflows/build.yml)
[![Licence: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="GitSwitch icon">
</p>

Switch git identities **automatically, per folder**. Map a directory to a
GitHub account once. Every repository inside it commits and pushes as that
identity, with that SSH key, without a manual switch.

Built with **Tauri v2** (Rust) and **React**. Desktop installers are published
for macOS, Windows, and Linux. A companion VS Code extension reads the same
profile store.

The long description of what the app already does is in
[docs/FEATURES.md](docs/FEATURES.md). This page is the introduction.

## The problem

People who keep more than one GitHub account on one computer eventually commit
as the wrong one. A work laptop also holds a personal clone. An agent opens a
second copy of a repository. `git config --global` has room for one name and
one email, and `~/.ssh/config` often pins a single key for `github.com`. The
push then authenticates as whichever key SSH tried first, which is not always
the account that owns the repository.

Fixing it by hand means remembering `includeIf`, `core.sshCommand`,
`IdentitiesOnly`, and a backup of `~/.gitconfig` before every edit. One
backslash in a Windows path makes the whole file unreadable to git.

## Why GitSwitch exists

GitSwitch writes that configuration for you, in a marked block, and leaves the
rest of your git config alone. A profile is a name, an email, an SSH key, and
the folders (or remote URL patterns) that should use them. Git's own
[`includeIf`](https://git-scm.com/docs/git-config#_conditional_includes)
applies the profile. Because the rule lives in git config, a terminal, an
editor, and the app agree.

It is a guard-rail against accidents, not a lock you cannot turn off. The app
says so, including for the optional administrator-owned push lock. Details are
in [docs/FEATURES.md](docs/FEATURES.md).

## Key features

- Per-folder and per-remote git identity, with `IdentitiesOnly=yes` when a profile has an SSH key.
- A timestamped backup of `~/.gitconfig` before each managed change (newest five kept).
- Doctor checks for the mistakes that send a commit to the wrong account, with a fix for most of them.
- Everyday git on the Repository page: diffs, stage, commit, pull, push, submodules, stashes, branches, history, and conflicts. No `--force` and no `--no-verify`.
- Push blocking per profile and per repository, including from your own terminal, plus an optional administrator-owned push lock.
- GitHub sign-in (device flow or the existing `gh` login), pull requests, collaborators, clone, and publish.
- SSH key wizard (Ed25519), commit signing with SSH, and commit audit for unpushed commits made as the wrong identity.
- Workspaces for two clones of one project, a Ports page, a net-speed readout, and an in-app terminal.
- A VS Code extension that shows the identity for the folder you have open and warns when it does not match the profile.

Use cases that follow from those features:

- A work folder and a personal folder on the same machine, each committing as its own account.
- An organization repository that should always use the work key, even if the clone is not under the work folder (a remote URL rule).
- Two checkouts of one project, for example so two agents can work at once. Each copy gets a port offset (`GITSWITCH_PORT_OFFSET`) and, after the first, its own Compose project name. The in-app terminal exports them. GitSwitch does not change ports in your project.
- Finding a listening port and the checkout that started it, then stopping that process rather than the other copy.
- Noticing, before the commit, that this repository would be authored as the wrong email.

## Supported operating systems

| System | Installer in the GitHub release | Notes |
| --- | --- | --- |
| macOS | `GitSwitch_<version>_universal.dmg` | Apple Silicon and Intel, from 0.2.0. Sealed, not notarized. |
| Windows | `GitSwitch_<version>_x64-setup.exe` and `GitSwitch_<version>_x64_en-US.msi` | x64. Unsigned. SmartScreen asks once. |
| Linux | `.deb`, `.rpm`, and `.AppImage` | amd64 packages from CI. 0.1.0 published only the `.deb`; its notes said it had been installed in a clean Ubuntu 22.04 container and had not yet been run by a person on Linux. Releases from 0.2.0 on publish all three formats. |

GitSwitch drives the system's own git, ssh, and (optionally) `gh`. It does not
bundle them.

Runtime requirements:

- **git**. Remote URL rules need git 2.36 or newer.
- **ssh** and **ssh-keygen** (preinstalled on macOS, Linux, and Windows 10/11 OpenSSH Client)
- **gh**, the [GitHub CLI](https://cli.github.com), only for one-click key registration, CLI sign-in, and autofill

The Ports page's Linux and Windows listings are unit-tested against their
documented command output and exercised in CI. The verification notes say they
have not yet been seen green by a person outside that. The macOS listing runs
against the live tools in the ports suite.

## Install

Download the file for your system from the
[latest release](https://github.com/Kshitijkb28/GitSwitch/releases/latest).
Current version in the source tree: **0.2.4**.

The builds are not notarized by Apple and not signed for Microsoft. The first
open needs one extra step. [BUILD.md](BUILD.md) has the full install and build
guide.

### Windows

1. Download `GitSwitch_0.2.4_x64-setup.exe` or `GitSwitch_0.2.4_x64_en-US.msi`.
2. SmartScreen says **"Windows protected your PC"** because the installer is unsigned. Choose **More info → Run anyway**.
3. Install git from [git-scm.com](https://git-scm.com/download/win) if it is not already there. Git for Windows supplies the shell that runs the commit-guard hook.

Checksums for 0.2.4 are in that release's `SHA256SUMS.txt`.

### Linux

Debian or Ubuntu:

```bash
sudo apt install ./GitSwitch_0.2.4_amd64.deb
```

`apt` pulls in the WebKit and GTK libraries. `dpkg -i` does not.

Fedora or RHEL:

```bash
sudo dnf install ./GitSwitch-0.2.4-1.x86_64.rpm
```

Any distribution, AppImage:

```bash
chmod +x GitSwitch_0.2.4_amd64.AppImage
./GitSwitch_0.2.4_amd64.AppImage
```

### macOS

1. Open `GitSwitch_0.2.4_universal.dmg` and drag GitSwitch to Applications.
2. **macOS 15 and later:** open it once and click **Done**, then **System Settings → Privacy & Security**, find "GitSwitch was blocked…", click **Open Anyway**, then **Open**.
3. **macOS 14 and earlier:** Control-click GitSwitch in Applications → **Open** → **Open**.
4. If macOS says the app is damaged: `xattr -dr com.apple.quarantine /Applications/GitSwitch.app`, then open it again.

### VS Code extension

The extension is not published to the Visual Studio Marketplace or Open VSX.
Each GitHub release attaches a `.vsix` (also kept as the `gitswitch-vscode`
artifact of a CI run):

```bash
code --install-extension gitswitch-<version>.vsix
```

For the current release that file is `gitswitch-0.2.4.vsix`.

Or Extensions → ⋯ → **Install from VSIX…**.

It reads the desktop app's `profiles.json` and asks git what identity this
folder resolved. Without the desktop app you still get the identity readout,
just no profile comparison. See [vscode-extension/README.md](vscode-extension/README.md).

### Updating

From 0.2.0 onward, an installed copy checks the latest GitHub release and
offers an update from **Settings**. It installs only a file signed with the
project's updater key. 0.1.0 does not know that key; install 0.2.x once by
hand. Windows (all-users), `.deb`, and `.rpm` ask for an administrator while
installing.

## Quick start

1. Install git, and install GitSwitch from a release (or run it from source, below).
2. Open **Profiles** and create one identity: a display name, the git name, the git email, and the folders that should use it. One folder belongs to one profile.
3. Optional: **SSH Keys** generates an Ed25519 key. Registering it on GitHub is done by hand by default: **Add to GitHub** copies the public key and opens GitHub's new SSH key page. A `gh` login can register it in one click. GitSwitch's own sign-in does not upload keys.
4. Put a repository in a mapped folder, or clone into one from **Clone**. Remotes should use SSH (`git@github.com:...`) if the profile's key is what should authenticate. **Convert repos to SSH** does that for HTTPS remotes in a mapped folder.
5. In that repository, `git config user.email` should print the profile's email. A commit from the terminal uses the same identity, because the rule is in git config, not only in the app.
6. Open **Doctor** if a commit still goes out as the wrong person.

## Configuration

GitSwitch does not replace your `~/.gitconfig`. It rewrites one marked block.
A change takes a timestamped backup beside that file first
(`.gitconfig.backup.<timestamp>`, newest five kept). Putting the newest backup
back is the recovery. Your other lines stay outside the markers.

The block uses git's conditional includes. A nested folder is written after
its parent, because git's last match wins. Values are written with forward
slashes. A backslash in a git config value is an escape, and one bad line
makes every git command fail.

The shape, with example paths that are not a real machine:

```ini
# >>> GitSwitch managed (DO NOT EDIT) >>>
[includeIf "gitdir:/home/me/work/"]
	path = /home/me/.local/share/com.gitswitch.app/gitconfigs/<profile-id>.gitconfig

[includeIf "gitdir:C:/Users/me/personal/"]
	path = C:/Users/me/AppData/Roaming/com.gitswitch.app/gitconfigs/<profile-id>.gitconfig
# <<< GitSwitch managed (DO NOT EDIT) <<<
```

Each profile file sets `user.name`, `user.email`, and, when a key is set,
`core.sshCommand` to `ssh -i <key> -o IdentitiesOnly=yes`. A remote rule uses
`includeIf "hasconfig:remote.*.url:..."`. A full glob such as
`https://gitlab.example.com/team/**` is passed through; GitHub owner and
repository names are matched without regard to letter case. That is URL
matching, not a GitLab, Bitbucket, or Azure DevOps integration.

**Settings** shows the managed block. Do not edit the block by hand. Edit the
profile in the app, which rewrites it and keeps a backup.

## Screenshots

These are the built interface, opened in a browser with synthetic profiles
(`ada@example.test`, `C:/sandbox/...`). They are not a photograph of an
installed app, and they do not show a real git config, key, or account.
There is no VS Code window here: the extension is a status-bar item, and it
was not launched against a real folder.

| Profiles | New profile | SSH keys |
| --- | --- | --- |
| ![Profiles](docs/images/dashboard.png) | ![New profile](docs/images/profile-form.png) | ![SSH keys](docs/images/ssh.png) |

| GitHub accounts | Repositories | Ports | Settings |
| --- | --- | --- | --- |
| ![GitHub accounts](docs/images/github-auth.png) | ![Repositories](docs/images/repositories.png) | ![Ports](docs/images/ports.png) | ![Settings](docs/images/settings.png) |

## Architecture

```mermaid
flowchart LR
  subgraph desktop [Desktop app]
    UI[React UI]
    CMD[Tauri commands]
    UI -->|invoke| CMD
  end
  CMD --> STORE[profiles.json]
  CMD --> WRITER[git config writer]
  WRITER --> HOME["~/.gitconfig marked block"]
  WRITER --> FILES[per-profile gitconfig files]
  HOME --> GIT[system git]
  FILES --> GIT
  CMD --> GH[GitHub API and gh]
  EXT[VS Code extension] --> STORE
  EXT --> GIT
```

The UI never writes `~/.gitconfig` itself. It calls Rust commands. Those
commands are the only place that edits the managed block, talks to git, and
holds GitHub tokens. The extension does not reimplement profile rules. It
reads `profiles.json` and asks git what it resolved.

A longer map of the crates and the verification suites is in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Build and release mechanics are
in [BUILD.md](BUILD.md).

`devops/` is a self-contained DevOps learning lab built around GitSwitch. It is
not part of the app or its releases. `.github/workflows/devops-lab.yml` checks it.

## Development

Prerequisites:

- [Rust](https://rustup.rs), stable. This repository pins **1.99.1** in `rust-toolchain.toml`. Rust 1.100 breaks the Tauri build used here; the comment in that file says why.
- [Node.js](https://nodejs.org) 20.19+ or 22.12+ (Vite 7 needs one of those). CI uses Node 20 and `npm ci`.
- A C++ toolchain on Windows (Visual Studio Build Tools, "Desktop development with C++").
- On Linux, the WebKit and GTK packages listed in [BUILD.md](BUILD.md).

Read the sandbox note below before the first run.

```bash
npm install
npm run tauri dev
```

`npm run tauri dev` builds the sidecars and starts the app with hot reload.
On Windows that command works from PowerShell or cmd. Bash is not required
for the app itself. The verification suites are bash and run under Git Bash
on Windows.

A development build is not sandboxed. Like the installed app, it uses your
real `~/.ssh` (the SSH Keys page can generate and delete keys there) and
writes git's global config: `.gitconfig` in the folder git calls home
(`HOME`, then on Windows `HOMEDRIVE`+`HOMEPATH`, then `USERPROFILE`). It keeps
GitHub sign-ins in the system's credential store under the service
`com.gitswitch.app`, the same entries an installed copy uses. It shares an
installed copy's profile store too, and rewrites files there as soon as it
starts. Setting only `GITSWITCH_HOME` and `GITSWITCH_DATA_DIR` moves neither
the gitconfig nor the sign-ins. Use a throwaway OS user account or a virtual
machine, or follow
[Sandbox the development build](CONTRIBUTING.md#sandbox-the-development-build),
which sets `HOME`, `GITSWITCH_HOME`, `GITSWITCH_DATA_DIR`,
`GITSWITCH_TOKEN_DIR`, and a few more together, and lists what still acts on
the real machine (the GitHub CLI's sign-in, the push lock, the Uninstall
tab). The suites point `HOME` at a
throwaway directory first, then the rest, before they write anything. Keep
that order. Moving it once overwrote a real gitconfig. See
[scripts/verify/README.md](scripts/verify/README.md).

## Building from source

```bash
npm run tauri build
```

Installers land under `src-tauri/target/release/bundle/`. Linux packages can
also be built with Docker from any machine:

```bash
docker compose run --rm builder
```

That writes into `./dist-linux/`. It does not start a long-running service.
[BUILD.md](BUILD.md) covers universal macOS builds, the Windows cross-build,
and the tag that makes CI produce all three operating systems.

CI does not publish a release unless you push a `v*` tag, and even then the
release is created as a **draft**. Publishing the draft is a separate, manual
step. A tag without the updater signing secret fails rather than shipping an
update installed copies cannot verify.

## Testing

```bash
cargo run --manifest-path src-tauri/Cargo.toml -p gitswitch-sidecars -- debug
(cd src-tauri && cargo test --workspace)
npm run test:lib
(cd vscode-extension && npm ci && npx tsc -p . && node out/test/resolve.test.js && node out/test/gitrun.test.js)
```

Run them from the repository root. The first line builds the sidecars (the
lock helper and the terminal's git guard) into `src-tauri/binaries/`. The
app's build script (tauri-build) refuses to compile without them.
`npm run tauri dev` runs the same command before it starts.

`npm run test:lib` checks path joining and timestamp formatting. It does not
launch the app and does not read your home directory.

The behavioural suites live in `scripts/verify/`. They use throwaway
repositories under the temp directory and a sandbox `HOME`. They do not use
the network, a GitHub account, or a real SSH key.

```bash
bash scripts/verify/all.sh
```

Individual suites, and what each one needs, are listed in
[scripts/verify/README.md](scripts/verify/README.md). On Windows, Git Bash can
run them. Several suites still skip there until they have been re-proven
against `GITSWITCH_DATA_DIR`. Do not remove that skip in order to "make CI
green" without running the suite in a sandbox first.

Headless UI checks (a built frontend, system Chrome, mocked or sandboxed
backend):

```bash
npm run build
cd scripts/verify/harness && npm ci
node ui.mjs
```

`CHROME` overrides the browser path. Nothing in that harness is added to the
app's own dependencies.

## Troubleshooting

**Every git command fails after a profile change.** A backslash in
`~/.gitconfig` is an escape. Restore the newest `.gitconfig.backup.*` beside
it, then open the app again so it rewrites the block with forward slashes.

**`git config user.email` is not the profile's email.** The repository may
set `user.email` in its own `.git/config`, which beats an include. Doctor
reports that override. A folder typed in a different letter case, or reached
through a symbolic link, is written both ways for that reason. On Windows,
compare paths with forward slashes.

**The push authenticated as the wrong account.** An `~/.ssh/config` `Host
github.com` block that sets `IdentityFile` can pin one key for every GitHub
remote. Doctor looks for that. Remotes that are still HTTPS use a credential
helper, not the profile's key, until they are converted to SSH.

**macOS says the app is damaged, or will not open.** The build is sealed and
not notarized. Follow [First open on macOS](BUILD.md#first-open-on-macos).

**Windows SmartScreen blocks the installer.** Expected for an unsigned build.
More info → Run anyway. See [BUILD.md](BUILD.md#installing).

**A push is refused and the message mentions GitSwitch.** That repository, or
its profile, has pushes blocked, or the administrator-owned push lock is on.
Fetch and pull still work. The message tells you what the lock does not stop.
Do not look for a bypass in the error text. The app does not print one.

**The in-app update is not offered.** 0.1.0 cannot verify 0.2.x updates.
Install once from the release page. A draft release is invisible to installed
copies until it is published.

## Frequently asked questions

**Does GitSwitch store my GitHub password?** No. Sign-in is the device flow or
an existing `gh` login. Tokens stay on the Rust side. The command log replaces
tokens, `Authorization` headers, and passwords in credential lines with `***`
before they are stored.

**Will it rewrite history that is already on GitHub?** Commit audit rewrites
only commits that have not been pushed, and it keeps a backup branch. It does
not force-push.

**Can I use it without GitHub?** Folder rules and the git identity work for
any host. Publishing, pull requests, account lists, and one-click key
registration are GitHub. A remote URL pattern can match another host's URLs.
There is no GitLab, Bitbucket, or Azure DevOps client in the app.

**Does the push lock stop a determined user?** No. The app says this. It is
an administrator-owned local rule. `GIT_CONFIG_NOSYSTEM=1`, an explicit
`pushurl`, another git binary, or a copy of the repository elsewhere are
outside it. Nothing is sent to GitHub to enforce it.

**Where is the licence?** [MIT](LICENSE). Copyright 2026 Kshitij Bhardwaj.
Dependencies stay under their own licences.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Issues
use the templates in `.github/ISSUE_TEMPLATE/`. Security reports do not go in
a public issue. See [SECURITY.md](SECURITY.md).

The behaviour in [docs/FEATURES.md](docs/FEATURES.md) is deliberate, including
the things the app refuses to do. A change that adds `--force`, drops a
backup, or follows a path out of a repository will not be accepted.

## Roadmap

[ROADMAP.md](ROADMAP.md) lists work that is not done yet. It is not a release
commitment.

## Licence

GitSwitch is released under the [MIT licence](LICENSE). Copyright 2026 Kshitij
Bhardwaj.

Dependencies are not relicensed. Their copyright notices and licence texts
stay with those packages (`package-lock.json`, `Cargo.lock`, and the notices
inside `node_modules` after install).

The VS Code extension is under the same licence. Its package includes
`vscode-extension/LICENSE`, which is the same text.

## Support

[SUPPORT.md](SUPPORT.md)
