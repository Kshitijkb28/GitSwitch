# Lesson 1: Linux basics

**Why this comes first.** Almost everything in DevOps runs on Linux. The machine GitHub uses to build GitSwitch's Linux installers is Ubuntu (`runs-on: ubuntu-22.04` in `.github/workflows/build.yml`). Docker containers are small Linux systems. Kubernetes, Jenkins, Nginx and Prometheus run on Linux servers. So the first skill is feeling at home in a Linux terminal.

**What you already have.** WSL (Windows Subsystem for Linux) runs a real Ubuntu 24.04 inside Windows. Your `D:` drive is `/mnt/d` inside it, so GitSwitch is at `/mnt/d/GitSwitch`.

**How long.** About an hour, in 5 parts. After each part, tell Claude "done part N", or paste anything that looks wrong.

---

## Part 1: open Ubuntu and look around

Start menu → type **Ubuntu** → Enter. You see a *prompt*:

    you@your-pc:~$

It reads `user@computer:folder$`, and `~` means your home folder (`/home/you`). Type each command, then press Enter:

| Command | What it shows |
|---|---|
| `whoami` | your Linux user name |
| `pwd` | the folder you are in ("print working directory") |
| `ls` | the files here (none yet) |
| `ls -la` | everything, hidden files too (names starting with `.`), with details |
| `cat /etc/os-release` | a file's contents: which Linux this is (Ubuntu 24.04.3 LTS) |
| `free -h` | the memory Ubuntu may use and uses now (`-h`: in GB and MB) |
| `df -h /` | disk space |

Now walk the folder tree: `cd /`, then `ls`.

| Folder | What lives there | Closest thing on Windows |
|---|---|---|
| `/home/you` | your files | `C:\Users\you` |
| `/etc` | programs' settings | the registry, ProgramData |
| `/usr/bin` | programs (`ls`, `git`, `python3`) | `C:\Program Files` |
| `/var/log` | logs | Event Viewer |
| `/tmp` | temporary files | `%TEMP%` |
| `/mnt/c`, `/mnt/d` | your Windows drives | `C:`, `D:` |

`cd` on its own (or `cd ~`) takes you home again.

Keys that save time:

- **Tab** completes names: type `cd /us` and press Tab.
- **↑** brings back earlier commands.
- **Ctrl+C** stops the running command; **Ctrl+L** clears the screen.
- **Ctrl+Shift+V** (or right-click) pastes, **Ctrl+Shift+C** copies. Plain Ctrl+C means "stop" here.

---

## Part 2: files, editing and permissions

Everything after a `#` is a comment: you don't type it.

    mkdir -p ~/lab                       # make a folder (-p: fine if it exists)
    cd ~/lab
    echo "hello from Linux" > note.txt   # > puts a command's output in a file
    cat note.txt
    echo "second line" >> note.txt       # >> adds to the end instead
    cat note.txt
    cp note.txt copy.txt                 # copy
    mv copy.txt old.txt                  # move, which is also how you rename
    ls -l
    rm old.txt                           # delete: there is no Recycle Bin

**Edit a file:** `nano note.txt`. Type a line, then **Ctrl+O** and **Enter** to save, **Ctrl+X** to close.

**Read the permissions** in a line of `ls -l`:

    -rw-r--r-- 1 you you 29 Dec  1 10:30 note.txt

- 1st character: `-` is a file, `d` a folder
- `rw-`: the owner (you) can **r**ead and **w**rite
- `r--`: your group can read
- `r--`: everyone else can read
- an `x` would mean "can be run as a program"; `chmod +x file` adds it (Part 5)

**Install programs.** `sudo` runs one command as the administrator (*root*), like clicking Yes on Windows' admin prompt. `apt` is Ubuntu's app store for the terminal.

    sudo apt update                  # refresh the list of programs
    sudo apt install -y tree htop    # install two small tools
    tree ~/lab                       # your folder, drawn as a tree
    htop                             # Linux's task manager: q quits

