# Roadmap

This is a list of gaps in the tree today. It is not a commitment, a date, or
a promise that a pull request for any of these will be merged. Several items
need a design note before code.

Anything already described in [docs/FEATURES.md](docs/FEATURES.md) is not
repeated here as future work.

## Distribution

- Submit installers to WinGet, Scoop, Homebrew, and a Linux repository only after the unsigned and unnotarized builds are acceptable to those catalogues. Draft manifests are in `packaging/` and have not been submitted. The project licence is MIT.
- Publish the VS Code extension to the Marketplace and Open VSX. It is installed from the `.vsix` on each GitHub release today. The package now includes the MIT licence. A Marketplace publisher login and a review of the package contents still come first.

## Windows and Linux verification

- The identity, find-repositories, uninstall, apps, and GitHub shell suites skip on Windows even though `lib.sh` now sets `GITSWITCH_DATA_DIR` and `GITSWITCH_HOME` for debug builds. They stay skipped until someone runs them in a sandbox and they pass. Then they can join the Windows CI job.
- The Windows git suites in CI are informational (`continue-on-error`). They should become required only after they have been seen green, not by ignoring failures.
- The Ports page's Linux and Windows listings are unit-tested and run in CI. A person has not yet reported them green outside CI.

## Contributors can pick up

- A light theme. The shell is dark (`color-scheme: dark`, zinc backgrounds). There is no theme switch.
- A first-run guide. The app opens on Profiles. There is no separate onboarding page.
- Keyboard shortcut help beyond Ctrl/Cmd+` for the terminal and the keys already documented on the Ports page.
- Profile import and export. Profiles are a JSON store. There is no import or export command.
- Internationalisation, including a Hindi locale. Strings are English literals in the React and Rust sources. There is no message catalogue.
- Non-GitHub hosts. A remote URL pattern can match a GitLab, Bitbucket, or Azure DevOps URL. Publishing, pull requests, account lists, and key registration are GitHub-only. A second host is a design, not a copy of the GitHub client.

## Not planned as a silent change

- Force-push, `--no-verify`, or rewriting commits that are already on a remote.
- A crash reporter that sends repository paths or command output off the machine.
- Treating the push lock as a control the person at the keyboard cannot step around. The limits are part of the product.
