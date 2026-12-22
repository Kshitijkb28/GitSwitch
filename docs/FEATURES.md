# GitSwitch feature reference

This is the feature description that used to open the README, kept here so
none of it is lost. The [README](../README.md) is the shorter introduction.
Behaviour described below is what the application does; it is not a promise
of a future release.

# GitSwitch

Switch git identities **automatically, per folder**. Map each directory to a
GitHub account once — every repo inside commits and pushes as the right
identity, with the right SSH key, forever. No more wrong-account commits.

Built with **Tauri v2** (Rust) + **React** + **Tailwind**. Runs on macOS,
Windows, and Linux.

## How it works

GitSwitch manages a clearly-marked section of your `~/.gitconfig` using git's
native [`includeIf "gitdir:..."`](https://git-scm.com/docs/git-config#_conditional_includes)
mechanism:

- Each **profile** = a git identity (name + email) + an SSH key + a set of folders.
- Repos inside a profile's folders automatically use that profile's identity
  and SSH key (`core.sshCommand` with `IdentitiesOnly=yes`).
- The **default** profile covers everything else.
- A timestamped backup of `~/.gitconfig` is taken before every change (newest 5 kept).

Because each SSH key is registered to exactly one GitHub account, pushes
authenticate as the right account per folder — as long as remotes use SSH
(`git@github.com:...`). The app includes a one-click **"Convert repos to SSH"**
for folders that still use HTTPS.

## Features

- **A terminal, and a record of what the app ran, in a drawer on every page.** `Ctrl`/`Cmd` + `` ` `` opens a
  real shell in the repository you have selected, and it stays open while you
  move between pages. It is the same shell you would open yourself, with the
  same account, SSH key and push block, because those live in your git config
  rather than in this app — so a blocked repository refuses a push here exactly
  as it does in Terminal. On top of that, `git` inside this drawer refuses a
  force push, `--no-verify`, and a push that would skip the system config where
  a push lock lives. Those three are guard-rails against a slip, not a barrier:
  an absolute path to git or a changed `PATH` steps around them, and the drawer
  says so rather than pretending otherwise. The header shows whether *this*
  repository can be pushed at all, so a block is known before a push is typed.
  Beside the shell is **Activity**: every git command GitSwitch itself ran, with
  the exact command, its exit code, how long it took and what git said. Routine
  reads are hidden by default because they are most of it. Anything that looks
  like a credential — a token in a pasted clone URL, the same URL quoted back in
  an error, an `Authorization` header — is replaced with `***` before it is
  stored, not before it is shown.
- **Every dropdown searches.** A list longer than three entries gets a filter
  box of its own: type to narrow it, arrow keys to move, Enter to choose. It
  matches the hidden value as well as the label, so two clones with the same
  name are told apart by their path. Long lists are rendered fifty rows at a
  time and grow as you scroll, so a few hundred repositories open instantly.
- **Ports** — every program listening on a port, listed the way a task manager
  lists programs: one row per program with all its ports and, on macOS and
  Linux, the folder it runs from and the repository and profile that folder
  belongs to. Two copies of one project collide through what one of them left
  running — a dev server, a database, a Compose project — and an AI agent in the
  other copy then finds "something already on this port"; here the person sees
  which copy it was and ends the right one. Programs are grouped into **Apps**
  (you can end these), **Docker containers**, **Services** (with other users'
  programs on macOS and Linux; ending them needs an administrator) and the
  system's own parts, folded at first. The Name, Ports, PID, Memory, CPU and
  Started columns sort on a click, and **Only my repositories** keeps what runs
  from your repositories' folders. A row opens to each port and who can reach
  it, with **Open** and **Copy**, and to the program's file, folder, repository
  and services; right-click or **⋯** for its actions. Arrows, Enter, **Delete**
  (End task), **Ctrl+F** (search) and **F5** (read again) work from the
  keyboard. The list updates every 5 seconds; **Pause** holds it still. **End
  task** asks first, then asks the program to close (a dev server's child
  processes go with it); a program that ignores it gets **Force end**. A port
  published by Docker is stopped through Docker (**Stop container**, or **Stop
  project** for its Compose project), never by ending Docker Desktop's own
  process, which is what holds the socket. What may not be ended from here says
  why: other users' processes and services (with the administrator command to
  copy, such as `sudo kill` or `net stop`), the system's own parts, GitSwitch
  itself and the drawer's shell. Nothing here asks for administrator rights. On
  macOS the listing is `lsof` + `netstat` + `ps`; on Linux `ss` + `/proc`; on
  Windows one PowerShell query, with `netstat` + `tasklist` as the fallback.
  Memory and CPU come from the same tools, and each listing is unit-tested
  against its tool's output.
- **Workspaces** — a repository cloned twice (to work in both with AI agents,
  say) gets a separate identity per copy: an eight-character id kept in the
  copy's own `.git/config` (a rename or move keeps it; nothing is pushed), a
  port offset (the older copy keeps 0, the next takes 100, and so on — or change
  it on the Repository page, where the workspace line also counts what listens
  from this copy and links to those ports), and — for every copy but the first
  — a Compose project name of its own,
  so the first copy's containers and volumes keep their names. The terminal
  drawer exports them (`GITSWITCH_WORKSPACE`, `GITSWITCH_WORKSPACE_PATH`,
  `GITSWITCH_WORKSPACE_NAME`, `GITSWITCH_PORT_OFFSET`, and `COMPOSE_PROJECT_NAME`
  only for a later copy) and prints one dim line saying what the shell got, so
  a dev server or agent started there can take `$GITSWITCH_PORT_OFFSET` into
  account and `docker compose up` lands in this copy's own project. The
  Repository page names the other copies with their branch and changes, and
  warns when two copies have the same branch checked out with uncommitted
  changes in both — commits made in both diverge, and the second push is
  refused. GitSwitch only tells you about the other copy — it never switches a
  branch, edits a port in your project, or renames containers that are already
  running. Those are your decisions. A `docker compose up` from your own
  Terminal in a later copy still uses Compose's default name: the page shows
  the `export COMPOSE_PROJECT_NAME=…` to paste. A linked worktree is a
  workspace of its own; a submodule belongs to its superproject's.
- **Doctor** — one click finds the things that silently send commits to the
  wrong account: an `~/.ssh/config` block pinning one key for github.com, SSH
  keys not registered on any account, hand-written `includeIf` rules fighting
  the managed ones, HTTPS remotes (and **tokens embedded in remote URLs**),
  passphrase-protected keys, and missing folders. Most findings come with a
  one-click fix.
- **Profiles** — create/edit identities, assign folders with a native folder
  picker. A folder can belong to only one profile (auto-deduplicated).
- **Auto Assign** — scan a folder tree, check which of your GitHub accounts
  actually has access to each repo, and map them to the right profile. While
  it searches it shows the folder it is in (with Stop); each repository shows
  its path, and one a profile already holds says so — "Already in Work
  (work-me)", or where Apply would move it.
- **Find repositories** (on the Repository page) — finds the clones on this
  computer that no profile's folders hold, which the page therefore does not
  list: under your home folder, the Clone page's and Auto Assign's folders, the
  folders beside your profile folders and any place you add. It passes over
  hidden, media and package folders and network drives, and does not follow
  links. It asks GitHub which of your accounts can reach each clone and
  proposes the profile whose account can. Tick the ones to add (select all,
  only the clear matches, filter, search, one profile for all the ticked ones,
  hide the ones you never want offered) and add them in one click, or let the
  clear matches be added straight away. Undo takes them off again. The clones
  it finds that a profile already holds are listed too, with that profile and
  its account.
- **Pull requests** (a sidebar page, and the **GitHub** tab on the Repository
  page) — your account's repositories, each with how many pull requests are
  open, ask you for a review or are yours; pick one to see its pull requests:
  everyone's, or created by you, asking your review, assigned to you or
  involving you — open, merged, closed or all, with Refresh. Open one to read its files with their diffs, its
  commits, checks and reviews; approve, ask for changes or comment; and merge
  it (merge commit, squash or rebase) with the commit you reviewed — if someone
  pushed since, GitHub refuses and nothing unreviewed is merged — optionally
  deleting its branch. The GitHub tab also lists the repository's
  collaborators and pending invitations, invites someone by username with a
  role, and removes access. You act as one of your accounts (the profile's own
  by default); its token never leaves the app's Rust side.
- **Uninstall** (a sidebar page) — the apps on this computer: `.app` bundles
  on macOS (App Store and Homebrew ones marked), the programs in "Installed
  apps" and the Store apps on Windows, and on Ubuntu the apps in the menu
  (.deb, Snap, Flatpak, AppImage) or every package. Uninstalling one goes step
  by step: what will happen (the exact command on Windows and Ubuntu, and on
  Ubuntu every other package apt would remove with it), then the app goes —
  to the Trash on macOS, by its own uninstaller on Windows, by dpkg / snap /
  flatpak on Ubuntu. Only once it is really gone does GitSwitch look for what
  it left behind, and only in the places apps keep their data, only by its
  exact id or name — never another app's folder, a sibling product's
  (`…Chrome.canary`), a shared vendor folder, a generic name or anything
  reached through a link. Sure ones are ticked, maybes are not; ticked ones go
  to the Trash / Recycle Bin, each checked again first. What needs the
  administrator is listed with its command, never deleted by GitSwitch. On
  Windows the registry (your own HKCU settings) is an option, with a `.reg`
  backup. GitSwitch itself and what it needs (git, its web view) are not
  removed from here — **Settings › Uninstall GitSwitch** takes back
  everything GitSwitch set up (its `~/.gitconfig` block, the guards and push
  blocks in your repositories, the push locks behind the administrator prompt,
  its sign-ins) and then removes the app, keeping your SSH keys and
  repositories.
- **Net speed** (a sidebar page) — download and upload speed now, the
  connection in use (with the Wi-Fi network and signal when the system shares
  them), a live graph, each adapter, and the data used today, this month and
  since GitSwitch started (Wi-Fi, Ethernet and mobile only, not VPNs or virtual
  machines, which carry the same data again). **Test my internet speed** runs
  Cloudflare's speed test (speed.cloudflare.com) on demand, using up to about
  100 MB; nothing else is sent anywhere. The speed can also be shown outside
  the window: on Windows as numbers in the tray icon, as a speed bar (on the
  taskbar or anywhere on the screen), or both. When app icons or the tray need
  the bar's place on the taskbar, it moves to the nearest free spot and stays
  there until it is dragged or **Put it back beside the clock** resets it; in
  the menu bar on macOS and the top bar on Ubuntu,
  optionally with a floating speed bar. **Start with Windows** (**Open at
  login** on macOS, **Start when I log in** on Ubuntu) starts GitSwitch at
  sign-in, without its window, to show the speed.
- **Clone** — clone over SSH as the right account. The destination folder's
  profile decides the key, or pick one with **Clone as** (the new folder is then
  added to that profile). Downloads submodules with the same result as
  `git clone --recurse-submodules`, downloads Git LFS content (a clone without
  it looks complete but every large file is a pointer stub; the option is on
  by default and the result says what state the large files are in either
  way), notices when the repo is already cloned
  (and can switch an HTTPS clone to the SSH link), and explains refusals —
  unregistered key, missing org SSO authorization, or an organization that
  requires SSH certificates (`org-<id>@github.com` links). A **sparse** mode
  clones metadata only and lets you tick just the folders you need.
- **Repositories** — every repository your signed-in GitHub accounts can reach
  (owned, collaborator and organization), with search, filters and paging.
  Each one can be cloned in a click — straight into the Clone page with the
  right link and a suggested profile — or opened if it's already on disk.
  The first ten repositories appear as soon as GitHub answers; the rest load in
  the background (a "loading more" note shows until they are all in), and
  switching accounts clears the previous account's list at once.
- **Publish** — a repository with no remote yet is published from the
  Repository page: **Publish branch** opens **Publish this repository**, which
  creates the repository on GitHub without leaving the app (as one of your
  accounts, under that account or one of its organizations, private unless you
  pick **Public**, and empty: no README, licence or .gitignore), adds it as
  `origin` and publishes the branch. **Use an address** takes the address of an
  empty repository made elsewhere instead; it is checked before anything is
  saved. The **GitHub** tab's **Settings** changes who can see a repository
  (**Make public…** / **Make private…**) and deletes it on GitHub (**Delete on
  GitHub…**, with its name typed; the folder on this computer is not touched).
  **Create it again on GitHub…** makes a deleted one again under the same name.
- **Changes** — the everyday git loop, without leaving the app: see every
  changed file with its real diff, stage and unstage individual files, discard
  (with an explicit confirmation naming what gets deleted), commit as the
  folder's own identity, pull, push and update submodules. Pull offers all
  three strategies — fast-forward, merge, rebase — each with a sentence saying
  what it will do to *your* commits before it runs, because `git pull` alone
  behaves differently depending on settings you may not know you have. Nothing
  is forced and nothing is bypassed: no `--force`, no `--no-verify`, no
  amending a commit that is already pushed, and conflicts are surfaced for you
  to resolve rather than resolved behind your back. Long operations keep
  running while you browse other pages.
  - **Submodules** are listed from `git ls-files` plus `.gitmodules` — never
    `git submodule status`, which aborts on the first gitlink missing from
    `.gitmodules` and hides every other one. Each shows where it moved from and
    to, what is dirty inside it, and whether git can fetch it at all; clicking
    one opens it as its own repository.
  - **Sync — the latest from upstream, your commits on top.** For anyone who
    works on a branch that also receives other people's commits, in a
    repository with or without submodules. *Assess* fetches and shows exactly
    what would happen: how many of your commits are replayed on top of how many
    incoming ones, which submodules are rebased (onto the commit upstream
    records for them — never their remote's tip), which are fast-forwarded,
    which are left alone, and every reason the sync would refuse (a submodule
    checked out at a commit your branch does not record, two of your commits
    moving one submodule pointer, an upstream pointer nobody can fetch…). *Sync
    now* runs it: a backup branch in every repository it touches first, your
    uncommitted changes stashed and put back (or the sync refuses, if you turn
    that off), the superproject rebased with git's own behaviour pinned so
    `rebase.updateRefs` or `submodule.recurse` in your config cannot change the
    result, each submodule your commits move rebased when the superproject
    stops on its pointer, and the rest aligned afterwards. A conflict pauses it
    where the conflict is — resolve on the Changes page, then *Continue sync*;
    *Abort sync* puts the superproject **and** the rebased submodules back,
    which `git rebase --abort` alone would not. Commits upstream already
    contains are dropped and named; submodules checked out ahead of what the
    branch records are named, with one button to record them. Nothing is
    pushed — ever.
  - **Git LFS**: a clone made without git-lfs (or with `GIT_LFS_SKIP_SMUDGE`)
    looks complete but every large file is a pointer stub, and `git status`
    never says so. The Changes page counts the stubs and offers `git lfs pull`,
    setting the repository's LFS filters up first when they were never
    configured — the state in which `git lfs pull` exits 0 and downloads
    nothing. **Browse files…** opens the whole list folder by folder, with
    each file's real size shown before anything is downloaded, and downloads
    one file, one folder or any selection of them — `git lfs fetch --include`
    brings the objects, `git lfs checkout` writes them out. Both read their
    arguments as patterns, so each path is escaped to match only itself: a file
    really called `shot*1.bin` downloads that file and not its neighbours. A
    running download reports the file and the bytes it is on, and a failure
    names what is still missing rather than reporting success next time round.
  - **Inside submodules.** Every populated submodule gets its own section on
    the page — its conflicts, staged, unstaged and new files, with the same
    stage / unstage / discard / diff actions and its own commit box committing
    as the submodule's identity. Commit inside, then record the pointer in the
    superproject with one click. The parent's gitlink row jumps to the section.
  - **Branches.** Switch, create (from the current branch, another one, or the
    commit you are looking at), rename and delete from the page. A switch that
    would overwrite uncommitted changes is refused with the files named; a
    branch whose commits no other branch holds is only deleted after you
    confirm, and the result prints the command that brings it back.
  - **Tidy up.** *Undo last commit* (its changes come back staged; refused
    when the commit is already on the remote — revert it instead), *Stash
    changes* (with or without new files; never ignored ones), *Reset to
    upstream* (your unpushed commits leave the branch, a
    `gitswitch-before-reset-<time>` branch keeps them, and the undo command is
    printed), *Discard everything* (optionally deleting new files, optionally
    stashing first). Nothing that is already on the upstream is ever dropped:
    that would need a force-push, which GitSwitch never does.
  - **Stashes.** The list with apply, pop and drop (a dropped stash's id and
    the `git stash store` command that restores it are shown), each stash's
    files, and *Restore file* for taking one file back out of a stash — the
    recovery a failed autostash needs. A stash or autostash that cannot be
    re-applied leaves ordinary conflicts, and the page says where they came
    from.
  - **Repository states.** Save where you are — the commit, the branch, what
    is staged and every changed or new file, with the submodules and nested
    repositories inside — and come back to it later. A repository keeps up to
    four to begin with; *Keep up to* changes that. *Go back* first saves what
    is there now as *Before going back*, so it can be undone, keeps the commits
    that leave the branch on a backup branch, then makes the files exactly as
    saved. When those commits are already pushed, the branch moves back only if
    you say so; otherwise the state goes onto a new branch. States stay inside
    the repository: they survive restarts, are never pushed and never show in
    History. Ignored files are not part of a state.
  - **Conflicts.** *Keep mine* / *Take theirs* per file or for all, with both
    sides named in your words — during a rebase git's "ours" is the upstream
    and "theirs" is your commit, and the buttons map that for you.
  - **Pull with rebase on a dirty tree.** Rebase pulls still refuse a dirty
    tree by default; turn on *Stash my changes around the rebase* and git's
    autostash is used, with a re-apply that conflicts reported as such rather
    than hidden.
- **Push blocking** — per profile *and* per repository. A blocked repo refuses
  `git push` **in your terminal too**, via two mechanisms with different blind
  spots: a `pushInsteadOf` rewrite in the repo's own `.git/config` (which
  `--no-verify` cannot get past) and a `pre-push` hook (which catches remote
  forms the rewrite can't, and chains any hook already there — Git LFS's, for
  instance — instead of replacing it). Pull and fetch keep working. The app
  states plainly what this does *not* stop: it is a guard-rail against
  accidents, not a lock — anyone with a terminal can turn it off with one git
  command, a longer `pushInsteadOf` of their own wins (git picks the longest
  match, in any scope), and `GIT_CONFIG_NOSYSTEM=1` skips it.
- **Push lock** — the same block, written by a small privileged helper into
  **administrator-owned, system-wide** git config (`/etc/gitconfig` →
  `/etc/gitswitch/` on macOS and Linux), so that turning it off — from the app,
  a terminal, a script or an AI agent — needs the **administrator password**.
  Every lock and unlock shows the operating system's own prompt; the job is a
  one-time file whose checksum is part of the approved command, so a cached
  approval cannot be replayed with different content. A refused push prints an
  explanation addressed to people and agents ("Do not work around this; ask the
  owner to unlock it, which requires their administrator password") and never a
  command that would disable it. The repository's own flag, rewrite and hook
  become mirrors the app re-applies whenever they are removed, with an event
  log; the helper keeps an administrator-only audit log. Doctor checks every
  layer. What it does **not** stop, stated in the app: a user of the account
  who deliberately sets `GIT_CONFIG_NOSYSTEM=1`, gives the remote an explicit
  `pushurl`, supplies their own `git-remote-gitswitch-push-blocked`, uses another
  git binary, or copies the repository elsewhere — git's own manual says the
  system scope is protected *by* the environment, not *against* the user. The
  lock is purely local; nothing is sent to or configured on GitHub. To remove
  everything by hand as an administrator:
  `sudo /Library/PrivilegedHelperTools/com.gitswitch.lock-helper --uninstall-all`
  (Linux: `sudo /usr/local/lib/gitswitch/lock-helper --uninstall-all`; Windows,
  elevated: `C:\ProgramData\GitSwitch\lock\bin\gitswitch-lock-helper.exe --uninstall-all`).
  Dragging the app to the Trash does not run that.

  | | macOS | Linux | Windows |
  |---|---|---|---|
  | Where the rule lives | `/etc/gitconfig` → `/etc/gitswitch/` (root:wheel) | `/etc/gitconfig` → `/etc/gitswitch/` (root:root) | `<Git for Windows>\etc\gitconfig` → `C:\ProgramData\GitSwitch\lock` (Administrators-only DACL) |
  | The prompt | macOS administrator name + password (`osascript`) | polkit agent password; `sudo -A` or the exact `sudo` command over ssh | UAC: a consent click on an administrator account, a password on a standard one (Doctor says which) |
  | Proven by | `scripts/verify/lock.sh` (test root) on every push, the real helper as root on the macOS runner, and the manual checklist for the dialog | the real helper as root on the Ubuntu runner | the real helper elevated on the Windows runner (UAC is off there, so the dialog itself is a manual check) |
- **History** — browse branches (local/remote, ahead/behind), paginated commit
  history with a real commit graph (lanes, forks and merges drawn the way
  `git log --graph` does), per-commit detail with files changed and signature
  status, message search, a **GitHub account filter** (narrow the repo list to
  one profile, and optionally show only that identity's commits), and a merge
  panel showing which branches already contain the one you're looking at.
  **Fetch** shows where your branch and its remote each point and which
  commits you haven't pulled yet — it never merges or touches your working
  tree, and verifies that before reporting success.
  - **Go to commit.** Paste a commit id, short id or ref to open it. Every
    commit's detail offers: *Go back to this commit* — look at it (detached),
    or move the branch there keeping the later changes unstaged, staged, or
    dropping them (a backup branch first, the undo command afterwards); *Start
    a branch here*; *Undo this commit* (a revert, with the side to keep when it
    is a merge); *Cherry-pick onto* the current branch; *Copy hash*; and the
    line diff of every file it touched. A reset that would drop commits already
    on the upstream is refused and the alternatives are offered instead.
    Anything that ends in a conflict hands you to the Changes page.
  - **Fetch vs Check GitHub.** *Fetch* runs `git fetch` in the folder: it
    updates your copy of the remote branches (`origin/*`) and nothing else —
    your branch, your files and your unpushed commits stay put, nothing is
    merged. *Check GitHub* asks the remote where the branch is without
    downloading anything at all (no objects, no remote refs, not even
    `FETCH_HEAD`), says how many commits are new since your last fetch when
    that can be known (the objects are already here, or a signed-in GitHub
    account can answer), and offers *Fetch now*.
  - **Submodules.** A repository's populated submodules are listed as chips
    with their own ahead/behind; pick one and the page browses that submodule
    (branches, commits, Fetch and every commit action belong to it) until you
    go back to the repository. Fetch on the repository itself updates its
    remote branches only; git fetches submodules on demand.
- **Commit Audit** — finds commits authored with the wrong identity, rewrites the
  ones you haven't pushed (keeping a backup branch, never touching published
  history), and can install a `pre-commit` guard that blocks future mistakes.
- **Commit signing** — per profile, turn on SSH signing (`gpg.format=ssh`) for
  GitHub's *Verified* badge. GitSwitch keeps `~/.ssh/allowed_signers` in sync
  automatically, which is the step that's easy to get wrong by hand.
- **SSH key wizard** — generate Ed25519 keys, register them on a GitHub account
  in one click (via `gh`), test the connection, delete old keys.
- **GitHub sign-in** — device-flow OAuth *and* instant sign-in via your
  existing GitHub CLI (`gh`) logins; autofill profile name/email from an account.
  The page shows which login `gh` itself uses (the one git's HTTPS credential
  helper acts as) and can make another one active — `gh auth switch`, without a
  terminal. GitSwitch's own reads always name their account.
- **Updates** — GitSwitch looks for a newer release shortly after it starts
  and every six hours; when one is out, the sidebar says **Update available**.
  **Settings › About** checks on demand and installs it (**Install v… and
  restart**), but not while a git operation is running. Each copy updates from
  the same kind of installer it came from, and only to a release signed with
  the project's key. A copy of 0.1.0 is updated by hand once.
- **Tray icon**, toast feedback, and a Settings view of the managed gitconfig.
  Pages remember where you were (selected repo, branch, filters) between visits.

## VS Code extension

`vscode-extension/` is a companion extension that surfaces the active identity
where you actually commit — a status-bar readout, an amber warning when a repo's
git identity doesn't match its GitSwitch profile, and a fetch-only "what's
incoming" check.

It reads the same `profiles.json` this app writes rather than reimplementing
anything, so the two can't drift apart.

Install it from the `.vsix` attached to each GitHub release (also kept as the
`gitswitch-vscode` artifact of every CI run):

```bash
code --install-extension gitswitch-<version>.vsix   # or Extensions → ⋯ → Install from VSIX…
```

Or build it from source — `npm run package` compiles it first:

```bash
cd vscode-extension && npm ci && npm run package
```

## Install

Download the installer for your OS from the GitHub **Releases** page. The
builds are not notarized by Apple or signed for Microsoft, so the first open
needs one extra step on macOS and Windows — see
[First open on macOS](../BUILD.md#first-open-on-macos) and
[Installing on Windows](../BUILD.md#installing).

## Requirements

- **macOS:** the first time, macOS asks to confirm opening an app that is not
  notarized — see [First open on macOS](../BUILD.md#first-open-on-macos).
- **git** (required). Remote URL rules need git 2.36 or newer.
- **ssh / ssh-keygen** (preinstalled on macOS, Linux, Windows 10+)
- **gh** — the [GitHub CLI](https://cli.github.com) (optional; powers the
  one-click key registration, CLI sign-in, and autofill)

## Development

Read [Sandbox the development build](../CONTRIBUTING.md#sandbox-the-development-build)
first: a development build uses your real git config, SSH keys and sign-ins.

```bash
npm install
npm run tauri dev     # run the full app from source (hot reload)
```

## Building installers

See **[BUILD.md](../BUILD.md)** for per-OS builds, the Docker-based Linux build,
and the CI workflow that produces macOS/Windows/Linux installers from a git tag.

```bash
npm run tauri build                    # installer for this machine's OS
docker compose run --rm builder        # Linux .deb/.AppImage/.rpm from any machine
docker compose up app                  # the app in Docker, shown at http://localhost:6080/vnc.html
```

## Testing

```bash
cargo run --manifest-path src-tauri/Cargo.toml -p gitswitch-sidecars -- debug   # sidecars the build needs
(cd src-tauri && cargo test --workspace)                                       # Rust unit tests
```

The other checks are listed in [Tests](../CONTRIBUTING.md#tests).
