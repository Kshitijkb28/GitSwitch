# Changelog

Notable changes to GitSwitch, from the git tags and the GitHub releases.
Dates are the tag dates. The 0.2.x release text below is summarised from the
published release notes and the commits on those tags. It is not a new claim
about behaviour.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

On `fix/netspeed-bar-reset`, not in a release:

- The Windows taskbar speed bar stays put after "Put it back beside the clock".

- The project is licensed under MIT, copyright 2026 Kshitij Bhardwaj. See `LICENSE`.

## [0.2.4] — 2026-12-01

Published release. The Ports page works like a task manager: one row per
program, groups for apps, Docker containers, services, and the system's own
parts, sortable columns, and a keyboard (arrows, Enter, Delete, Ctrl+F, F5).
Memory and CPU come from each system's own tools.

## [0.2.3] — 2026-11-30

History: the branch list and the commit list each scroll inside their own box.
Tagged. There is no separate GitHub release named v0.2.3 in the release list
returned on 2026-12-22; the tag exists.

## [0.2.2] — 2026-11-30

History: the branch list stays in view beside a long history. Tagged. No
GitHub release named v0.2.2 was found on 2026-12-22.

## [0.2.1] — 2026-11-28

Published release, bug fixes on 0.2.0:

- Two-tree diffs skip the submodule check. Continue and Update check with the repository's own filters.
- Delete key refuses anything that is not a key pair.
- Updater signature files are found with `find`, which macOS's bash 3.2 can do.
- `paths::desktop_dir` is compiled only where it is used.

## [0.2.0] — 2026-11-28

Published release. From the release notes:

- Publish a repository that has no remote, including into an organization, and change visibility or delete it from the app.
- Start at sign-in for the net-speed readout. Profile folders can exist before they hold a repository.
- Reading a repository no longer runs programs named by that repository's config, attributes, or hooks. Git commands GitSwitch starts have a time limit and a clean environment.
- Repository text can no longer reach git as an option or steer a delete outside the repository.
- Abort update, Continue, Discard, and the hard reset no longer throw away work they could not check.
- GitSwitch does not upload an SSH key with its own sign-in. Adding the key on GitHub by hand is the default.
- Windows uninstall cleanup is limited to folders it has checked, and only when GitSwitch started it.
- TLS libraries updated for published advisories.
- History diffs, Stage, Discard, and Update work when the shell sets git's pathspec options.
- Interrupted submodule downloads work with git 2.56.
- Updates from this version on are signed. 0.1.0 does not know the new key and must be updated by hand once.

## [0.1.0] — 2026-11-09

First published build. The release notes say the four files (macOS `.dmg` for
Apple Silicon only, Windows installer, Ubuntu/Debian `.deb`, and the VS Code
extension) were built from `main` at `bd62a57`.

Included, as stated in that release:

- Repository states.
- Net speed in the taskbar, menu bar, or top bar.
- GitHub pull requests, review and merge, collaborators, and Find repositories.
- Uninstall tab, and GitSwitch's own uninstall.
- Sign in to the GitHub CLI from the app. Remote branches. Diffs unified or side by side.

The same notes say the `.deb` was installed in a clean Ubuntu 22.04 container
and the app had not yet been run by a person on Linux. Universal macOS, `.msi`,
AppImage, and `.rpm` were not in that release. They are in 0.2.0 and later.

[Unreleased]: https://github.com/Kshitijkb28/GitSwitch/compare/v0.2.4...HEAD
[0.2.4]: https://github.com/Kshitijkb28/GitSwitch/releases/tag/v0.2.4
[0.2.3]: https://github.com/Kshitijkb28/GitSwitch/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/Kshitijkb28/GitSwitch/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/Kshitijkb28/GitSwitch/releases/tag/v0.2.1
[0.2.0]: https://github.com/Kshitijkb28/GitSwitch/releases/tag/v0.2.0
[0.1.0]: https://github.com/Kshitijkb28/GitSwitch/releases/tag/v0.1.0
