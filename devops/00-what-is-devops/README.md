# Lesson 0: what DevOps is

## The problem DevOps solves

Making software used to be two separate jobs:

- **Developers (Dev)** write the code. They want to ship new things quickly.
- **Operations (Ops)** run it on servers for the users. They want nothing to break.

Dev finished a version and "threw it over the wall" to Ops. Releases were rare, done by hand, and scary. When something broke, each side blamed the other.

**DevOps** joins the two jobs. The same team builds, ships *and* runs the software, and every step between "I changed the code" and "users have it, and we can see it working" is automatic. DevOps is a way of working, not one tool; the tools are what make the steps automatic.

## The DevOps loop

    PLAN → CODE → BUILD → TEST → RELEASE → DEPLOY → OPERATE → MONITOR
      ↑                                                          │
      └─────────── what you learn goes back into PLAN ───────────┘

Plan, Code, Build and Test are the Dev half; Release, Deploy, Operate and Monitor are the Ops half. The loop never ends: what you see while monitoring becomes the next plan.

### The same loop in a restaurant

| Step | In a restaurant | In software |
|---|---|---|
| Plan | decide what dish to make | decide what to change |
| Code | write the recipe | write the code |
| Build | cook the dish from the recipe | turn the code into an app |
| Test | taste it before serving | check that nothing broke |
| Release | put it on a plate, ready to go | pack the app into installers with a version number |
| Deploy | serve it at the table | put the installers where people get them |
| Operate | keep the kitchen running | keep the app running |
| Monitor | watch the guests: happy? anything wrong? | watch for crashes and errors, and how many people use it |

In software, machines do Build, Test and Release by themselves after every change. That automation is a big part of DevOps.

## You watched it happen: GitSwitch 0.2.4

| Step | What happened with 0.2.4 | Done by |
|---|---|---|
| **Plan** | You said the Ports page was hard to read. We studied Task Manager and wrote a plan. | people |
| **Code** | The change was saved as two commits (`8fb49cf`, `ed10217`) and pushed to GitHub. | Git, GitHub |
| **Build + Test** (CI) | Pull request #20 made GitHub Actions take fresh Windows, macOS and Ubuntu machines, build GitSwitch and run its automatic checks: 43 minutes, no person involved. We merged only after everything passed. | GitHub Actions |
| **Release** (CD) | Pushing the tag `v0.2.4` started 10 more jobs. They built the installers for all three systems, signed them, and made `latest.json`, the file the app reads to find updates. | GitHub Actions |
| **Deploy** | The files were checked (checksums, signatures), published as the Latest release, and installed on your PC. Every GitSwitch from 0.2.0 on now offers the update by itself. | GitHub Releases, the in-app updater |
| **Operate** | GitSwitch runs on people's computers. When GitHub had no macOS machine free ("capacity constraints"), the macOS build was re-run. Handling that is ops work. | people and tools |
| **Monitor** | GitSwitch has almost nothing here. GitHub counts downloads (0.2.4: 15 so far, most of them our own checks), but there are no error reports and no dashboards. | what lessons 7 and 8 add |

The pipeline is written down in one file, `.github/workflows/build.yml`. Its `on:` part (lines 6–15) says when it starts: on a push to any branch except Dependabot's (lesson 2), on a tag that starts with `v`, on a pull request, or by hand.

## Words you'll hear

- **CI (Continuous Integration):** every change is built and tested automatically, so a mistake shows up within the hour, not weeks later.
- **CD (Continuous Delivery):** every change that passed can be released in one step. For GitSwitch, that step is pushing a tag.
- **Pipeline:** the chain of automatic steps: build → test → package → publish.
- **Container:** an app packed with everything it needs, so it runs the same on any machine.
- **Orchestration:** a system that runs many containers, restarts the ones that crash, and spreads them over machines.
- **Infrastructure as Code:** servers and networks described in files and created by a tool instead of by clicking.
- **Monitoring:** numbers (metrics), records (logs) and alerts that tell you how running software is doing.

## Where each tool fits

| Tool | Step | In one line |
|---|---|---|
| Linux / Ubuntu | all of them | the operating system nearly everything below runs on |
| Git / GitHub | Code | keeps every version; where a team shares and reviews code |
| GitHub Actions / Jenkins | Build, Test, Release | run the pipeline on every change |
| Docker | Build, Deploy | packs an app into a container |
| Kubernetes | Deploy, Operate | runs many containers and replaces the ones that fail |
| Nginx / Apache | Operate | web servers: hand pages and files to browsers |
| AWS / Azure | Operate | computers you rent (the cloud) |
| Terraform / Ansible | Deploy, Operate | Terraform creates servers from files; Ansible sets them up |
| Prometheus + Grafana | Monitor | collect numbers, draw dashboards, send alerts |
| ELK | Monitor | gather every log line in one place and search it |

## The habits behind the tools

- **Small changes, often.** 0.2.4 was one feature, not ten.
- **Automate what you do twice.**
- **Fast feedback.** A robot checks every change within the hour.
- **Same steps, clean machines.** Every build starts on a fresh machine, so "works on my PC" can't hide a problem.
- **Fix the process, not the person.** When something fails, change the steps so it can't fail that way again.

## See it yourself (5 minutes)

1. Open the 0.2.4 release pipeline: https://github.com/Kshitijkb28/GitSwitch/actions/runs/46500787642. Each box is a job. Click **build (ubuntu-22.04)** to see the steps a GitHub Ubuntu machine ran. That machine is Linux, which is why lesson 1 is Linux.
2. Open pull request #20: https://github.com/Kshitijkb28/GitSwitch/pull/20 and its **Checks** tab: the tests that ran before the merge.

## Check yourself

1. When the Ports change was sent to GitHub (pull request #20), GitHub's computers spent 43 minutes making the app on Windows, macOS and Ubuntu and checking it. Which steps of the loop are those?
2. How do we tell GitHub "make the installers for a new version now"?
3. After people install GitSwitch, do we find out if it crashes on their PC? Which step is missing?

Answers:

1. **Build and Test.** Doing them automatically after every change is called CI.
2. **We stick a name tag such as `v0.2.4` on the code and push it to GitHub.** A *tag* is a label on one exact version of the code, like a bookmark. A new tag that starts with `v` makes GitHub build the installers.
3. **No.** We only see how many times it was downloaded, so the missing step is **Monitor**. Lessons 7 and 8 add it.