`sudo` asks for your **Linux** password, the one you chose when you set up Ubuntu. Nothing appears while you type it, not even dots: that's normal. Forgot it? In Windows PowerShell, `wsl -u root passwd <your-linux-user>` sets a new one.

---

## Part 3: GitSwitch from Linux, and a line-ending surprise

    cd /mnt/d/GitSwitch
    ls
    head -20 package.json                            # the first 20 lines
    grep -n "ubuntu" .github/workflows/build.yml     # the lines that say "ubuntu", numbered
    git log --oneline -5                             # the last 5 commits, as on Windows
    git status --short | wc -l                       # how many files git thinks changed

On Windows the same `git status` lists only the folders git doesn't track yet (one or two lines). Ubuntu says more than 200, but nothing changed. Look:

    head -3 .dockerignore | cat -A

    node_modules^M$
    dist^M$
    dist-linux^M$

`cat -A` shows invisible characters. `$` is the end of a line and `^M` is a *carriage return* (CR). Windows ends lines with CR + LF, Linux with LF alone. Git for Windows writes your files with CR + LF (its setting `core.autocrlf=true`). Ubuntu's git doesn't know that, so every line looks changed.

Tell Ubuntu's git to read CR + LF as LF. The setting is saved in `~/.gitconfig` inside Ubuntu only; Windows doesn't change.

    git config --global core.autocrlf input
    git status --short | wc -l        # now the same as on Windows

**Rule for this course:** change and commit GitSwitch from Windows; use Ubuntu to read, run and test it. Two git programs writing one folder at the same moment can trip over each other. If git ever says `index.lock': File exists`, GitSwitch or VS Code was using git right then: wait a second and try again.

The same CR breaks scripts. A script saved with CR + LF stops in Linux with `$'\r': command not found`. That's why GitSwitch's `.gitattributes` says `*.sh text eol=lf`: shell scripts always get LF.

---

## Part 4: processes and ports (the Ports page, by hand)

A **process** is a running program, and each one has a number, its **PID**. A **port** is a numbered door a program listens on for connections. Web servers use 80 and 443, development servers 3000, 5173 or 8080.

You need two Ubuntu windows: open Ubuntu a second time from the Start menu.

**Window 1:** start a small web server that shows GitSwitch's files.

    cd /mnt/d/GitSwitch
    python3 -m http.server 8080 --bind 127.0.0.1

It prints `Serving HTTP on 127.0.0.1 port 8080` and keeps running, so the prompt doesn't come back. That's what servers do.

**Window 2:** find it.

    ps aux | grep http.server       # the 2nd column is the PID
    ss -tlnp | grep 8080            # who listens on port 8080

- `|` is a **pipe**: the output of the command on the left becomes the input of the one on the right. `grep` keeps only the lines with your word. (The second line of `ps aux | grep` is grep itself, searching for the word.)
- `ss -tlnp` stands for **t**cp, **l**istening, **n**umbers instead of names, **p**rocess. Look for `127.0.0.1:8080` and `users:(("python3",pid=...))`.
- `127.0.0.1` means "this computer only". Without `--bind 127.0.0.1`, Python would listen on every network address. On a real server that means the whole network.

**On Windows:**

1. Open http://localhost:8080 in your browser: GitSwitch's files, served by Linux.
2. Open GitSwitch → **Ports**, press **Ctrl+F** and type `8080`. The row is in **Apps** and is named **Windows Subsystem for Linux** (the program `wslrelay`). Open it: **This computer only**.

Windows doesn't see `python3`. It sees WSL's relay, which carries each connection into Ubuntu. **Don't click End task on it:** that cuts every Ubuntu port off from Windows, and the server inside Ubuntu keeps running anyway.

**Stop the server where it lives:** press **Ctrl+C** in Window 1. (`kill <PID>` in Window 2 does the same.) Then

    ss -tlnp | grep 8080      # prints nothing now

