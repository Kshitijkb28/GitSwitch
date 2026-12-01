# Lesson 6: Kubernetes

**The picture.** A restaurant manager. You don't tell the manager "start cook number 3"; you say "**always keep 3 cooks working**". If a cook goes home sick, the manager calls in another without asking you. When the menu changes, the manager swaps the cooks one at a time, so the kitchen never closes. Kubernetes is that manager for containers: you write down how things *should* be, and it keeps making them so.

- A **cluster** is the machines Kubernetes manages (here: one, made of Docker by **kind**).
- A **pod** is one running copy of the site (a container, with Kubernetes' wrapping).
- A **Deployment** says "keep 3 pods of this image running".
- A **Service** gives the pods one address and shares the visitors among them (lesson 5's reverse proxy, built in).
- **kubectl** is the command you talk to Kubernetes with.

About an hour. The cluster uses about 700 MB of memory; delete it at the end.

---

## Part 0: the tools (once)

    bash /mnt/d/GitSwitch/devops/tools/install-tools.sh

It installs kind, kubectl, Terraform and Ansible into `~/.local/bin`, checking each download's checksum. Close the Ubuntu window and open a new one, then: `kind version`.

---

## Part 1: make a cluster

    cd /mnt/d/GitSwitch/devops/06-kubernetes
    cat kind.yaml
    kind create cluster --config kind.yaml

About a minute and a half. `kind.yaml` asks for one machine, and connects port 30080 inside it to http://localhost:8082 on your PC.

    kubectl get nodes

Kubernetes downloads images from the internet; ours only exist on your PC, so hand them over (build them first if lesson 3's Part 6 is gone):

    docker build -t gitswitch-site:0.2.4 ../site
    docker build --build-arg VERSION=0.2.3 -t gitswitch-site:0.2.3 ../site
    kind load docker-image gitswitch-site:0.2.3 gitswitch-site:0.2.4 --name gitswitch-lab

---

## Part 2: say how it should be

    cat site.yaml
    kubectl apply -f site.yaml

`site.yaml` describes three things: a Namespace (a folder called `gitswitch`), a Deployment (3 pods of `gitswitch-site:0.2.3`) and a Service (port 30080). `apply` means "make the cluster match this file".

    kubectl -n gitswitch get pods

    NAME                    READY   STATUS    RESTARTS   AGE
    site-7689d9dd6c-2kt8l   1/1     Running   0          7s
    site-7689d9dd6c-bcq9n   1/1     Running   0          7s
    site-7689d9dd6c-l85k5   1/1     Running   0          7s

Open http://localhost:8082 and press F5 a few times: the bottom line names the pod that answered, and it changes. From Ubuntu:

    for i in $(seq 9); do curl -s http://127.0.0.1:8082/whoami; done | sort | uniq -c

          4 site-7689d9dd6c-2kt8l
          3 site-7689d9dd6c-bcq9n
          2 site-7689d9dd6c-l85k5

`READY 1/1` comes from the **readiness probe** in `site.yaml`: Kubernetes asks each pod's `/health` every 5 seconds, and only ready pods get visitors.

---

## Part 3: break things, watch it repair them

Open a second Ubuntu window and leave this running in it:

    kubectl -n gitswitch get pods -w        # -w: keep watching; Ctrl+C stops

In the first window, delete a pod:

    kubectl -n gitswitch delete pod <one of the names>

The second window shows the old pod `Terminating` and a new one `ContainerCreating`, then `Running`, within seconds. You asked for 3, so there are 3 again. Now ask for more:

    kubectl -n gitswitch scale deployment/site --replicas=5
    kubectl -n gitswitch scale deployment/site --replicas=3

---

## Part 4: a new version, with no downtime

A third window plays a visitor who never stops:

    while true; do curl -s -o /dev/null -w "%{http_code} " --max-time 2 http://127.0.0.1:8082/; sleep 0.2; done

Open `D:\GitSwitch\devops\06-kubernetes\site.yaml` in VS Code and change both `0.2.3`s to `0.2.4` (the image, and the `change-cause` note at the top). Save, then:

    kubectl apply -f site.yaml
    kubectl -n gitswitch rollout status deployment/site

The pods are replaced one at a time (`maxUnavailable: 0`: an old one only stops once a new one is ready). The visitor window keeps printing `200`. Ctrl+C it.

When this lesson was written, a first try lost **12 of 150 requests** during the update (`000`, connection refused): Kubernetes stopped old pods a moment before it stopped sending them visitors. The fix is the `preStop` block in `site.yaml`: a pod keeps answering for 5 seconds before it stops. After it: **200 of 200** in both directions.

**"Rolled out" is not quite finished.** `rollout status` says *successfully rolled out* as soon as the new pods are ready. The old ones keep answering for up to 5 more seconds while they leave (that `preStop` again), so for a moment a visitor can still get 0.2.3. GitHub Actions caught this: the lab's workflow tested the site a split second after "rolled out", and 2 of the 15 checks were answered by an old pod. On this PC, testing at once failed 3, 2 and 1 checks in three tries. Waiting until `kubectl -n gitswitch get pods` shows no `Terminating` pod (about 6 seconds) passed every time, and the workflow now waits too.

The page now says 0.2.4. The history:

    kubectl -n gitswitch rollout history deployment/site

    REVISION  CHANGE-CAUSE
    1         site 0.2.3
    2         site 0.2.4

**Undo**, for an emergency:

    kubectl -n gitswitch rollout undo deployment/site

Back to 0.2.3 in seconds. kubectl warns that the cluster no longer matches the last file you applied: the file is the truth, so set `site.yaml` back to `0.2.3` and apply it again.

---

## Part 5: look closer

    kubectl -n gitswitch get all                 # everything in the namespace
    kubectl -n gitswitch describe pod <a name>   # its whole story, events at the bottom
    kubectl -n gitswitch logs <a name>           # its JSON log lines

---

## Part 6: give the memory back

    kind delete cluster --name gitswitch-lab

---

## Check

Tell Claude **"lesson 6 done"** with the output of `kubectl -n gitswitch rollout history deployment/site` (before you delete the cluster).

## Words

- **cluster, node, pod, Deployment, Service, Namespace**: see the top
- **desired state**: what the file says; Kubernetes keeps the cluster matching it
- **replica**: one copy of a pod
- **probe**: a question Kubernetes asks a pod (ready? alive?)
- **rolling update**: replacing pods one at a time
- **rollback**: going back to the previous version
- **kind**: Kubernetes in Docker, for learning and for CI
