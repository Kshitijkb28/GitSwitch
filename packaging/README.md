# Distribution drafts

These are draft manifests for three package managers. They describe the
**0.2.4** GitHub release assets. None has been submitted to WinGet, Scoop,
Homebrew, or a Linux repository, and none has been run with its package
manager.

| Draft | Status |
| --- | --- |
| `homebrew/gitswitch.rb` | homebrew/cask will not accept it. A personal tap could, after the fixes below. |
| `scoop/gitswitch.json` | Needs a different install approach first. |
| `winget/KshitijBhardwaj.GitSwitch.yaml` | Needs regenerating in WinGet's current format, with the fixes below. |

Done: the project licence is MIT (`LICENSE`), and the Scoop and WinGet drafts
name it.

## Every release

Each draft has the 0.2.4 version and checksum written in by hand, and the
Scoop and WinGet drafts also the 0.2.4 download URL. `scripts/release/version.mjs`
does not change `packaging/`, and no check compares these files with a
release. For each release, update all three from that release's
`SHA256SUMS.txt` (and WinGet's `ReleaseDate`), and again if an asset is
rebuilt. The values below match the 0.2.4 `SHA256SUMS.txt` downloaded on
2026-12-22.

| File | SHA256 |
| --- | --- |
| `GitSwitch_0.2.4_x64-setup.exe` | `abb707a845befd138903dc2d9055d6822fe4a24a13df4b75f5539d22e003641d` |
| `GitSwitch_0.2.4_x64_en-US.msi` | `0ab28fbe2bd03807e391c594c6dea9de23b04997e343239e54d7173dd3810884` |
| `GitSwitch_0.2.4_universal.dmg` | `ee2cd7787600cea47842f3fe168bdcb4ccb0424b205ffcdbd4b36f6d51eff83a` |
| `GitSwitch_0.2.4_amd64.deb` | `d9a8ee5b369239a1150597c112a77435d88ce7257ca72142b042b64ffd3bd362` |
| `GitSwitch_0.2.4_amd64.AppImage` | `34918fee029751dd9e3dd65a4c5c2cf5da4ce497de4eca7a2b787d61bd71ec4d` |
| `GitSwitch-0.2.4-1.x86_64.rpm` | `6c390cd06301658ba0944308515fea56b558563861007802d6cfd25e5ed66c1e` |
| `gitswitch-0.2.4.vsix` | `43eda989da7579e1ddf36c0f98a92f2bc2a546896c836ec9caafb7790943656b` |

## Homebrew

- The macOS app is ad-hoc signed ("sealed") and not notarized. CI checks for
  exactly that (`Signature=adhoc` in `.github/workflows/build.yml`).
- homebrew/cask accepts only casks that pass Gatekeeper without it being
  disabled or bypassed. That needs Developer ID signing and notarization.
  Homebrew 5.0.0 deprecated casks without code signing and said that
  homebrew/cask casks failing Gatekeeper checks would be disabled in
  September 2026. A personal tap can keep the Gatekeeper caveat the draft has.
- The cask itself is the right shape: the universal `.dmg` (so no `arch`
  stanza), with a matching `url` and `sha256`. For a tap it still needs:
  - `caveats` last. The Cask Cookbook's stanza order ends with `uninstall`,
    `zap`, `caveats`.
  - `auto_updates true`, because the app updates itself from GitHub releases.
  - The start-at-sign-in entry in `uninstall` and `zap`: the launch agent
    `com.gitswitch.app.startup`, file
    `~/Library/LaunchAgents/com.gitswitch.app.startup.plist`.
  - A caveat about the push lock. It installs `/etc/gitswitch`,
    `/Library/PrivilegedHelperTools/com.gitswitch.lock-helper`,
    `/usr/local/bin/git-remote-gitswitch-push-blocked`, and an include in
    `/etc/gitconfig`, which `brew uninstall` leaves in place. **Uninstall
    GitSwitch…** in the app's Settings removes the push locks and the lock
    helper; the caveat should point there.

## Scoop

- The draft runs `GitSwitch_0.2.4_x64-setup.exe` with `/S`. That NSIS
  installer is per-machine (`"installMode": "perMachine"` in
  `src-tauri/tauri.conf.json`). It needs administrator rights, installs into
  `C:\Program Files\GitSwitch` outside Scoop's app folder, and adds its own
  Add/Remove Programs entry.
- The draft has no `uninstaller`. `scoop uninstall` would remove only Scoop's
  folder and leave the app installed. The in-app updater would also move the
  real install ahead of the version Scoop recorded.
- Its `notes` ("Draft bucket manifest. Not submitted.") are shown to users
  after an install.
- Either add an `uninstaller` that runs `C:\Program Files\GitSwitch\uninstall.exe`
  with `/S` and say that administrator rights are needed, or leave Scoop out
  until a portable copy is proven. Whether a portable copy passes the push
  lock's checks for administrator-owned files has not been tested.

## WinGet

- The draft is one `singleton` file at `ManifestVersion: 1.6.0`. The
  winget-pkgs repository has deprecated the singleton format and marks schema
  1.6.0 as deprecated. Regenerate it with `wingetcreate` as the multi-file
  layout (version, default locale, installer), at the schema version the
  winget-pkgs pull request template names.
- `InstallerType: exe` should be `nullsoft`. The installer is NSIS, and WinGet
  then knows its silent switches.
- The draft's `Publisher` does not match the installed app's Add/Remove
  Programs entry, which says `gitswitch`. WinGet expects the two to match.
  Tauri uses the second part of the identifier (`com.gitswitch.app`) there
  because `bundle.publisher` is not set. Add `AppsAndFeaturesEntries`
  (Publisher `gitswitch`, ProductCode `GitSwitch`), or set `bundle.publisher`
  in `src-tauri/tauri.conf.json` for later releases.
- `Scope: machine` is right. `ElevationRequirement: elevatesSelf` can be
  added.

## Not prepared

Linux distribution packages beyond the GitHub release (Debian archive, Fedora
Copr, Flathub, AUR) are not prepared. Each has its own review and, for
Flathub, a runtime this Tauri build does not target. The `.deb`, `.rpm`, and
AppImage on the release are the Linux distribution that exists today.

This project is not published to crates.io or npm. The crates.io name
`gitswitch` is already used by a different project (`pkg:cargo/gitswitch`,
source repository `github.com/uziiDevelopment/gitswitch` as reported by
deps.dev on 2026-12-22). Do not publish this app under that crate name.
