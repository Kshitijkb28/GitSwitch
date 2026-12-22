# Lesson 4: Jenkins

**The picture.** GitHub Actions is a robot cook that works in GitHub's kitchen: you write the recipe, GitHub lends the robot and the stove. **Jenkins** is a robot cook you hire and house in your own kitchen. The recipe idea is the same (a **pipeline** of stages), but the machine is yours: you start it, update it and keep it safe. Many companies run Jenkins because their code may not leave their own servers.

This Jenkins runs in Docker on your PC. It sets itself up from files, with no setup wizard and nothing clicked:

| File | What it does |
|---|---|
| `Dockerfile` | the official Jenkins image, plus the `docker` command and the plugins |
| `plugins.txt` | which plugins to install (pipelines, Git, Docker, the stage view) |
| `casc.yaml` | the settings: admin user, security, two builds at a time ("Configuration as Code") |
| `seed-job.groovy` | at each start, makes the job `gitswitch` from the Jenkinsfile |
| `Jenkinsfile` | the pipeline itself |
| `compose.yaml` | how the container runs: port 8090, its data volume, your Docker |
| `start.sh` | makes the admin password the first time (in `.env`, never committed), then starts it all |

About an hour. Docker Desktop must be running. Jenkins uses about 1 GB of memory while it runs.

---

## Part 1: start it

    cd /mnt/d/GitSwitch/devops/04-jenkins
    bash start.sh

The first time, building the image takes a few minutes (Jenkins, the docker command, six plugins). It ends with:

    Jenkins is up: http://localhost:8090
      user:     admin
      password: (20 random letters and digits)

Open http://localhost:8090 and log in. You see one job, **gitswitch**, and at the top the message from `casc.yaml`. Logged out, Jenkins shows nothing: `casc.yaml` allows no anonymous reading.

---

## Part 2: run the pipeline

Click **gitswitch** → **Build Now**. The job's page shows the **Stage View**, one column per stage, turning green as each one passes:

| Stage | What it does | First run | Next runs |
|---|---|---|---|
| Get the code | clones GitSwitch from GitHub, newest commit only | 3 s | 3 s |
| Install (npm ci) | the frontend's packages, exactly as locked | 10 s | 8 s |
| TypeScript | type check, and no deprecated event types | 15 s | 15 s |
| Library tests | `npm run test:lib`: checks of `src/lib` that need no browser | – | – |
| Build the frontend | `npm run build` | 22 s | 18 s |
| Contract and release checks | four small scripts from build.yml | 3 s | 2 s |
| VS Code extension | compile, test, package the .vsix | 32 s | 28 s |
| Site: build the image | lesson 3's image, for this GitSwitch version | 4 s | 3 s |
| Site: start it and test it | lesson 5's smoke test, 15 checks | 4 s | 3 s |
| **Whole build** | | **185 s** | **88 s** |

The times were measured before the Library tests stage was added. The first run also downloads the Node 20 image (about a minute and a half). **Console Output** shows every command; near the end:

    ok    /download/windows -> GitSwitch_0.2.4_x64-setup.exe
    ...
    RESULT: all 15 checks passed
    Finished: SUCCESS

The build keeps the extension as a file: **Build Artifacts** → `gitswitch-0.2.4.vsix`.

---

## Part 3: the same checks, two robots

The Frontend and VS Code stages run the same commands as GitHub Actions' `verify-frontend` and `verify-extension` jobs, in the same Node version (20). Times for the same commit (`ae72fbd`):

| Check | GitHub Actions | Jenkins on this PC |
|---|---|---|
| npm ci | 2 s | 8 s |
| TypeScript | 6 s | 15 s |
| Build the frontend | 9 s | 18 s |
| VS Code extension (the whole job) | 29 s | 28 s |

GitHub's runner is faster at the frontend: a warm package cache and CPUs it doesn't share with Chrome. In exchange, Jenkins runs on your hardware, sees your files (the site is built from your disk), and costs nothing per minute. Not in this Jenkinsfile: build.yml's Rust tests and the headless browser suites, which need the Rust toolchain and several GB of memory.

---

## Part 4: read the Jenkinsfile

    cat Jenkinsfile

- `pipeline { agent any ... }`: run on any machine Jenkins has (here, Jenkins itself).
- `parameters { string(name: 'REF' ...) }`: after the first build, **Build Now** becomes **Build with Parameters**: you choose which GitSwitch branch to check. Jenkins only learns about parameters by running the file once.
- `agent { docker { image 'node:20.20.2-bookworm' } }`: for that stage, Jenkins starts a Node 20 container, runs the steps inside, and removes it.
- `post { always { ... } }`: clean up whatever happened (the test container, the image, the 400 MB workspace).

---

## Part 5: make it fail, then change it

**Fail on purpose.** **Build with Parameters** → REF = `no-such-branch` → Build. The first stage turns red; its log ends with Jenkins saying it couldn't find that branch ("Couldn't find any revision to build"), and every stage after it is skipped. Reading a red build's log is most of a DevOps engineer's day.

**Change the pipeline.** Open `D:\GitSwitch\devops\04-jenkins\Jenkinsfile` in VS Code and add a stage before `stage('Get the code')`:

    stage('Hello') {
        steps {
            sh 'echo "Hello from $(hostname), build $BUILD_NUMBER"'
        }
    }

Save, then restart Jenkins so `seed-job.groovy` reads the file again:

    docker compose restart

Build again: the new stage appears first. The pipeline is code: to change Jenkins, you change a file.

---

## Part 6: stop it

    docker compose stop          # stop, keep jobs and builds (start again: bash start.sh)
    docker compose down -v       # remove everything, builds included

---

## Check

Tell Claude **"lesson 4 done"**. Claude asks Jenkins (with you logged in, or after you paste the job page's build list) which builds ran and how each ended: one green build of `main`, one red from Part 5.

## Words

- **pipeline**: the stages a change goes through, written in a Jenkinsfile
- **stage, step**: a named part of a pipeline, and one command in it
- **agent**: the machine (or container) a stage runs on
- **plugin**: an add-on that gives Jenkins a new ability
- **Configuration as Code (JCasC)**: Jenkins' settings in a YAML file
- **artifact**: a file a build keeps (here, the .vsix)
- **parameter**: a value you choose when you start a build