and the row leaves GitSwitch's Ports page within a few seconds.

---

## Part 5: your first script

DevOps means automating what you would otherwise type by hand. A shell script is the simplest automation: a text file of commands, run from top to bottom.

    nano ~/lab/repo-report.sh

Paste this in (Ctrl+Shift+V), save (Ctrl+O, Enter) and close (Ctrl+X):

```bash
#!/usr/bin/env bash
# repo-report.sh: a one-screen report about the GitSwitch project.
set -euo pipefail                  # stop at the first command that fails

repo=/mnt/d/GitSwitch              # a variable: a name for a value
cd "$repo"

echo "Project    : $(basename "$repo")"
echo "Branch     : $(git branch --show-current)"
echo "Last commit: $(git log -1 --format='%h %s (%cr)')"
echo "Commits    : $(git rev-list --count HEAD)"
echo "Version    : $(grep -m1 '"version"' package.json | cut -d'"' -f4)"
echo "Rust files : $(find src-tauri/src -name '*.rs' | wc -l)"
echo "React files: $(find src -name '*.tsx' | wc -l)"
```

Make it runnable, then run it:

    chmod +x ~/lab/repo-report.sh
    ~/lab/repo-report.sh

You'll see something like:

    Project    : GitSwitch
    Branch     : DevOpsLab
    Last commit: ae72fbd Ports page: a task manager for listening ports (v0.2.4) (#20) (2 hours ago)
    Commits    : 161
    Version    : 0.2.4
    Rust files : 69
    React files: 85

What each piece does:

| Piece | Meaning |
|---|---|
| `#!/usr/bin/env bash` | the first line (the "shebang") names the program that runs the file: bash |
| `set -euo pipefail` | stop on the first error, on an unknown variable, or when a step of a pipe fails |
| `repo=/mnt/d/GitSwitch` | a variable (no spaces around `=`); `$repo` uses it |
| `$( ... )` | run a command and put its output right here |
| `"$repo"` | quotes keep a value with spaces in it as one piece |
| `wc -l` | count lines |
| `cut -d'"' -f4` | split the line at each `"` and keep the 4th piece |

**Try it yourself:** add a line that prints how many files git tracks. Hint: `git ls-files | wc -l`.

---

## Check

Tell Claude **"lesson 1 done"**. Claude checks from Windows that:

- `~/lab/note.txt` exists,
- `tree` and `htop` are installed,
- Ubuntu's git has `core.autocrlf=input`,
- `~/lab/repo-report.sh` is runnable and prints the report.

Then your script is copied into this folder (`devops/01-linux-basics/repo-report.sh`) and committed to the `DevOpsLab` branch, but only after you say OK.

## Words from this lesson

- **shell**: the program that reads your commands (here, bash)
- **prompt**: `you@your-pc:~$`, the shell waiting for a command
- **path**: a file's address, like `/mnt/d/GitSwitch`
- **root**: the top folder `/`, and also the administrator user
- **sudo**: run one command as root
- **package**: a program `apt` installs
- **permissions**: `rwx` for the owner, the group and everyone else
- **process, PID**: a running program, and its number
- **port**: a numbered door a server listens on
- **pipe** `|`: one command's output into the next command
- **redirect** `>` and `>>`: a command's output into a file
- **script**: a file of commands
- **CR LF, LF**: Windows' and Linux's line endings

## Cheat sheet

    pwd   ls -la   cd <folder>   cd ..   cd ~       where am I, what's here, move around
    cat   head   tail   less   nano                 read and edit files
    mkdir -p   cp   mv   rm   rm -r                 make, copy, move, delete
    chmod +x   sudo   apt install                   permissions, admin, install
    ps aux   htop   kill <PID>   ss -tlnp           processes and ports
    grep   wc -l   |   >   >>                       search, count, pipe, redirect
