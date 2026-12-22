# Lesson 2: Git, GitHub and GitHub Actions

**The picture.** Think of a recipe book that remembers every change anyone ever made to it (that's **Git**), kept in a shared kitchen where the whole team reads and suggests changes (**GitHub**), with a robot cook who tries every changed recipe before it reaches customers (**GitHub Actions**).

You already watched this robot work in lesson 0: it spent 43 minutes checking the Ports change, and it built GitSwitch 0.2.4's installers when the `v0.2.4` tag arrived. Now you read its instructions.

About 45 minutes. Everything here only *reads*; nothing changes on GitHub.

---

## Part 1: Git words, on GitSwitch's real history

Open Ubuntu:

    cd /mnt/d/GitSwitch
    git log --oneline -5

    ae72fbd Ports page: a task manager for listening ports (v0.2.4) (#20)
    ed10217 chore: version 0.2.4
    8fb49cf feat(ports): the Ports page works like a task manager
    c2fde53 History: branches and commits scroll in their own boxes (v0.2.3) (#19)
    a48fc01 chore: version 0.2.3

- A **commit** is one saved snapshot of the whole project, with a message. `ae72fbd` is its short name.
- `(#20)` means it arrived through **pull request 20**: a request to add a branch's commits to `main`, where the robot's checks run and someone reviews.

        git tag --sort=-creatordate | head -5

        v0.2.4
        v0.2.3
        v0.2.2
        v0.2.1
        v0.2.0

- A **tag** is a name stuck on one commit, like a bookmark. Pushing a tag that starts with `v` is what makes a release.

        git branch -r | head -8

- A **branch** is a separate line of work. `origin/...` are the branches on GitHub ("origin" is the usual name for the GitHub copy). This course was written on the branch `DevOpsLab`, then merged into `main`.
- **push** sends your commits to GitHub; **pull** fetches other people's.

---

## Part 2: read the robot's instructions (build.yml)

The whole pipeline is one file: `.github/workflows/build.yml`. A **workflow** has **jobs**; a job runs on a fresh machine (a **runner**) and has **steps**.

**When does it start?** Lines 6 to 15, the `on:` part:

    head -15 .github/workflows/build.yml | tail -10

On a push to any branch, on a tag starting with `v`, on a pull request, or by hand (`workflow_dispatch`). The `"!dependabot/**"` line leaves out the branches of Dependabot, GitHub's robot that proposes package updates: their pull requests are checked instead.

**Which jobs?** Jobs sit two spaces in, alone on their line:

    grep -nE "^  [a-z-]+:[[:space:]]*$" .github/workflows/build.yml

    7:  push:
    39:  verify-lock:
    192:  verify-frontend:
    257:  verify-extension:
    293:  release-extension:
    313:  release-updater:
    343:  build:

(Line 7 belongs to `on:`; the rest are the six jobs.) Without `[[:space:]]*`, this finds nothing in Ubuntu: every line of this file ends with Windows' invisible `\r` (lesson 1, Part 3).

**Which machine, and in what order?**

    grep -nE "needs:|runs-on:" .github/workflows/build.yml

    45:    runs-on: ${{ matrix.os }}
    194:    runs-on: ubuntu-22.04
    258:    runs-on: ubuntu-22.04
    295:    needs: [build, verify-extension]
    298:    runs-on: ubuntu-22.04
    315:    needs: [build]
    318:    runs-on: ubuntu-22.04
    360:    runs-on: ${{ matrix.platform }}

- `runs-on: ubuntu-22.04`: a fresh Ubuntu machine, thrown away after the job.
- `${{ matrix.os }}`: a **matrix** runs the same job once per entry. `verify-lock` and `build` run three times: Windows, macOS, Ubuntu. That's how one file builds installers for three systems.
- `needs: [build]`: wait for `build` first. Jobs without `needs` run side by side.

Open `.github/workflows/build.yml` in VS Code and find these in it:

| You see | It means |
|---|---|
| `uses: actions/checkout@11d5960a…  # v4.4.0` | run someone else's ready-made step, pinned to one exact commit so nobody can change it under you |
| `run: npm ci` | run a command in the runner's shell |
| `if: matrix.os == 'ubuntu-22.04'` | only on Ubuntu |
| `${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}` | the signing key, stored encrypted in GitHub's settings, never in the file |
| `permissions: contents: read` | the job may read the code and change nothing |
| `persist-credentials: false` | don't leave a GitHub token on the runner's disk |

**Real numbers** from the 0.2.4 release run (https://github.com/Kshitijkb28/GitSwitch/actions/runs/46500787642): 10 jobs. `verify-extension` took 29 seconds. `verify-frontend` took 15.7 minutes, and 14 of those were the headless browser suites at the end.

---

## Part 3: the lab's own workflow

This course added one workflow: `.github/workflows/devops-lab.yml`. It runs only when something in `devops/` changes, and it has two jobs:

**`lint`** checks the lab's files without running anything:
1. `shellcheck`: common mistakes in the shell scripts.
2. The Python exporter of lesson 7 compiles.
3. Terraform is installed with the lab's own `install-tools.sh` (checksums checked), then `terraform fmt -check` and `terraform validate`.

**`site`** runs the lab for real, on a throwaway machine:
1. Builds the download site's image in two versions (lesson 3).
2. Starts it and runs `smoke-test.sh`: 15 checks (lesson 5).
3. Makes a throwaway Kubernetes cluster with kind, deploys 0.2.3, runs the smoke test, rolls out 0.2.4, runs it again (lesson 6).

The same scripts run on your PC, in Jenkins (lesson 4) and on GitHub: one set of checks, everywhere.

Before it was saved, the file went through two checkers that read workflows: **actionlint** (mistakes) and **zizmor** (security). Both found nothing.

Read it now: `cat .github/workflows/devops-lab.yml`. Find the `paths:` lines: they are why editing GitSwitch's app code never starts this workflow.

---

## Part 4: see it run on GitHub (when you decide)

The workflow runs when a pull request, or a push to `main`, changes something in `devops/`. You can also start it by hand: **Actions** → **DevOps lab** → **Run workflow**. Opening such a pull request is your decision; you can do it yourself, or ask Claude to. Two things happen:

1. **DevOps lab** runs: about 5 minutes.
2. **Build installers** (build.yml) runs too, because it checks every pull request: about 45 minutes, free on a public repository.

Then open the repository on GitHub → **Actions** → **DevOps lab** → the run → a job → each step's output.

---

## Check

Tell Claude **"lesson 2 done"** with your answers:

1. In build.yml, which line makes the release jobs wait for the installers?
2. Why does `build` appear three times in a release run?
3. Where is GitSwitch's signing key, if it's not in the file?

## Words

- **commit, branch, tag, push, pull, pull request**: see Part 1
- **workflow**: one YAML file in `.github/workflows/`
- **job**: a group of steps on one fresh machine (runner)
- **step**: one command (`run:`) or one ready-made action (`uses:`)
- **matrix**: the same job, once per value
- **secret**: a value GitHub stores encrypted and hands to a job
- **lint**: checking files for mistakes without running them
