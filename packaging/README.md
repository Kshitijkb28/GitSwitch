# Distribution drafts

These manifests describe the **0.2.4** GitHub release assets. They have not
been submitted to WinGet, Scoop, Homebrew, or any Linux repository.

Do not publish them as-is until:

1. The project licence is MIT (`LICENSE`, copyright 2026 Kshitij Bhardwaj). The fields below say MIT. They still have not been submitted. Catalogues may still reject an unsigned or unnotarized build.
2. The unsigned Windows installer and the unnotarized macOS app are acceptable to that catalogue. WinGet and Homebrew often refuse or warn on unsigned and unnotarized builds. This session did not submit anything, and did not run the installers.
3. The NSIS silent switch is confirmed. Tauri's NSIS bundler uses `/S`. `src-tauri/windows/hooks.nsh` does not override it. It was not executed against `GitSwitch_0.2.4_x64-setup.exe` here.
4. Checksums are re-read from the release's `SHA256SUMS.txt` if the asset is rebuilt. The values in these files match the 0.2.4 `SHA256SUMS.txt` downloaded on 2026-12-22.

| File | SHA256 |
| --- | --- |
| `GitSwitch_0.2.4_x64-setup.exe` | `abb707a845befd138903dc2d9055d6822fe4a24a13df4b75f5539d22e003641d` |
| `GitSwitch_0.2.4_x64_en-US.msi` | `0ab28fbe2bd03807e391c594c6dea9de23b04997e343239e54d7173dd3810884` |
| `GitSwitch_0.2.4_universal.dmg` | `ee2cd7787600cea47842f3fe168bdcb4ccb0424b205ffcdbd4b36f6d51eff83a` |
| `GitSwitch_0.2.4_amd64.deb` | `d9a8ee5b369239a1150597c112a77435d88ce7257ca72142b042b64ffd3bd362` |
| `GitSwitch_0.2.4_amd64.AppImage` | `34918fee029751dd9e3dd65a4c5c2cf5da4ce497de4eca7a2b787d61bd71ec4d` |
| `GitSwitch-0.2.4-1.x86_64.rpm` | `6c390cd06301658ba0944308515fea56b558563861007802d6cfd25e5ed66c1e` |
| `gitswitch-0.2.4.vsix` | `43eda989da7579e1ddf36c0f98a92f2bc2a546896c836ec9caafb7790943656b` |

Linux distribution packages beyond the GitHub release (Debian archive, Fedora
Copr, Flathub, AUR) are not prepared. Each has its own review and, for
Flathub, a runtime this Tauri build does not target. The `.deb`, `.rpm`, and
AppImage on the release are the Linux distribution that exists today.

This project is not published to crates.io or npm. The crates.io name
`gitswitch` is already used by a different project (`pkg:cargo/gitswitch`,
source repository `github.com/uziiDevelopment/gitswitch` as reported by
deps.dev on 2026-12-22). Do not publish this app under that crate name.
