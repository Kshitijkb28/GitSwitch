# Contributing to GitSwitch

Thanks for looking. GitSwitch changes how git identifies you. A small mistake
in that path can write the wrong email into a commit, or worse, write into
someone's real `~/.gitconfig`. The rules below exist so a first contribution
can be useful without that risk.

## What we are glad to receive

- A bug you can reproduce in a sandbox, with the operating system and git version.
- A focused fix, with a test that fails before the fix and passes after it.
- Documentation that matches what the code does. Do not describe a feature that is not in the tree.
- Verification work on Windows or Linux for a suite that currently skips or is informational. Say what you ran, and do not weaken a check to make it pass.

Large features (another git host, a translation, a light theme) need an issue
first, so the design can be agreed before the code exists.

## What we will not merge

- A change that reads or writes the contributor's real SSH keys, git config, or GitHub token as part of a test.
- A `--force` push, a `--no-verify` bypass, or a delete that can leave the repository directory.
- A drive-by reformat of Rust or TypeScript. The tree is not rustfmt-clean. Matching the surrounding file is the rule until that changes.
- Generated lockfile churn unrelated to the dependency you changed.
- A pull request that changes the MIT licence or the `"license"` fields. The project is MIT. Relicensing is the maintainer's decision.

## Set up

1. Fork [Kshitijkb28/GitSwitch](https://github.com/Kshitijkb28/GitSwitch) and clone your fork.
2. Install Rust (the version in `rust-toolchain.toml`), Node.js 20.19+ or 22.12+, and git. Windows also needs the Visual Studio C++ build tools. Linux needs the libraries in [BUILD.md](BUILD.md).
3. Create a branch from the latest `main`:

   ```bash
   git checkout main
   git pull
   git checkout -b fix/short-description
   ```

4. Install and run (read [Sandbox the development build](#sandbox-the-development-build) first):

   ```bash
   npm install
   npm run tauri dev
   ```

Use a spare folder and spare git identity while you click around.

### Sandbox the development build

A development build is not sandboxed. Without the settings below it uses the
same places as an installed GitSwitch, and changes some of them as soon as it
starts:

- git's global config: `.gitconfig` in the folder git calls home (`HOME`, then
  on Windows `HOMEDRIVE`+`HOMEPATH`, then `USERPROFILE`). Every profile change
  backs that file up and rewrites GitSwitch's managed block in it.
- `~/.ssh`, where the SSH Keys page generates and deletes keys.
- The profile store, in the platform's data folder under `com.gitswitch.app`.
  Each start rewrites the profiles' include files there.
- GitHub sign-ins, in the system's credential store (the macOS Keychain,
  Windows Credential Manager, the Secret Service on Linux) under the service
  `com.gitswitch.app`.
- On Windows, the start-up entry in the `Run` registry key. Each start makes
  it match the Net speed tab's **Start with Windows** choice, so a new store
  removes an installed copy's entry, and a shared one points it at the
  development build.

Setting only `GITSWITCH_HOME` and `GITSWITCH_DATA_DIR` is not enough. The
first profile in an empty store becomes the default, so its name, email, and
SSH key go into your real `~/.gitconfig` as the global identity, in place of
the folder rules an installed GitSwitch wrote there. A backup is kept beside
the file.

The safest setup is a throwaway OS user account or a virtual machine. On your
own account, redirect all of the places above before the app starts, the way
`verify_init` in [scripts/verify/lib.sh](scripts/verify/lib.sh) does for the
suites. Debug builds honour the `GITSWITCH_` variables below; a release build
ignores them. In bash (macOS, Linux, or Git Bash on Windows):

```bash
(
  # cargo and rustup find the toolchain through HOME on macOS and Linux.
  export CARGO_HOME="${CARGO_HOME:-$HOME/.cargo}" RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.rustup}"
  export HOME="$(mktemp -d)"
  unset XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME
  export GITSWITCH_HOME="$HOME" GITSWITCH_DATA_DIR="$HOME/data" GITSWITCH_TOKEN_DIR="$HOME/tokens"
  export GITSWITCH_AUTOSTART_KEY='Software\GitSwitchDev'
  export GH_CONFIG_DIR="$HOME/.config/gh"
  unset GH_TOKEN GITHUB_TOKEN GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN
  npm run tauri dev
)
```

The parentheses keep the change to this one run. `GITSWITCH_AUTOSTART_KEY` is
read on Windows only; the start-up entry then goes under that registry key
instead of the real `Run` key. `GH_CONFIG_DIR` gives the GitHub CLI a config
file of its own (on Windows `HOME` does not move gh's real config, which is
under `%APPDATA%`), and the `unset` line keeps a token in your shell away from
the app.

Some things still act on the real machine with these settings. Try them only
in a throwaway OS account or a virtual machine:

- The GitHub CLI keeps its tokens in the system's credential store, not in
  `GH_CONFIG_DIR`. Signing in, switching accounts or signing out of the GitHub
  CLI from the development build changes your real `gh` sign-in.
- The push lock, after the administrator prompt, writes the real system files:
  an include in git's system config and the lock helper with its files.
- The Uninstall tab works on the real programs and their files.

`verify_init` sets the common variables for the suites; `lock.sh`,
`identity.sh` and `apps.sh` add their own.

## Tests

Run the checks that cover your change, from the repository root.

```bash
cargo run --manifest-path src-tauri/Cargo.toml -p gitswitch-sidecars -- debug
(cd src-tauri && cargo test --workspace)
npm run test:lib
```

The first line builds the sidecars (the lock helper and the terminal's git
guard) into `src-tauri/binaries/`. The app's build script (tauri-build)
refuses to compile without them. `npm run tauri dev` runs the same command
before it starts.

VS Code extension:

```bash
(cd vscode-extension && npm ci && npx tsc -p . &&
  node out/test/resolve.test.js && node out/test/gitrun.test.js)
```

Shell suites, from Git Bash on Windows:

```bash
bash scripts/verify/sandbox.sh
```

Read [scripts/verify/README.md](scripts/verify/README.md) before adding a
suite. `verify_init` redirects `HOME` before any write. Keep it that way.
Throwaway repositories live under the temp directory, never inside this
checkout, and never use a real remote.

`cargo clippy --workspace --all-targets -- -D warnings` is what CI runs. New
warnings fail the build.

Do not run `cargo fmt` on the whole workspace. It rewrites files that are
intentionally wrapped to the project's own line length. Format only the lines
you are already changing, by hand, to match the file.

## Coding standards

- Rust: the existing modules are the style guide. Errors that a person will
  read are full sentences, and they name the file or the repository. Do not
  log a token, a password, an `Authorization` header, or a private key.
  `cmdlog::redact` is the pattern for command output.
- TypeScript: strict mode is on. A form submit is `SubmitEvent<HTMLFormElement>`,
  not `FormEvent`. CI rejects the deprecated name.
- Paths that git will read are forward slashes, including on Windows.
- A path that came from a repository is checked before it is joined onto a
  folder. `..`, a drive letter, and a link out of the repository are refused.
- UI text is written the way the rest of the app is written: what will happen,
  in the person's words, before a destructive button.

## Pull requests

1. Push your branch to your fork.
2. Open a pull request against `main`. The template is filled in by GitHub.
3. Describe the behaviour change, the operating system you ran, and the tests you ran.
4. Keep the diff limited to the problem. Screenshots help for a UI change. Do not include your real email, a key, or a private repository name.
5. Expect review on correctness first. CI must pass. The Windows git suites are informational until they have been seen green. A failure there is still worth reading.

`devops/` is a self-contained DevOps learning lab built around GitSwitch. It
is not part of the app or its releases. A pull request that changes it also
runs `.github/workflows/devops-lab.yml`.

The maintainer merges. Do not merge your own pull request.

## Reporting issues

Use the templates:

- Bug report
- Feature request
- Documentation

A security vulnerability is not a public issue. See [SECURITY.md](SECURITY.md).

## First contribution

A good first change is a documentation fix, a missing test around an existing
pure function, or a verification note from a Windows or Linux machine. Look
for the `good first issue` label once the maintainer has applied labels.
If none are open, an issue with a clear reproduction is already a contribution.

## Code of conduct

[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) applies to issues, pull requests, and
any other space maintained for this project.
