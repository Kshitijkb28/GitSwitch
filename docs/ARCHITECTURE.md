# Architecture

GitSwitch is a Tauri v2 desktop app. The React UI in `src/` calls Rust
commands. The Rust side is the only side that writes git config, runs git, and
holds GitHub tokens.

```mermaid
flowchart TB
  subgraph ui [src]
    Pages[pages and components]
    API[lib/api.ts invoke wrappers]
    Pages --> API
  end
  subgraph rust [src-tauri]
    Lib[src/lib.rs command registration]
    Profiles[profiles.rs]
    GitCfg[git_config.rs]
    GitExec[git_exec.rs]
    GH[gh_api.rs and gh_cli.rs]
    Lib --> Profiles
    Lib --> GitCfg
    Lib --> GitExec
    Lib --> GH
  end
  API --> Lib
  GitCfg --> DotGit["~/.gitconfig marked block"]
  GitCfg --> Inc[per-profile gitconfig under the data dir]
  GitExec --> GitBin[system git]
  DotGit --> GitBin
  Inc --> GitBin
  Ext[vscode-extension] --> Profiles
  Ext --> GitBin
```

## Crates

| Path | Role |
| --- | --- |
| `src-tauri` | The app. `gitswitch_lib` is the library. The binary is `gitswitch`. |
| `src-tauri/lock-core` | Push-lock rules shared with the privileged helper. No Tauri dependency. |
| `src-tauri/lock-helper` | The small helper that writes the administrator-owned lock. |
| `src-tauri/git-shim` | The in-app terminal's git guard on Windows, copied in as `git.exe` first on the terminal's PATH. It refuses a force-push, `--no-verify`, and a push that would skip the system config where a lock lives. macOS and Linux get a shell script with the same checks instead, written by `shim_script` in `src/terminal.rs`. |
| `src-tauri/sidecars` | Builds those binaries into `src-tauri/binaries/` before `tauri dev` and `tauri build`. |

`probe.rs` exists only under `#[cfg(test)]`. The shell suites drive the same
command functions the UI calls. It is not in the app binary.

## Where state lives

- Profile store and per-profile include files: the platform data directory, `com.gitswitch.app`. A debug build uses `GITSWITCH_DATA_DIR` when that variable is set. A release build ignores it.
- `~/.ssh` is under the home directory `dirs` reports. A debug build uses `GITSWITCH_HOME` when set. `git_home()` in `git_config.rs` prefers `$HOME`, then on Windows `HOMEDRIVE`+`HOMEPATH`, then `USERPROFILE`, because git and `dirs` do not always agree. It falls back to the `dirs` home (or `GITSWITCH_HOME` in a debug build) only when none of those is set, so in practice `GITSWITCH_HOME` does not move `.gitconfig`; `HOME` does.
- GitHub tokens are not written into `profiles.json`. A token from GitSwitch's own sign-in goes to the system's credential store under the service `com.gitswitch.app` (`credentials.rs`). A debug build keeps it as a file in `GITSWITCH_TOKEN_DIR` when that is set. The command log redacts tokens before storage (`cmdlog.rs`).

## What the UI is allowed to assume

`scripts/verify/harness/ipc.py` checks that every `invoke()` in `src/lib/api.ts`
names a `#[tauri::command]` with the same argument names. A mismatch compiles
and still fails on click. That check runs in CI.

## Verification

`scripts/verify/` is the integration layer: real git in a sandbox, and a
headless Chrome harness against either a mock or the test binary. See
[scripts/verify/README.md](../scripts/verify/README.md).

## What is intentionally not here

- A GitLab, Bitbucket, or Azure DevOps client. URL patterns can match those hosts.
- A theme other than the dark shell.
- A message catalogue. English strings are in the components and in the Rust error text.
