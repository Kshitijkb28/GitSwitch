# GitSwitch for VS Code

Shows **which git identity applies to the folder you're working in** — and warns
you *before* you commit as the wrong account.

Companion to the [GitSwitch desktop app](https://github.com/Kshitijkb28/GitSwitch). The app manages your
profiles and the `includeIf` rules in `~/.gitconfig`; this extension reads the
same `profiles.json` and asks git what it actually resolved, so the two can
never disagree.

## What you get

- **Status bar** — the profile and identity for the current repo, plus `↑ahead`
  / `↓behind` counts.
- **Mismatch warning** — if the repo commits as one address while its GitSwitch
  profile says another, the status bar turns amber. This is the "I just
  committed to work with my personal account" mistake, caught before it happens.
- **Push-blocked / behind indicators** in the tooltip.
- **`GitSwitch: Check for incoming commits`** — runs `git fetch` (never `pull`),
  so you can see what's waiting without touching your working tree.

## Commands

| Command | What it does |
|---|---|
| `GitSwitch: Show identity for this folder` | Full detail — repo, branch, identity, profile, SSH key, sync |
| `GitSwitch: Check for incoming commits (fetch)` | Fetches and reports how far behind you are |
| `GitSwitch: Refresh identity` | Re-reads git and profiles.json |

## Settings

- `gitswitch.showStatusBar` (default `true`)
- `gitswitch.warnOnMismatch` (default `true`)

## Publication status

Not published to the Visual Studio Marketplace or Open VSX. Install the
`.vsix` from a GitHub release. The extension is MIT, same as the desktop app
(`LICENSE` in this folder). `npm run package` includes that file. An icon is
included for a future listing. Publishing still needs a Marketplace publisher
login. Do not publish from this checkout until the maintainer says so.

The extension's own `version` in `package.json` stays at `0.1.0` in git. A
tagged CI run rewrites it to the release version before packing. A `.vsix`
built from this checkout with `npm run package` is therefore `0.1.0` unless
you change that field yourself.

## Install

Download `gitswitch-<version>.vsix` from the GitHub release (or the
`gitswitch-vscode` artifact of a CI run), then:

```bash
code --install-extension gitswitch-<version>.vsix
```

or Extensions view → ⋯ → Install from VSIX…. To build it yourself:
`npm ci && npm run package` (it compiles first).

Requires `git` on PATH. The desktop app is optional — without it you still get
the identity readout, just no profile comparison.
