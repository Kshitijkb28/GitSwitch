// Headless checks for the Changes page against a mocked backend.
// Serves the built app and replaces Tauri's invoke bridge before any app code
// runs, so every repo state can be shown without touching a real repository.
import fs from "node:fs";
import { launch, serve, tally, DIST_OK } from "./browser.mjs";
import {
  REPOS,
  SCENARIOS,
  DIFF_TEXT,
  DIFF_BINARY,
  SUBMODULES,
  SUB_INNER,
  LFS_POINTERS,
  LFS_LISTING,
  LFS_PRESENT,
  LFS_NOT_INSTALLED,
  SYNC_PLAN,
  SYNC_PLAN_NOSTASH,
  SYNC_PLAN_DROPPED,
  SYNC_PLAN_LEVEL,
  SYNC_PLAN_MANY,
  MERGE_OP,
  SYNC_PLAN_BLOCKED,
  SYNC_PLAN_NOTHING,
  SYNC_OUTCOME,
  SYNC_OUTCOME_UNRECORDED,
  BRANCHES,
  STASHES,
  STASH_DETAIL,
  SUB_STATUSES,
  SUB_QUIET,
  SUB_SYNC_PAUSED,
  STASHES_CAPPED,
  SUBMODULE_A,
  TREE_RESET_OUTCOME,
  STASH_DROP_OUTCOME,
  BRANCH_DELETE_OUTCOME, sub, PULL_MOVED_OUTCOME, CONFLICT_VIEW, WORKSPACE_ONE, WORKSPACE_TWO, WORKSPACE_TWO_DIRTY, WORKSPACE_TWO_OFFSET } from "./fixtures.mjs";

if (!DIST_OK) {
  console.error("dist/ is missing — run `npm run build` first");
  process.exit(1);
}

const t = tally();
const { ok, section } = t;

/** Install the mock bridge and open the Changes page in a given repo state. */
async function openPage(browser, server, scenario, opts = {}) {
  const cfg = {
    width: opts.width ?? 1280,
    pullMode: opts.pullMode ?? null,
    hang: opts.hang ?? false,
    submodules: opts.submodules ?? [],
    subInner: opts.subInner ?? null,
    lfs: opts.lfs ?? null,
    repos: opts.repos ?? null,
    pushState: opts.pushState ?? null,
    /** How far the block reaches into the submodules; null → none to speak of. */
    pushCoverage: opts.pushCoverage ?? null,
    /** Folders deleted since they were listed or remembered: path_exists says no, and a shell cannot start there. */
    gonePaths: opts.gonePaths ?? [],
    /** Folders that are there, but where a shell fails to start. */
    terminalFails: opts.terminalFails ?? [],
    /** What Repair (locked) answers; null → "Everything is in place." */
    repairLockResult: opts.repairLockResult ?? null,
    pushResult: opts.pushResult ?? null,
    subPushResult: opts.subPushResult ?? null,
    // Publish's address checks to answer, in order (then: saved).
    addressChecks: opts.addressChecks ?? [],
    // Publish's create form: its context, the owners, the answer, and a delay to catch a double submit.
    publishContext: opts.publishContext ?? null,
    owners: opts.owners ?? null,
    /** github_owners by account ({"gh:work-me": RepoOwners}): an account named here answers this instead of `owners`. */
    ownersBy: opts.ownersBy ?? null,
    createResult: opts.createResult ?? null,
    /** changes_create_github_repo refuses with this text (the backend's words), and creates nothing. */
    createError: opts.createError ?? null,
    createDelay: opts.createDelay ?? 0,
    // How late the dialog's reads answer (ms), and a login its key turns out to sign in as.
    accountsDelay: opts.accountsDelay ?? 0,
    contextDelay: opts.contextDelay ?? 0,
    ownersDelay: opts.ownersDelay ?? 0,
    pushLoginPending: opts.pushLoginPending ?? false,
    pushLoginLater: opts.pushLoginLater ?? null,
    pushLoginDelay: opts.pushLoginDelay ?? 0,
    consoleEntries: opts.consoleEntries ?? [],
    lfsListing: opts.lfsListing ?? LFS_LISTING,
    lfsProgress: opts.lfsProgress ?? null,
    lockOutcome: opts.lockOutcome ?? "applied",
    syncPlan: opts.syncPlan ?? SYNC_PLAN,
    syncPlanNoStash: opts.syncPlanNoStash ?? SYNC_PLAN_NOSTASH,
    // The plan after a remedy ran (pointers recorded): the real backend plans
    // on the new HEAD and the blocker is gone.
    syncPlanAfterRemedy: opts.syncPlanAfterRemedy ?? null,
    /** The plan from the second assessment on (upstream moved in between, say). */
    syncPlanSecond: opts.syncPlanSecond ?? null,
    syncOutcome: opts.syncOutcome ?? SYNC_OUTCOME,
    /** A pull's full result (with its `pull` outcome), when the test needs one. */
    pullResult: opts.pullResult ?? null,
    /** What Update now returns instead of the outcome (a refusal, say). */
    syncRunResult: opts.syncRunResult ?? null,
    conflictView: opts.conflictView ?? CONFLICT_VIEW,
    /** What changes_stage answers unless markers are allowed. */
    stageRefusal: opts.stageRefusal ?? null,
    /** The same for changes_continue and changes_sync_continue. */
    continueRefusal: opts.continueRefusal ?? null,
    syncContinueRefusal: opts.syncContinueRefusal ?? null,
    /** Update now does not answer until the test calls window.__RELEASE_RUN__(result). */
    syncRunHold: opts.syncRunHold ?? false,
    submoduleStatuses: opts.submoduleStatuses ?? [],
    branches: opts.branches ?? BRANCHES,
    stashes: opts.stashes ?? [],
    /** What states_list answers: four slots and "Before going back". */
    states: opts.states ?? { states: [], before: null, max: 4, next_free: "1", limit: 99 },
    /** states_set_max fails with this text (a number below a saved state). */
    statesMaxError: opts.statesMaxError ?? null,
    stashDetail: opts.stashDetail ?? STASH_DETAIL,
    /** {[cmd]: {code, message, guidance}} — that command answers with a refusal. */
    refuse: opts.refuse ?? {},
    autostash: opts.autostash ?? false,
    treeReset: opts.treeReset ?? TREE_RESET_OUTCOME,
    /** The tree outcome changes_create_branch answers with (null: none). */
    createBranchTree: opts.createBranchTree ?? null,
    stashDrop: STASH_DROP_OUTCOME,
    branchDelete: BRANCH_DELETE_OUTCOME,
    latency: Number(opts.latency ?? process.env.UI_LATENCY ?? 0) || 0,
    /** Who a push would authenticate as; null → the default fixture. */
    pushIdentity: opts.pushIdentity ?? null,
    /** The clone page: what git is doing, and how big GitHub says the repo is. */
    cloneProgress: opts.cloneProgress ?? null,
    cloneSize: opts.cloneSize ?? null,
    /** How long the shell takes to start: the pty answers after this many ms. */
    terminalOpenDelayMs: opts.terminalOpenDelayMs ?? 0,
    /** The shell's first output is Windows' cursor question (ESC[6n), sent before the session id arrives. */
    terminalAsksCursor: opts.terminalAsksCursor ?? false,
    /** More remembered settings (gitswitch:* keys, without the prefix). */
    storage: opts.storage ?? null,
    /** What workspace_info answers: by default a repository cloned once. */
    workspace: opts.workspace ?? WORKSPACE_ONE,
    /** What ports_list answers on the Repository page; null → the listing is unread. */
    ports: opts.ports ?? null,
    /** workspace_set_offset refuses with this message (a clash with another copy). */
    offsetRefusal: opts.offsetRefusal ?? null,
    /**
     * Find repositories: {result, profiles, keyLogins, matrix, hints, pick, hold}.
     * `hold`: find_unlisted_repos answers only when the test calls window.__RELEASE_FIND__().
     */
    find: opts.find ?? null,
    /**
     * GitHub (the Repository page's GitHub tab and the Pull requests page):
     * {context, accounts, pulls, search, detail, files, commits, people, reviewRefuse, mergeRefuse}.
     * Merging, inviting and removing change it, as GitHub would.
     */
    gh: opts.gh ?? null,
    /**
     * Who can see a repository, and deleting it (the GitHub tab's Settings):
     * {facts: {"owner/name": RepoFacts (+ admins: account keys that are admins)},
     *  needsPermission: GitHub wants an approval before the first delete,
     *  grantWaits: what each approval wait answers, in order — "hold" (window.__GRANT__.approve() / .decline(text)), {resolve}, {reject},
     *  cancelEnds: "hold" — a stopped wait ends only when the test calls window.__STOPPED__.shift()() (else 300 ms later),
     *  grantPrompt, grantStartRefuse, setRefuse, deleteRefuse, and delays: factsDelay, setDelay, deleteDelay}.
     */
    admin: opts.admin ?? null,
    /** What changes_file_diff answers for a text file; null → DIFF_TEXT. */
    diffText: opts.diffText ?? null,
    /** The Repositories page's listing, every account the same (list_remote_repos_page): RemoteRepo rows. Null: none. */
    remoteRepos: opts.remoteRepos ?? null,
  };
  // Named, so another engine can be handed the very same bridge (webkit.sh).
  const bridge = (
    (repos, status, diffText, diffBinary, cfg) => {
      window.__CALLS__ = [];
      window.__SCENARIO__ = status;
      localStorage.clear();
      localStorage.setItem("gitswitch:changes.repo", JSON.stringify("/repos/gitswitch"));
      for (const [k, v] of Object.entries(cfg.storage ?? {})) localStorage.setItem(`gitswitch:${k}`, JSON.stringify(v));
      if (cfg.pullMode) {
        localStorage.setItem("gitswitch:changes.pullMode", JSON.stringify(cfg.pullMode));
      }
      if (cfg.autostash) {
        localStorage.setItem("gitswitch:changes.pullAutostash", JSON.stringify(true));
      }
      // An operation inside a submodule answers with that submodule's status.
      const statusFor = (p) =>
        (p && p !== "/repos/gitswitch" && (cfg.submoduleStatuses.find((s) => s.status.path === p) || {}).status) ||
        window.__SCENARIO__;
      const done = (headline, p) =>
        Promise.resolve({ ok: true, headline, detail: "", status: statusFor(p) });
      window.__TAURI_INTERNALS__ = {
        // A Channel (the terminal's output stream) is built on this. Without
        // it, constructing one throws and the drawer never starts a shell.
        transformCallback: (callback) => {
          const id = (window.__NEXT_CB__ = (window.__NEXT_CB__ || 0) + 1);
          (window.__CHANNELS__ = window.__CHANNELS__ || {})[id] = callback;
          return id;
        },
        // UI_LATENCY=<ms> delays every answer: a mock that answers in the same
        // tick hides exactly the races a real backend produces (a result for a
        // repository the page has since left, a request cancelled by the state
        // it set). The default is instant, as before.
        invoke: (cmd, args) => {
          const answer = window.__TAURI_INTERNALS__.answer(cmd, args);
          if (!cfg.latency) return answer;
          return new Promise((res, rej) => setTimeout(() => Promise.resolve(answer).then(res, rej), cfg.latency));
        },
        answer: (cmd, args) => {
          window.__CALLS__.push({ cmd, args });
          // Forcing a delete is the answer to its own refusal, so it goes through.
          const refusal = cfg.refuse[cmd];
          if (refusal && !(cmd === "changes_delete_branch" && args && args.force)) {
            return Promise.resolve({
              ok: false,
              headline: refusal.message,
              detail: "",
              refusal: { code: refusal.code, message: refusal.message },
              advice: { headline: refusal.message, guidance: refusal.guidance ?? "", action: null, git_said: "" },
              status: statusFor(args && args.repoPath),
            });
          }
          switch (cmd) {
            case "history_list_repos":
              // A test clones one "behind the app's back" by setting window.__REPOS__.
              return Promise.resolve(window.__REPOS__ ?? cfg.repos ?? repos);
            case "repo_init": {
              // The folder is a repository now: the next list says so.
              const list = window.__REPOS__ ?? cfg.repos ?? repos;
              window.__REPOS__ = list.map((r) => (r.path === args.path ? { ...r, kind: "repo", inside: null } : r));
              return Promise.resolve({ path: args.path, branch: "main" });
            }
            case "changes_repo_status": {
              const sub = args.repoPath && cfg.submoduleStatuses.find((s) => s.status.path === args.repoPath);
              if (sub) return Promise.resolve(sub.status);
              // A submodule path asks for that submodule's own status.
              return Promise.resolve(
                args.repoPath && args.repoPath.includes("/staging") && cfg.subInner
                  ? cfg.subInner
                  : window.__SCENARIO__
              );
            }
            case "changes_submodule_statuses":
              return Promise.resolve(cfg.submoduleStatuses);
            case "changes_push_identity":
              return Promise.resolve(cfg.pushIdentity ?? { remote: "origin", url: "git@github.com:octo-work/gitswitch.git", via: "ssh-key", login: "octo-work", key_path: "/Users/me/.ssh/id_work", host: "github.com", account: null, expected_login: null, detail: "github.com accepted the key id_work." });
            case "history_authors":
              return Promise.resolve([{ name: "Me", email: "me@example.test", commits: 2 }]);
            case "clone_progress":
              // A test ends a download part-way by setting window.__NO_PROGRESS__.
              return Promise.resolve(window.__NO_PROGRESS__ ? null : cfg.cloneProgress ?? null);
            case "clone_size_estimate":
              return Promise.resolve(cfg.cloneSize ?? { repo: "owner/repo", kb: 1258291 });
            case "history_head":
              return Promise.resolve({ branch: window.__SCENARIO__.branch, detached: window.__SCENARIO__.detached, unborn: window.__SCENARIO__.unborn });
            case "history_branches":
              return Promise.resolve(cfg.branches);
            case "changes_stash_list":
              return Promise.resolve(cfg.stashes);
            case "states_list":
              return Promise.resolve(cfg.states);
            case "states_save":
              return done(`Saved state ${args.slot}.`, args.repoPath);
            case "states_restore":
              return done(`Back to state ${args.slot}.`, args.repoPath);
            case "states_delete":
              return done(`Deleted state ${args.slot}.`, args.repoPath);
            case "states_set_max": {
              if (cfg.statesMaxError) return Promise.reject(cfg.statesMaxError);
              const used = new Set(cfg.states.states.map((x) => Number(x.slot)));
              let free = null;
              for (let n = 1; n <= args.max; n++) {
                if (!used.has(n)) {
                  free = String(n);
                  break;
                }
              }
              cfg.states = { ...cfg.states, max: args.max, next_free: free };
              return Promise.resolve(cfg.states);
            }
            case "changes_stash_show":
              return Promise.resolve(cfg.stashDetail);
            case "changes_reset":
              return done("Reset main to origin/main.", args.repoPath).then((r) => ({ ...r, tree: cfg.treeReset }));
            case "changes_create_branch":
              return done("create_branch ok", args.repoPath).then((r) => (cfg.createBranchTree ? { ...r, tree: cfg.createBranchTree } : r));
            case "changes_stash_drop":
              return done("Dropped stash@{0}.", args.repoPath).then((r) => ({ ...r, stash: cfg.stashDrop }));
            case "changes_delete_branch":
              return done(`Deleted ${args.name}.`, args.repoPath).then((r) => ({ ...r, tree: cfg.branchDelete }));
            case "changes_commit":
              return done("commit ok", args.repoPath).then((r) =>
                args.repoPath === "/repos/gitswitch"
                  ? r
                  : {
                      ...r,
                      commit: {
                        hash: "9f1e2d3aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                        short: "9f1e2d3",
                        subject: args.message,
                        author_name: "Me",
                        author_email: "me@personal.test",
                        signature: "",
                        signed: false,
                        amended: !!args.amend,
                        files_changed: 1,
                        insertions: 5,
                        deletions: 1,
                      },
                    }
              );
            case "changes_submodules":
              return Promise.resolve(cfg.submodules);
            case "workspace_info":
              return Promise.resolve(cfg.workspace);
            case "workspace_set_offset":
              if (cfg.offsetRefusal) return Promise.reject(`Configuration error: ${cfg.offsetRefusal}`);
              return Promise.resolve({ ...cfg.workspace, offset: args.offset });
            case "ports_list":
              return Promise.resolve(cfg.ports);
            case "changes_lfs_status":
              return Promise.resolve(cfg.lfs);
            case "changes_lfs_files":
              return Promise.resolve(cfg.lfsListing);
            case "changes_lfs_progress":
              return Promise.resolve(cfg.lfsProgress);
            case "console_entries":
              // Answer once, the way the real log does: a poll asks for what is
              // newer than the highest id it has seen.
              return Promise.resolve((args?.sinceId ?? 0) > 0 ? [] : cfg.consoleEntries);
            case "console_clear":
              return Promise.resolve(null);
            case "path_exists":
              return Promise.resolve(!cfg.gonePaths.includes(args?.path));
            case "terminal_open":
              if (cfg.gonePaths.includes(args?.repoPath)) return Promise.reject(`Command execution error: Not found: ${args.repoPath} no longer exists on disk`);
              if (cfg.terminalFails.includes(args?.repoPath)) return Promise.reject("Command execution error: Could not open a terminal: no pty");
              // Windows' console asks where the cursor is before it prints a
              // thing, and says nothing more until it is answered; the question
              // can come through the output channel before the session id does.
              if (cfg.terminalAsksCursor && args?.onOutput) window.__CHANNELS__?.[args.onOutput.id]?.({ index: 0, message: "\x1b[6n" });
              // The session id arrives when the shell has started — at once, or late.
              return cfg.terminalOpenDelayMs
                ? new Promise((res) => setTimeout(() => res("test-session"), cfg.terminalOpenDelayMs))
                : Promise.resolve("test-session");
            case "terminal_write":
            case "terminal_resize":
            case "terminal_close":
              return Promise.resolve(null);
            case "install_commit_guard":
              return Promise.resolve("Guard installed");
            case "uninstall_commit_guard":
              return Promise.resolve("Guard removed.");
            case "changes_file_diff":
              return Promise.resolve(args.path === "logo.png" ? diffBinary : cfg.diffText ?? diffText);
            case "changes_pull":
              if (cfg.hang) return new Promise(() => {}); // never settles
              if (cfg.pullResult) return Promise.resolve({ ...cfg.pullResult, status: window.__SCENARIO__ });
              return done("Done.");
            case "changes_push":
              if (cfg.hang) return new Promise(() => {}); // never settles
              // The refusal is the repository's own; a submodule pushed first succeeds.
              // Once a repository was created for it on GitHub, the publish goes through.
              if (cfg.pushResult && !window.__CREATED__ && args.repoPath === window.__SCENARIO__.path) return Promise.resolve({ ...cfg.pushResult, status: window.__SCENARIO__ });
              // A submodule's own push answering with its own refusal.
              if (cfg.subPushResult && args.repoPath !== window.__SCENARIO__.path) return Promise.resolve({ ...cfg.subPushResult, status: statusFor(args.repoPath) });
              return done("Done.");
            case "changes_submodule_update":
            case "changes_submodule_align":
            case "changes_lfs_pull":
            case "changes_lfs_pull_paths":
              if (cfg.hang) return new Promise(() => {}); // never settles
              return done("Done.");
            case "changes_sync_plan": {
              window.__PLANNED__ = (window.__PLANNED__ ?? 0) + 1;
              const later = cfg.syncPlanSecond && window.__PLANNED__ > 1 ? cfg.syncPlanSecond : cfg.syncPlan;
              const base = args.stash === false ? cfg.syncPlanNoStash : (window.__RECORDED__ && cfg.syncPlanAfterRemedy) || later;
              // Tagged with the HEAD it was made for, as the backend does.
              return Promise.resolve({ ...base, head_oid: window.__SCENARIO__.head_oid });
            }
            case "changes_sync_run":
              if (cfg.hang) return new Promise(() => {}); // never settles
              if (cfg.syncRunHold) {
                return new Promise((res) => {
                  window.__RELEASE_RUN__ = (r) => res({ ...r, status: window.__SCENARIO__ });
                });
              }
              if (cfg.syncRunResult) return Promise.resolve({ ...cfg.syncRunResult, status: window.__SCENARIO__ });
              return Promise.resolve({
                ok: true,
                headline: "Updated: 2 commits of yours on top of 3 new commits from origin/main.",
                detail: "Your uncommitted changes were stashed and re-applied.",
                status: window.__SCENARIO__,
                sync: cfg.syncOutcome,
              });
            case "changes_sync_continue":
              if (cfg.syncContinueRefusal && !args.allowMarkers)
                return Promise.resolve({ ok: false, headline: cfg.syncContinueRefusal.message, detail: "", refusal: cfg.syncContinueRefusal, status: statusFor(args.repoPath) });
              return done("Updated: 3 commits of yours on top of 3 new commits from origin/main.");
            case "changes_sync_abort":
              return done("Update aborted.");
            case "changes_open_path":
              return Promise.resolve(null);
            case "changes_conflict_view":
              return Promise.resolve(cfg.conflictView);
            case "changes_record_pointers": {
              // Recording is a commit: HEAD moves, as it does for real. The
              // detail is the commit message, naming the paths it recorded.
              window.__SCENARIO__ = { ...window.__SCENARIO__, head_oid: "bbbb2222", ahead: (window.__SCENARIO__.ahead || 0) + 1 };
              window.__RECORDED__ = true;
              const recorded = args.paths ?? ["B"];
              return done(`Recorded ${recorded.length} submodule pointer(s).`).then((r) => ({ ...r, detail: `Record submodule pointers: ${recorded.join(", ")}` }));
            }
            case "changes_stage":
              if (cfg.stageRefusal && !args.allowMarkers)
                return Promise.resolve({ ok: false, headline: cfg.stageRefusal.message, detail: "", refusal: cfg.stageRefusal, status: statusFor(args.repoPath) });
            // falls through
            case "changes_continue":
              if (cfg.continueRefusal && !args.allowMarkers)
                return Promise.resolve({ ok: false, headline: cfg.continueRefusal.message, detail: "", refusal: cfg.continueRefusal, status: statusFor(args.repoPath) });
              return done("continue ok", args.repoPath);
            case "changes_unstage":
            case "changes_discard":
            case "changes_abort":
            case "changes_switch_branch":
            case "changes_rename_branch":
            case "changes_undo_commit":
            case "changes_resolve_side":
            case "changes_discard_all":
            case "changes_stash_push":
            case "changes_stash_apply":
            case "changes_stash_restore_file":
              return done(cmd.replace("changes_", "") + " ok", args.repoPath);
            case "changes_set_push_mode": {
              const cur = window.__SCENARIO__.push;
              if (cfg.lockOutcome !== "applied") {
                const messages = {
                  cancelled: "You cancelled the administrator prompt. Nothing changed.",
                  denied: "The administrator password was not accepted. Nothing changed.",
                  failed: "The lock helper failed (exit 4): disk full",
                  "manual-required": "No administrator prompt is available here. Run this command in a terminal as an administrator, then choose \"I ran it\".",
                };
                return Promise.resolve({
                  outcome: cfg.lockOutcome,
                  message: messages[cfg.lockOutcome] ?? "…",
                  command: cfg.lockOutcome === "manual-required" ? "sudo '/Library/PrivilegedHelperTools/com.gitswitch.lock-helper' '/Users/me/Library/Application Support/com.gitswitch.app/lock-jobs/n1.json' --sha256 abcdef" : null,
                  job_nonce: "n1",
                  state: cfg.lockOutcome === "manual-required" ? null : cur,
                });
              }
              const locked = args.mode === "locked";
              const guard = args.mode === "guardrail";
              const state = {
                ...cur,
                repo_blocked: locked || guard,
                blocked: locked || guard || cur.profile_blocked,
                reason: locked
                  ? "Locked for this repository. Unlocking needs the administrator password."
                  : guard
                    ? "Blocked for this repository (guard-rail)."
                    : "Pushing is allowed from this folder.",
                lock: {
                  ...cur.lock,
                  locked,
                  registry: locked ? "ok" : cur.lock.registry,
                  system_include: locked ? "ok" : "",
                  stanza: locked ? "ok" : "",
                  system_rewrite_measured: locked,
                  helper: locked ? "ok" : cur.lock.helper,
                  helper_installed: locked || cur.lock.helper_installed,
                  remote_helper: locked ? "ok" : cur.lock.remote_helper,
                  mirrors: "ok",
                  drift: [],
                  needs_elevation: false,
                  locked_at: locked ? "2026-09-23T09:15:00Z" : null,
                },
              };
              window.__PUSH_NOW__ = state;
              return Promise.resolve({
                outcome: "applied",
                message: locked ? "Locked 1 repository. Lock helper installed." : guard ? "Pushes are blocked (guard-rail)." : locked === false && cur.lock.locked ? "Unlocked 1 repository." : "Pushes are allowed again.",
                command: null,
                job_nonce: null,
                state,
              });
            }
            case "changes_repair_push_lock":
              if (cfg.repairLockResult) return Promise.resolve({ command: null, job_nonce: null, state: window.__SCENARIO__.push, ...cfg.repairLockResult });
              return Promise.resolve({
                outcome: "applied",
                message: "Everything is in place.",
                command: null,
                job_nonce: null,
                state: { ...window.__SCENARIO__.push, lock: { ...window.__SCENARIO__.push.lock, helper: "ok", remote_helper: "ok", drift: [], needs_elevation: false } },
              });
            case "push_lock_finish_manual":
              return Promise.resolve({ outcome: "applied", message: "Unlocked 1 repository.", command: null, job_nonce: null, changed: [], errors: [], bootstrapped: false });
            case "changes_push_coverage":
              return Promise.resolve(cfg.pushCoverage ?? { mode: "allowed", submodules: [], uncovered: [], needs_repair: false, summary: "" });
            case "changes_push_state":
              // A mode changed in this page is what a later read sees, as in the app.
              if (window.__PUSH_NOW__) return Promise.resolve(window.__PUSH_NOW__);
              if (cfg.pushState) return Promise.resolve({ ...window.__SCENARIO__.push, ...cfg.pushState, lock: { ...window.__SCENARIO__.push.lock, ...(cfg.pushState.lock || {}) } });
              return Promise.resolve({ ...window.__SCENARIO__.push, lock: { ...window.__SCENARIO__.push.lock, locked: false }, blocked: false, repo_blocked: false, reason: "Pushing is allowed from this folder." });
            case "changes_repair_push_block":
              return Promise.resolve({ ...window.__SCENARIO__.push, needs_repair: false });
            case "history_fetch":
              return Promise.resolve({ ok: true, message: "fetched" });
            case "doctor_check_environment":
            case "doctor_check_profiles":
            case "doctor_check_repos":
            case "doctor_check_keys":
            case "doctor_check_push_locks":
              return Promise.resolve([]);
            case "doctor_check_repo_access":
              return Promise.resolve([{ id: "remote-not-reachable:/work/app", severity: "warning", title: "@octo cannot see acme/app", detail: "GitHub answered for @octo: not found, with the repo scope.", fix: null, fix_label: null }]);
            // Find repositories
            case "find_unlisted_repos": {
              const empty = { home: "/Users/me", roots: ["/Users/me"], repos: [], already_listed: 0, truncated: [], unreadable: [], rejected: [], linked: [], cancelled: false };
              const result = window.__FOUND__ ?? (cfg.find && cfg.find.result) ?? empty;
              if (cfg.find && cfg.find.hold) return new Promise((res) => { window.__RELEASE_FIND__ = () => res(result); });
              return Promise.resolve(result);
            }
            case "find_repos_progress":
              return Promise.resolve({ phase: "looking", folders: 1536, found: 0, checked: 0, total: 0, place: "/Users/me/code" });
            case "find_repos_cancel":
              return Promise.resolve(null);
            case "get_profiles":
              return Promise.resolve(cfg.find ? cfg.find.profiles ?? [] : null);
            case "resolve_key_account":
              return Promise.resolve(((cfg.find && cfg.find.keyLogins) || {})[args.keyPath] ?? null);
            case "repo_access_matrix":
              return Promise.resolve((cfg.find && cfg.find.matrix) || { accounts: [], problems: [], access: {}, cancelled: false });
            case "local_clone_index":
              return Promise.resolve({ clones: {}, owner_profiles: (cfg.find && cfg.find.hints) || {}, org_ssh_users: {} });
            case "profile_folders_add":
              return Promise.resolve({ added: args.changes.map((c) => ({ ...c, guard_was: null })), failed: [] });
            case "profile_folders_remove":
              return Promise.resolve(args.changes.map((c) => ({ profile_id: c.profile_id, path: c.path })));
            case "plugin:dialog|open":
              return Promise.resolve((cfg.find && cfg.find.pick) || null);
            // GitHub: pull requests, reviews, merging, collaborators
            case "github_repo_context": {
              if (!cfg.gh) return Promise.reject("Command execution error: no GitHub here");
              // Deleted from the GitHub tab: GitHub shows it to no account any more.
              const c = cfg.gh.context;
              const gone = !!(window.__ADMIN__ && c.owner && window.__ADMIN__.deleted.includes(`${c.owner}/${c.name}`.toLowerCase()));
              return Promise.resolve(gone ? { ...c, suggested: null, accounts: c.accounts.map((a) => ({ ...a, permission: "none", private: null })) } : c);
            }
            case "repo_accounts":
              return Promise.resolve(cfg.gh ? cfg.gh.accounts ?? [] : []);
            case "github_pulls": {
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              const all = gh.pulls
                .filter((p) => p.repo === `${args.owner}/${args.name}`)
                .filter((p) => !(gh.merged && p.number === gh.detail.number && args.state === "open"))
                .map((p) => (gh.merged && p.number === gh.detail.number ? { ...p, state: "merged" } : p));
              const want = all.filter((p) => args.state === "all" || p.state === args.state);
              const per = 2;
              const page = args.page || 1;
              return Promise.resolve({ items: want.slice((page - 1) * per, page * per), next_page: page * per < want.length ? page + 1 : null, total: null });
            }
            case "github_pull_repos":
              return Promise.resolve(cfg.gh.pullRepos ?? { login: "me-home", repos: [], truncated: false, notes: [] });
            case "github_pulls_search": {
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              return Promise.resolve({ items: gh.search.filter((p) => args.state === "all" || p.state === args.state).filter((p) => !args.repo || p.repo === args.repo), next_page: null, total: gh.search.length });
            }
            case "github_pull": {
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              const d = { ...gh.detail, ...(gh.details?.[args.number] ?? {}), number: args.number, repo: `${args.owner}/${args.name}` };
              return Promise.resolve(gh.merged && args.number === gh.detail.number ? { ...d, state: "merged", merged_by: "work-me", merged_at: new Date().toISOString() } : d);
            }
            case "github_pull_files":
              return Promise.resolve(cfg.gh.files);
            case "github_pull_commits":
              return Promise.resolve(cfg.gh.commits);
            case "github_pull_review":
              if (cfg.gh.reviewRefuse && args.event === "APPROVE") return Promise.reject(`Command execution error: ${cfg.gh.reviewRefuse}`);
              return Promise.resolve({ login: "work-me", state: args.event === "APPROVE" ? "APPROVED" : args.event === "COMMENT" ? "COMMENTED" : "CHANGES_REQUESTED", submitted_at: null });
            case "github_pull_merge": {
              if (cfg.gh.mergeRefuse) return Promise.reject(`Command execution error: ${cfg.gh.mergeRefuse}`);
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              gh.merged = true;
              return Promise.resolve({ merged: true, sha: "m3rg3d", message: "merged", branch_deleted: args.deleteBranch ? true : null, branch_note: args.deleteBranch ? `Branch ${gh.detail.head_ref} deleted.` : null });
            }
            case "github_collaborators": {
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              return Promise.resolve(gh.people);
            }
            case "github_collaborator_add": {
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              gh.people.invitations = [...(gh.people.invitations ?? []), { id: 90, login: args.username, role: args.permission, created_at: new Date().toISOString(), inviter: "work-me" }];
              return Promise.resolve({ status: "invited", message: `Invited ${args.username} — they get access once they accept the invitation GitHub sends them.`, invitation_id: 90 });
            }
            case "github_collaborator_remove": {
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              gh.people.collaborators = gh.people.collaborators.filter((c) => c.login !== args.username);
              return Promise.resolve(null);
            }
            case "github_invitation_cancel": {
              const gh = (window.__GH__ ??= JSON.parse(JSON.stringify(cfg.gh)));
              gh.people.invitations = gh.people.invitations.filter((i) => i.id !== args.id);
              return Promise.resolve(null);
            }
            // Who can see a repository, and deleting it: as GitHub would, by the backend's rules.
            case "github_repo_facts":
            case "github_set_visibility":
            case "github_delete_repo":
            case "github_delete_grant_start":
            case "github_delete_grant_wait":
            case "github_delete_grant_cancel": {
              const a = cfg.admin || {};
              const st = (window.__ADMIN__ ??= { facts: JSON.parse(JSON.stringify(a.facts || {})), granted: false, deleted: [], waits: [...(a.grantWaits || ["hold"])] });
              const later = (ms, v) => new Promise((res) => setTimeout(() => res(v), ms || 0));
              const fail = (text) => Promise.reject(`Command execution error: ${text}`);
              const login = String((args && args.account) || "").split(":")[1] || "";
              const key = args && args.owner ? `${args.owner}/${args.name}`.toLowerCase() : "";
              const facts = key && !st.deleted.includes(key) ? Object.entries(st.facts).find(([k]) => k.toLowerCase() === key)?.[1] : null;
              const shown = (f) => {
                const { admins, ...rest } = f;
                return { ...rest, admin: admins ? admins.includes(args.account) : f.admin, can_delete: st.granted ? true : f.can_delete };
              };
              const notOurs = () => fail(`GitHub has no repository ${args.owner}/${args.name} that @${login} can see.`);
              const another = () => fail(`${args.owner}/${args.name} on GitHub is no longer the repository this page showed (it was deleted and made again). Nothing was changed. Refresh and try again.`);
              if (cmd === "github_repo_facts") {
                if (!facts) return notOurs();
                // Branches are compared only with a folder named, and capped at 1,000 there.
                return later(a.factsDelay, { ...shown(facts), missing_here: args.repoPath ? facts.missing_here || [] : [], local_checked: !!args.repoPath, branches_capped: !!args.repoPath && !!facts.branches_capped });
              }
              if (cmd === "github_set_visibility") {
                if (!facts) return notOurs();
                if (args.expectId !== facts.id) return another();
                if (a.setRefuse) return later(a.setDelay, null).then(() => fail(a.setRefuse));
                facts.private = !!args.private;
                facts.visibility = args.private ? "private" : "public";
                return later(a.setDelay, { ...shown(facts), missing_here: [], local_checked: false });
              }
              if (cmd === "github_delete_repo") {
                if (String(args.confirm).trim().toLowerCase() !== key) return Promise.reject(`Configuration error: Nothing was deleted: type ${args.owner}/${args.name} to confirm.`);
                if (!facts) return notOurs();
                if (args.expectId !== facts.id) return another();
                if (a.needsPermission && !st.granted)
                  return later(a.deleteDelay, { outcome: "needs-permission", message: `GitHub asks for your approval before an app can delete repositories as @${login}. Approve it once: GitSwitch keeps the permission in memory for 10 minutes and never saves it. Nothing was deleted.`, restore_url: null });
                if (a.deleteRefuse) return later(a.deleteDelay, null).then(() => fail(a.deleteRefuse));
                st.deleted.push(key);
                // Worded by owner, as the backend does: who can restore it, and from where — and where that is on
                // github.com (restore_url), read from the same facts as the words: GitHub's at delete time, which may
                // no longer be what the dialog read when it opened. None for a fork network.
                const network = facts.fork || facts.forks > 0;
                const restore = network
                  ? "It can't be restored from settings (it was part of a fork network): only GitHub Support can bring it back, on paid plans."
                  : facts.owner_kind === "org"
                    ? `Changed your mind? GitHub keeps it for 90 days: an owner of ${facts.owner} can restore it from ${facts.owner}'s settings › Deleted repositories (it can take up to an hour to show there).`
                    : `Changed your mind? GitHub keeps it for 90 days: restore it from @${facts.owner}'s settings on GitHub › Repositories › Deleted repositories (it can take up to an hour to show there).`;
                const restore_url = network
                  ? null
                  : facts.owner_kind === "org"
                    ? `https://github.com/organizations/${facts.owner}/settings/deleted_repositories`
                    : "https://github.com/settings/deleted_repositories";
                return later(a.deleteDelay, { outcome: "deleted", message: `Deleted ${facts.full_name} on GitHub. ${restore}`, restore_url });
              }
              if (cmd === "github_delete_grant_start") {
                st.waitFor = login;
                if (a.grantStartRefuse) return fail(a.grantStartRefuse);
                return Promise.resolve(a.grantPrompt || { user_code: "WDJB-MJHT", verification_uri: "https://github.com/login/device", expires_in: 899 });
              }
              if (cmd === "github_delete_grant_wait") {
                const entry = st.waits.length ? st.waits.shift() : "hold";
                const approved = () => {
                  st.granted = true;
                  return `Approved: GitSwitch can delete repositories as @${st.waitFor} for the next 10 minutes.`;
                };
                if (entry === "hold")
                  return new Promise((res, rej) => {
                    window.__GRANT__ = { approve: () => res(approved()), decline: (text) => rej(`Command execution error: ${text}`) };
                  });
                if (entry.reject !== undefined) return later(entry.delay, null).then(() => fail(entry.reject));
                return later(entry.delay, null).then(approved);
              }
              // github_delete_grant_cancel: a wait still running ends LATER, as the backend's
              // does at its next look (seconds later) — by then a new wait may be running, which
              // it must not end. 300 ms later by default; held, the test says when.
              const running = window.__GRANT__;
              window.__GRANT__ = null;
              if (running) {
                const end = () => running.decline("Stopped waiting for GitHub. Nothing was deleted.");
                if (a.cancelEnds === "hold") (window.__STOPPED__ ??= []).push(end);
                else setTimeout(end, 300);
              }
              return Promise.resolve(null);
            }
            case "changes_add_remote":
            case "changes_change_remote": {
              // The address checks to answer, in order; then: saved.
              const queue = (window.__ADDRESS_CHECKS__ ??= [...(cfg.addressChecks ?? [])]);
              return Promise.resolve(queue.length ? queue.shift() : { saved: true, problem: "", create_url: null, existing_branches: [] });
            }
            case "github_publish_accounts": {
              const c = cfg.publishContext;
              const answer = {
                accounts: c ? c.accounts : [{ account: "gh:me", login: "me", source: "GitHub CLI" }],
                suggested: c ? c.suggested : "gh:me",
                push_login: c ? c.push_login : "me",
                push_login_pending: !!cfg.pushLoginPending,
              };
              return cfg.accountsDelay ? new Promise((r) => setTimeout(() => r(answer), cfg.accountsDelay)) : Promise.resolve(answer);
            }
            case "github_publish_push_login":
              return new Promise((r) => setTimeout(() => r(cfg.pushLoginLater), cfg.pushLoginDelay || 0));
            case "github_publish_context": {
              const later = (v) => (cfg.contextDelay ? new Promise((r) => setTimeout(() => r(v), cfg.contextDelay)) : Promise.resolve(v));
              if (cfg.publishContext) return later(cfg.publishContext);
              const remotes = (window.__SCENARIO__.push && window.__SCENARIO__.push.remotes) || [];
              return later({
                accounts: [{ account: "gh:me", login: "me", source: "GitHub CLI" }],
                suggested: "gh:me",
                push_login: "me",
                target: remotes.length
                  ? { kind: "change", remote: remotes[0].name, url: remotes[0].fetch_url, repo: null }
                  : { kind: "add", remote: "origin", url: null, repo: null },
                default_name: window.__SCENARIO__.name || "repository",
                branch: window.__SCENARIO__.branch || "main",
                blocked: null,
              });
            }
            case "github_owners": {
              const answer = (cfg.ownersBy && cfg.ownersBy[args.account]) ?? cfg.owners ?? { owners: [{ login: String(args.account || "").split(":")[1] || "me", kind: "user" }, { login: "acme", kind: "org" }], sso_hidden: 0 };
              return cfg.ownersDelay ? new Promise((r) => setTimeout(() => r(answer), cfg.ownersDelay)) : Promise.resolve(answer);
            }
            case "changes_create_github_repo": {
              // Refused (a name taken, say): nothing created, so a push still fails as before.
              if (cfg.createError) return Promise.reject(`Command execution error: ${cfg.createError}`);
              // Made again: the remote's address is kept; changed: replaced; else origin is added.
              const kind = (args.target && args.target.kind) || "add";
              const made = cfg.createResult ?? {
                saved: kind === "again" ? "kept" : kind === "change" ? "changed" : "added",
                full_name: args.owner + "/" + args.name,
                html_url: "https://github.com/" + args.owner + "/" + args.name,
                private: args.private,
                renamed: false,
                remote: kind === "add" ? "origin" : args.target.remote,
                url: kind === "again" ? args.target.from : "git@github.com:" + args.owner + "/" + args.name + ".git",
                problem: "",
              };
              // GitHub has a repository there now: a push goes through, and one deleted earlier is back.
              window.__CREATED__ = true;
              if (window.__ADMIN__) window.__ADMIN__.deleted = window.__ADMIN__.deleted.filter((k) => k !== `${args.owner}/${args.name}`.toLowerCase());
              return cfg.createDelay ? new Promise((r) => setTimeout(() => r(made), cfg.createDelay)) : Promise.resolve(made);
            }
            case "plugin:opener|open_url":
              return Promise.resolve(null);
            // The Repositories page, reached from here: one page of the listing.
            case "list_remote_repos_page": {
              if (!cfg.remoteRepos) return Promise.reject("Command execution error: no listing here");
              const login = String(args.account || "").split(":")[1] || "";
              return Promise.resolve({ listing: { account: args.account, login, suggested_profile_id: null, repos: cfg.remoteRepos, truncated: false, sso_hidden_orgs: 0 }, page: args.page, per_page: args.perPage, has_more: false });
            }
            default:
              return Promise.resolve(null);
          }
        },
      };
    }
  );
  if (opts.bridgeOnly) {
    return `(${bridge.toString()})(${[REPOS, scenario, DIFF_TEXT, DIFF_BINARY, cfg].map((a) => JSON.stringify(a)).join(",")});`;
  }
  const page = await browser.newPage();
  await page.setViewport({ width: cfg.width, height: 900 });
  await page.evaluateOnNewDocument(bridge, REPOS, scenario, DIFF_TEXT, DIFF_BINARY, cfg);
  await page.goto(`${server.url}/repo/changes`, { waitUntil: "networkidle0" });
  // The repository's tabs, or for a folder that is no repository the card in their place.
  await page.waitForFunction(() => document.body.innerText.includes("Changes") || !!document.querySelector("[data-not-a-repository]"), { timeout: 5000 });
  return page;
}

const text = (page) => page.evaluate(() => document.body.innerText);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Every dialog drawn by Modal that is open: whether it is a modal dialog named
 * by its own title, its ✕ named "Close dialog" (not "Close", which other
 * panels' ✕ answer to), and the dimmed area behind it hidden from screen readers.
 */
const modalA11y = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("body > div.fixed > div[role='dialog']")].map((d) => {
      const id = d.getAttribute("aria-labelledby");
      const h = id ? document.getElementById(id) : null;
      const x = d.querySelector(":scope > div:first-child > button");
      return {
        modal: d.getAttribute("aria-modal") === "true",
        title: h && d.contains(h) && h.tagName === "H2" ? h.innerText.trim() : null,
        close: x ? `${x.getAttribute("type")}:${x.getAttribute("aria-label")}` : null,
        backdrop: d.previousElementSibling?.getAttribute("aria-hidden") ?? null,
      };
    })
  );
/** The one open Modal is exactly as `modalA11y` wants it, titled `title`. */
const modalOk = (dialogs, title) =>
  dialogs.length === 1 && dialogs[0].modal && dialogs[0].title === title && dialogs[0].close === "button:Close dialog" && dialogs[0].backdrop === "true";

/** Find a button by its visible label: an exact match wins, else the first one starting with it. */
async function button(page, label) {
  let prefix = null;
  for (const h of await page.$$("button")) {
    const b = (await h.evaluate((el) => el.innerText)).trim();
    if (b === label) return h;
    if (!prefix && b.startsWith(label)) prefix = h;
  }
  return prefix;
}

/** Click a button inside the first <li> whose text mentions `rowText` and that has the button. */
async function clickInRow(page, rowText, pick) {
  return page.evaluate(
    (rowText, pick) => {
      const rows = [...document.querySelectorAll("li")].filter((r) => r.innerText.includes(rowText));
      for (const row of rows) {
        const buttons = [...row.querySelectorAll("button")];
        const b =
          pick.title !== undefined
            ? buttons.find((x) => x.title === pick.title)
            : pick.text !== undefined
              ? buttons.find((x) => x.innerText.trim() === pick.text)
              : buttons[pick.index];
        if (b) {
          b.click();
          return true;
        }
      }
      return false;
    },
    rowText,
    pick
  );
}

/** A button's disabled state and tooltip, by its visible label. */
async function buttonState(page, label) {
  const h = await button(page, label);
  if (!h) return null;
  return h.evaluate((b) => ({ disabled: b.disabled, title: b.title, text: b.innerText.trim() }));
}

/** The Repositories page with its own mock bridge: two accounts, page-by-page listings. */
async function openReposPage(browser, server, opts = {}) {
  const cfg = {
    firstDelayBob: opts.firstDelayBob ?? 700,
    restDelay: opts.restDelay ?? 400,
    /** What local_clone_index answers: by default nothing is cloned. */
    local: opts.local ?? { clones: {}, owner_profiles: {}, org_ssh_users: {} },
    /** More of alice's repositories, newest first, listed with her first page: [{full_name, ...what differs}]. */
    extraRepos: opts.extraRepos ?? [],
    /** What GitHub has for a repository when its menu acts on it: {"owner/name": RepoFacts}; set and delete change it. */
    facts: opts.facts ?? {},
    /** What the Pull requests page lists for alice (github_pull_repos). */
    pullRepos: opts.pullRepos ?? null,
  };
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    localStorage.setItem("gitswitch:repos.account", JSON.stringify("gh:alice"));
    localStorage.setItem("gitswitch:pulls.account", JSON.stringify("gh:alice"));
    const facts = JSON.parse(JSON.stringify(cfg.facts));
    const deleted = [];
    const factsOf = (args) => {
      const key = `${args.owner}/${args.name}`.toLowerCase();
      return deleted.includes(key) ? null : Object.entries(facts).find(([k]) => k.toLowerCase() === key)?.[1] ?? null;
    };
    const extra = (r) => ({
      owner_is_org: false, description: null, private: false, archived: false, fork: false, default_branch: "main",
      clone_url: `git@github.com:${r.full_name}.git`, pushed_at: new Date().toISOString(), permission: "admin", local_path: null, suggested_profile_id: null,
      owner: r.full_name.split("/")[0], name: r.full_name.split("/")[1], ...r,
    });
    const repo = (owner, i) => ({
      full_name: `${owner}/${owner[0]}-${i}`, owner, name: `${owner[0]}-${i}`, owner_is_org: false, description: null,
      private: i % 2 === 0, archived: false, fork: false, default_branch: "main", clone_url: `git@github.com:${owner}/${owner[0]}-${i}.git`,
      pushed_at: new Date(Date.now() - i * 3600e3).toISOString(), permission: "write", local_path: null, suggested_profile_id: null,
    });
    const listing = (login, repos, truncated = false) => ({ account: `gh:${login}`, login, suggested_profile_id: null, repos, truncated, sso_hidden_orgs: 0 });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "repo_accounts":
            return [{ key: "gh:alice", label: "alice", source: "gh" }, { key: "gh:bob", label: "bob", source: "gh" }];
          case "get_profiles":
            return [];
          case "local_clone_index":
            return cfg.local;
          case "path_exists":
            return true;
          case "list_remote_repos_page": {
            const login = args.account === "gh:alice" ? "alice" : "bob";
            const total = 30;
            if (args.perPage === 10) {
              if (login === "bob") await wait(cfg.firstDelayBob);
              const extras = login === "alice" ? cfg.extraRepos.map(extra) : [];
              return { listing: listing(login, [...extras, ...Array.from({ length: 10 }, (_, i) => repo(login, i + 1))]), page: 1, per_page: 10, has_more: true };
            }
            await wait(cfg.restDelay);
            const start = (args.page - 1) * 100;
            const repos = Array.from({ length: Math.max(0, Math.min(100, total - start)) }, (_, i) => repo(login, start + i + 1));
            return { listing: listing(login, repos), page: args.page, per_page: 100, has_more: start + 100 < total };
          }
          // A row's menu: who can see it, and deleting it, as GitHub would.
          case "github_repo_facts": {
            const f = factsOf(args);
            if (!f) throw `Command execution error: GitHub has no repository ${args.owner}/${args.name} that @alice can see.`;
            return { ...f, missing_here: args.repoPath ? f.missing_here || [] : [], local_checked: !!args.repoPath };
          }
          case "github_set_visibility": {
            const f = factsOf(args);
            if (!f || f.id !== args.expectId) throw "Command execution error: Nothing was changed. Refresh and try again.";
            f.private = !!args.private;
            f.visibility = args.private ? "private" : "public";
            return { ...f, missing_here: [], local_checked: false };
          }
          case "github_delete_repo": {
            const f = factsOf(args);
            if (String(args.confirm).trim().toLowerCase() !== `${args.owner}/${args.name}`.toLowerCase()) throw `Configuration error: Nothing was deleted: type ${args.owner}/${args.name} to confirm.`;
            if (!f || f.id !== args.expectId) throw "Command execution error: Nothing was deleted. Refresh and try again.";
            deleted.push(`${args.owner}/${args.name}`.toLowerCase());
            // Worded by owner, as the backend does — and where on github.com it can be restored (restore_url), from the
            // same facts: none for a fork network.
            const network = f.fork || f.forks > 0;
            const restore = network
              ? "It can't be restored from settings (it was part of a fork network): only GitHub Support can bring it back, on paid plans."
              : f.owner_kind === "org"
                ? `Changed your mind? GitHub keeps it for 90 days: an owner of ${f.owner} can restore it from ${f.owner}'s settings › Deleted repositories (it can take up to an hour to show there).`
                : `Changed your mind? GitHub keeps it for 90 days: restore it from @${f.owner}'s settings on GitHub › Repositories › Deleted repositories (it can take up to an hour to show there).`;
            const restore_url = network
              ? null
              : f.owner_kind === "org"
                ? `https://github.com/organizations/${f.owner}/settings/deleted_repositories`
                : "https://github.com/settings/deleted_repositories";
            return { outcome: "deleted", message: `Deleted ${f.full_name} on GitHub. ${restore}`, restore_url };
          }
          // The Pull requests page, for the lists it keeps between visits.
          case "github_pull_repos":
            return cfg.pullRepos ?? { login: "alice", repos: [], truncated: false, notes: [] };
          case "github_pulls":
          case "github_pulls_search":
            return { items: [], next_page: null, total: 0 };
          default:
            return null;
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}/repos`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.body.innerText.includes("Repositories"), { timeout: 5000 });
  return page;
}

/** The Clone page with its own mock bridge: it asks different questions than Changes. */
async function openClonePage(browser, server, opts = {}) {
  const cfg = {
    lfsTool: opts.lfsTool ?? { installed: true, version: "git-lfs/3.5.1 (GitHub; darwin arm64)", install_hint: "brew install git-lfs" },
    cloneResult: opts.cloneResult ?? null,
    mode: opts.mode ?? "full",
    /** "hang" keeps the clone running so the progress banner can be looked at. */
    cloneHang: opts.cloneHang ?? false,
    cloneError: opts.cloneError ?? null,
    cloneProgress: opts.cloneProgress ?? null,
    cloneSize: opts.cloneSize ?? { repo: "me/big-data", kb: 1258291 },
    profiles: opts.profiles ?? [],
    url: opts.url ?? "git@github.com:me/big-data.git",
    submodules: opts.submodules ?? null,
  };
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    localStorage.setItem("gitswitch:sparse.url", JSON.stringify(cfg.url));
    if (cfg.submodules !== null) localStorage.setItem("gitswitch:clone.submodules", JSON.stringify(cfg.submodules));
    localStorage.setItem("gitswitch:sparse.parentDir", JSON.stringify("/repos"));
    localStorage.setItem("gitswitch:clone.mode", JSON.stringify(cfg.mode));
    window.__TAURI_INTERNALS__ = {
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "get_profiles":
            return Promise.resolve(cfg.profiles);
          case "lfs_available":
            return Promise.resolve(cfg.lfsTool);
          case "clone_destination_status":
            return Promise.resolve({ path: "/repos/big-data", exists: false, is_repo: false, origin: null, same_repo: false, same_url: false, origin_is_https: false, incomplete: false });
          case "path_exists":
            return Promise.resolve(true);
          case "full_clone":
          case "sparse_clone":
            return cfg.cloneHang ? new Promise(() => {}) : cfg.cloneError ? Promise.reject(cfg.cloneError) : Promise.resolve(cfg.cloneResult);
          case "clone_size_estimate":
            return Promise.resolve(cfg.cloneSize);
          case "clone_progress":
            return Promise.resolve(cfg.cloneProgress);
          case "local_clone_index":
            return Promise.resolve({ by_path: {}, by_repo: {} });
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}/sparse`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.body.innerText.includes("Clone"), { timeout: 5000 });
  return page;
}

/**
 * The GitHub sign-in page against a scripted backend. Each device-flow call
 * answers from a list, in order: {resolve: value}, {reject: "text"} (sent the
 * way an AppError is: "Command execution error: text"), or "hold", which parks
 * the answer on window.__HELD__[cmd] for the test to release. An exhausted poll
 * list answers authorization_pending. With keepStorage, what the page stored
 * survives a reload or another page of the app.
 */
async function openAuthPage(browser, server, opts = {}) {
  const cfg = {
    ghAccounts: opts.ghAccounts ?? [],
    /** The login gh itself uses; null → gh's listing says nothing about it (the page shows the plain list). */
    ghActive: opts.ghActive ?? null,
    switchError: opts.switchError ?? null,
    code: { device_code: "dc", user_code: "ABCD-1234", verification_uri: "https://github.com/login/device", expires_in: opts.expires ?? 120, interval: 1 },
    codeHold: opts.codeHold ?? false,
    polls: opts.polls ?? [],
    verifies: opts.verifies ?? [],
    logoutError: opts.logoutError ?? null,
    keepStorage: opts.keepStorage ?? false,
    /** Logins whose sign-in the backend keeps; keepError: what keeping one answers. */
    kept: opts.kept ?? [],
    keepError: opts.keepError ?? null,
    /** gh auth login through the app: what start and wait answer, scripted like the polls. */
    loginStart: opts.loginStart ?? { resolve: { code: "C027-AF8F", url: "https://github.com/login/device" } },
    loginWait: opts.loginWait ?? "hold",
  };
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    if (!cfg.keepStorage || !sessionStorage.getItem("__seeded__")) {
      localStorage.clear();
      sessionStorage.setItem("__seeded__", "1");
    }
    let accounts = [...cfg.ghAccounts];
    let active = cfg.ghActive;
    let polls = 0;
    let verifies = 0;
    window.__HELD__ = {};
    const reply = (cmd, entry, fallback) => {
      if (entry === "hold") return new Promise((res, rej) => { window.__HELD__[cmd] = { res, rej }; });
      if (entry && entry.reject !== undefined) return Promise.reject(`Command execution error: ${entry.reject}`);
      if (entry && entry.resolve !== undefined) return Promise.resolve(entry.resolve);
      return fallback();
    };
    window.__TAURI_INTERNALS__ = {
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args, at: Date.now() });
        switch (cmd) {
          case "gh_list_accounts":
            return accounts.length ? Promise.resolve(accounts) : Promise.reject("Command execution error: No gh accounts found. Run `gh auth login` first.");
          case "gh_logout":
            if (cfg.logoutError) return Promise.reject(cfg.logoutError);
            accounts = accounts.filter((a) => a !== args.account);
            return Promise.resolve(`Removed ${args.account} from the GitHub CLI`);
          case "gh_auth_accounts":
            if (active === null) return Promise.resolve([]);
            return Promise.resolve(accounts.map((login) => ({ host: "github.com", login, active: login === active, scopes: null })));
          case "gh_auth_switch":
            if (cfg.switchError) return Promise.reject(cfg.switchError);
            active = args.login;
            return Promise.resolve(`${args.login} is now the GitHub CLI's active account on ${args.host}`);
          case "github_device_code":
            return cfg.codeHold
              ? new Promise((res, rej) => { window.__HELD__.code = { res: () => res(cfg.code), rej }; })
              : Promise.resolve(cfg.code);
          case "github_poll_token":
            return reply(cmd, cfg.polls[polls++], () => Promise.reject("Command execution error: authorization_pending"));
          case "verify_github_token":
            return reply(cmd, cfg.verifies[verifies++], () => Promise.reject("Command execution error: nothing scripted"));
          case "github_signins":
            return Promise.resolve(cfg.kept.map((login, i) => ({ login, id: i + 1 })));
          case "github_signin_keep":
            return cfg.keepError ? Promise.reject(cfg.keepError) : Promise.resolve(null);
          case "github_signin_forget":
            return Promise.resolve(null);
          case "gh_auth_login_start":
            return reply(cmd, cfg.loginStart, () => Promise.reject("Command execution error: nothing scripted"));
          case "gh_auth_login_wait":
            // A finished sign-in is in gh's listing from then on, as its active account.
            return reply(cmd, cfg.loginWait, () => Promise.reject("Command execution error: nothing scripted")).then((who) => {
              if (who && who.login && !accounts.includes(who.login)) accounts.push(who.login);
              if (who && who.login) active = who.login;
              return who;
            });
          case "gh_auth_login_cancel":
            return Promise.resolve(null);
          case "get_profiles":
          case "list_ssh_keys":
            return Promise.resolve([]);
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}/github`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.body.innerText.includes("Sign in with GitHub"), { timeout: 5000 });
  return page;
}

/** The SSH Keys page against a mocked backend: one key from an earlier visit, two gh logins. */
async function openSshPage(browser, server, opts = {}) {
  const cfg = {
    register: opts.register ?? { resolve: "Registered on alice" },
    noClipboard: opts.noClipboard ?? false,
    /** Sign-ins kept here: they register keys too. */
    kept: opts.kept ?? [],
  };
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    if (cfg.noClipboard) {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
      document.execCommand = () => false;
    }
    window.__TAURI_INTERNALS__ = {
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "list_ssh_keys":
            return Promise.resolve(["/home/me/.ssh/id_ed25519_gitswitch_work"]);
          case "gh_list_accounts":
            return Promise.resolve(["alice", "bob"]);
          case "github_signins":
            return Promise.resolve(cfg.kept.map((login, i) => ({ login, id: i + 1 })));
          case "get_public_key":
            return Promise.resolve("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGitSwitchTestKey me@example.test");
          case "gh_register_ssh_key":
            return cfg.register.reject ? Promise.reject(`Command execution error: ${cfg.register.reject}`) : Promise.resolve(cfg.register.resolve);
          case "resolve_key_account":
            return Promise.resolve("alice");
          case "generate_ssh_key":
            return Promise.resolve(["/home/me/.ssh/id_ed25519_new", "/home/me/.ssh/id_ed25519_new.pub"]);
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}/ssh`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.body.innerText.includes("Existing SSH Keys"), { timeout: 5000 });
  return page;
}

/**
 * Settings against a mocked updater. `check` is what the release feed answers:
 * an update's metadata, null for none, or { reject } for a failure. The
 * background check's 10-second wait after launch is cut to a moment.
 */
async function openSettingsPage(browser, server, opts = {}) {
  const cfg = { check: opts.check ?? null, version: opts.version ?? "0.1.0", path: opts.path ?? "/settings", install: opts.install ?? { resolve: null } };
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    const later = window.setTimeout.bind(window);
    window.setTimeout = (f, ms, ...rest) => later(f, ms === 10_000 ? 50 : ms, ...rest);
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "plugin:app|version":
            return Promise.resolve(cfg.version);
          case "plugin:updater|check":
            if (cfg.check && cfg.check.reject) return Promise.reject(cfg.check.reject);
            return Promise.resolve(cfg.check ? { rid: 7, currentVersion: cfg.version, date: null, body: "", rawJson: {}, ...cfg.check } : null);
          case "plugin:updater|download_and_install":
            return cfg.install.reject ? Promise.reject(cfg.install.reject) : Promise.resolve(null);
          case "get_current_git_config":
            return Promise.resolve("[user]\n  name = me\n");
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}${cfg.path}`, { waitUntil: "networkidle0" });
  return page;
}

/**
 * The Ports page against a mocked backend: a listing (rows, and the OS it came
 * from), what End task answers, and the clipboard and opener calls recorded.
 */
async function openPortsPage(browser, server, opts = {}) {
  const cfg = {
    rows: opts.rows ?? PORT_ROWS,
    os: opts.os ?? "macos",
    notes: opts.notes ?? ["Processes of other users (including root) are listed from netstat; GitSwitch cannot inspect their folder or stop them."],
    killResult: opts.killResult ?? null,
    latency: opts.latency ?? 0,
    storage: opts.storage ?? {},
    /** The address's query, as a repository's workspace line opens the page ("?clone=…"). */
    query: opts.query ?? "",
    width: opts.width ?? 1280,
  };
  const page = await browser.newPage();
  await page.setViewport({ width: cfg.width, height: 900 });
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    window.__CLIPBOARD__ = null;
    localStorage.clear();
    for (const [k, v] of Object.entries(cfg.storage)) localStorage.setItem(`gitswitch:${k}`, JSON.stringify(v));
    try {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (s) => { window.__CLIPBOARD__ = s; return Promise.resolve(); } } });
    } catch {}
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        window.__CALLS__.push({ cmd, args, at: Date.now() });
        switch (cmd) {
          case "ports_list":
            if (cfg.latency) await wait(cfg.latency);
            return { os: cfg.os, docker: "ok", took_ms: 50, notes: cfg.notes, rows: cfg.rows };
          case "ports_kill":
            return cfg.killResult ?? { pid: args.pid, ended: true, how: "term", group: true, message: `Stopped ${args.name} (pid ${args.pid}).` };
          case "ports_container_stop":
            return { stopped: [args.id], message: "Stopped webshop-proxy-1." };
          default:
            return null;
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}/ports${cfg.query}`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => /Every program listening|programs? (is|are) using|Nothing is listening/.test(document.body.innerText), { timeout: 5000 });
  return page;
}

/** A listing row with every field the backend sends; `over` changes what a test needs. */
function portRow(over) {
  return {
    key: "", proto: "tcp", port: 0, addresses: ["127.0.0.1"], scope: "loopback", pid: null, name: null, exe: null, cwd: null, started_at: null, user: null,
    ours: false, workspace: null, clone: null, copy: null, container: null, killable: false, why_not: null,
    kind: "app", memory: null, cpu: null, description: null, publisher: null, services: [], admin_hint: null,
    ...over,
  };
}

// macOS: indices 0–4 are what the workspace tests reuse; the rest follow.
const PORT_ROWS = [
  portRow({ key: "tcp:18789:725", port: 18789, addresses: ["127.0.0.1", "::1"], pid: 725, name: "node", exe: "/opt/homebrew/bin/node", cwd: "/Users/me/Documents/Acme/gitswitch", started_at: "2026-10-11T01:00:00+05:30", user: "me", ours: true, workspace: "abc12345", clone: { path: "/Users/me/Documents/Acme/gitswitch", name: "gitswitch", profile_name: "Kirmada" }, killable: true, kind: "app", memory: 125829120, cpu: 1.5 }),
  portRow({ key: "tcp:27017:720", port: 27017, addresses: ["127.0.0.1", "::1"], pid: 720, name: "mongod", exe: "/opt/homebrew/bin/mongod", cwd: "/opt/homebrew", started_at: "2026-10-11T00:13:40+05:30", user: "me", killable: true, kind: "app", memory: 52428800, cpu: 0.2 }),
  portRow({ key: "tcp:8080:2842", port: 8080, addresses: ["*"], scope: "all", pid: 2842, name: "com.docker.backend", user: "me", container: { id: "f50b929f94ba", name: "webshop-proxy-1", project: "webshop", service: "proxy", working_dir: "/Users/me/x", container_port: 80 }, why_not: "Published by Docker — stop the container instead.", kind: "container" }),
  portRow({ key: "tcp:8021:1", port: 8021, addresses: ["127.0.0.1", "::1"], pid: 1, name: "launchd", exe: "/sbin/launchd", user: "root", why_not: "A system process (pid 1) — not stoppable from here.", kind: "system", memory: 14237696 }),
  portRow({ key: "tcp:5000:999", port: 5000, addresses: ["*"], scope: "all", pid: 999, name: "python3", exe: "/usr/bin/python3", cwd: "/Users/me/Documents/releaseengineeringautomationandplatforminfrastructureteamnotifications/workspace/apps/web/server", user: "me", killable: true, kind: "app", memory: 31457280, cpu: 0 }),
  portRow({ key: "tcp:18791:725", port: 18791, pid: 725, name: "node", exe: "/opt/homebrew/bin/node", cwd: "/Users/me/Documents/Acme/gitswitch", started_at: "2026-10-11T01:00:00+05:30", user: "me", ours: true, workspace: "abc12345", clone: { path: "/Users/me/Documents/Acme/gitswitch", name: "gitswitch", profile_name: "Kirmada" }, killable: true, kind: "app", memory: 125829120, cpu: 1.5 }),
  portRow({ key: "tcp:5433:1234", port: 5433, addresses: ["*"], scope: "all", pid: 1234, name: "postgres", exe: "/Library/PostgreSQL/16/bin/postgres", user: "postgres", why_not: "Owned by postgres — needs an administrator: stop it from Terminal with sudo kill 1234.", kind: "service", memory: 20971520, admin_hint: { action: "stop", shell: "Terminal", command: "sudo kill 1234" } }),
];

// Windows, as GitSwitch reads it there: services by name, Windows' own parts, an app with a description.
const WIN_PORT_ROWS = [
  portRow({ key: "tcp:52341:21104", port: 52341, pid: 21104, name: "Code", exe: "C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe", started_at: "2026-11-30T05:02:11Z", killable: true, kind: "app", memory: 700448768, cpu: 3.2, description: "Visual Studio Code", publisher: "Microsoft Corporation" }),
  portRow({ key: "tcp:80:4864", port: 80, addresses: ["*"], scope: "all", pid: 4864, name: "httpd", why_not: "A Windows service (Apache) — stopping it needs an administrator.", kind: "service", memory: 11534336, description: "Apache", publisher: "Apache Software Foundation", services: [{ name: "Apache2.4", display: "Apache", exe: "C:\\Apache24\\bin\\httpd.exe", company: "Apache Software Foundation" }], admin_hint: { action: "stop", shell: "an administrator terminal (PowerShell or Command Prompt, opened with Run as administrator)", command: "net stop \"Apache2.4\"" } }),
  portRow({ key: "tcp:443:4864", port: 443, addresses: ["*"], scope: "all", pid: 4864, name: "httpd", why_not: "A Windows service (Apache) — stopping it needs an administrator.", kind: "service", memory: 11534336, description: "Apache", publisher: "Apache Software Foundation", services: [{ name: "Apache2.4", display: "Apache", exe: "C:\\Apache24\\bin\\httpd.exe", company: "Apache Software Foundation" }], admin_hint: { action: "stop", shell: "an administrator terminal (PowerShell or Command Prompt, opened with Run as administrator)", command: "net stop \"Apache2.4\"" } }),
  portRow({ key: "udp:5355:2936", proto: "udp", port: 5355, addresses: ["*"], scope: "all", pid: 2936, name: "svchost", why_not: "Part of Windows — not stoppable from here.", kind: "system", memory: 8388608, description: "DNS Client", publisher: "Microsoft Corporation", services: [{ name: "Dnscache", display: "DNS Client", exe: "C:\\WINDOWS\\system32\\svchost.exe", company: "Microsoft Corporation" }] }),
  portRow({ key: "tcp:445:4", port: 445, addresses: ["*"], scope: "all", pid: 4, name: "System", why_not: "A system process (pid 4) — not stoppable from here.", kind: "system", memory: 5242880 }),
  portRow({ key: "tcp:23364:23364", port: 5000, addresses: ["*"], scope: "all", pid: 23364, name: "Challenge", why_not: "Windows did not say what this process is (access denied) — likely a service; stop it from an administrator terminal.", kind: "service", memory: 12582912, cpu: 0.5, admin_hint: { action: "stop", shell: "an administrator terminal (PowerShell or Command Prompt, opened with Run as administrator)", command: "taskkill /PID 23364 /T /F" } }),
];

// Linux without root: another user's socket has no process to name.
const LINUX_PORT_ROWS = [
  portRow({ key: "tcp:3000:725", port: 3000, addresses: ["*"], scope: "all", pid: 725, name: "node", exe: "/usr/bin/node", cwd: "/home/me/web", user: "me", killable: true, kind: "app", memory: 80000000, cpu: 12.4 }),
  portRow({ key: "tcp:5432:-", port: 5432, addresses: ["127.0.0.1"], why_not: "Another user's process — the system shows no process id without an administrator.", kind: "unknown", admin_hint: { action: "identify", shell: "Terminal", command: "sudo ss -tulpn 'sport = :5432'" } }),
];

/**
 * Auto Assign against a mocked backend: a profile with a key, one with only a saved account.
 * opts: repos (what the scan finds), dirs ({profileId: folders}), hold (the scan answers only
 * when window.__RELEASE_SCAN__() is called), push ({"owner/name": [logins that can push]}).
 */
async function openAutoAssignPage(browser, server, opts = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width: opts.width ?? 900, height: 900 });
  const cfg = {
    repos: opts.repos ?? [
      { path: "/w/widgets", remote_url: "git@github.com:acme/widgets.git", owner: "acme", name: "widgets" },
      { path: "/w/secret", remote_url: "git@github.com:acme/secret.git", owner: "acme", name: "secret" },
    ],
    dirs: opts.dirs ?? {},
    hold: opts.hold ?? false,
    push: opts.push ?? { "acme/widgets": ["acme-bot"] },
  };
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    localStorage.setItem("gitswitch:autoassign.root", JSON.stringify("/w"));
    const prof = (id, name, key, login, isDefault) => ({ id, name, git_name: name, git_email: `${id}@example.test`, ssh_key_path: key, is_default: isDefault, allow_push: true, signing_enabled: false, directories: cfg.dirs[id] ?? [], remote_patterns: [], github_login: login, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" });
    window.__TAURI_INTERNALS__ = {
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "get_profiles":
            return Promise.resolve([prof("p1", "Personal", "/k", null, true), prof("pk", "Bot", null, "acme-bot", false)]);
          case "scan_repos":
            return Promise.resolve(cfg.repos);
          case "scan_repos_tracked": {
            const done = { root: args.root, repos: cfg.repos, folders: 42, cancelled: false };
            if (!cfg.hold) return Promise.resolve(done);
            return new Promise((res) => {
              window.__RELEASE_SCAN__ = (v) => res(v ?? done);
            });
          }
          case "find_repos_progress":
            return Promise.resolve({ phase: "looking", folders: 1234, found: 1, checked: 0, total: 0, place: "/w/client/deep/folder" });
          case "find_repos_cancel":
            return Promise.resolve(null);
          case "resolve_key_account":
            return Promise.resolve("me-personal");
          case "gh_list_accounts":
            return Promise.resolve(["acme-bot", "me-personal"]);
          case "gh_get_token":
            return Promise.resolve(`t-${args.account}`);
          case "verify_github_token":
            return Promise.resolve({ id: 1, login: String(args.token).slice(2), name: null, email: null, avatar_url: "" });
          case "check_repo_access":
            return Promise.resolve((cfg.push[`${args.owner}/${args.repo}`] ?? []).includes(String(args.token).slice(2)) ? { admin: false, push: true, pull: true } : null);
          case "update_profile":
            return Promise.resolve({});
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}/auto-assign`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.body.innerText.includes("Auto Assign"), { timeout: 5000 });
  return page;
}

/** The Uninstall tab (or Settings, for GitSwitch's own uninstall) against a mocked backend. */
async function openUninstallPage(browser, server, opts = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width: opts.width ?? 1100, height: 900 });
  const app = (id, name, extra = {}) => ({ id, name, version: "1.0", publisher: null, location: `/Applications/${name}.app`, source: "app", size: null, date: null, notes: [], blocked: null, is_self: false, ...extra });
  const cfg = {
    platform: opts.platform ?? "macos",
    apps: opts.apps ?? [
      app("mac:/Applications/Foo Writer.app", "Foo Writer", { size: 5000000 }),
      app("mac:/Applications/Bar Tool.app", "Bar Tool", { size: 9000000 }),
      app("mac:/Applications/Xcode.app", "Xcode", { blocked: "GitSwitch's git comes from it (xcode-select points into it)." }),
      app("mac:/Applications/GitSwitch.app", "GitSwitch", { is_self: true }),
    ],
    packages: opts.packages ?? [],
    sessions: opts.sessions ?? [],
    prepared: opts.prepared ?? {},
    uninstall: opts.uninstall ?? { state: "gone", message: null },
    status: opts.status ?? [],
    checkGone: opts.checkGone ?? { state: "gone", message: null },
    scan: opts.scan ?? {
      scan: "scan-1",
      notes: ["macOS still keeps the installer's record \"com.acme.pkg\". To forget it: sudo pkgutil --forget com.acme.pkg"],
      items: [
        { id: "l0", path: "/Users/me/Library/Caches/com.acme.foowriter", place: "~/Library/Caches", kind: "folder", size: 3000, size_complete: true, confidence: "high", reason: "named after its id com.acme.foowriter", admin: false, command: null },
        { id: "l1", path: "/Users/me/Library/Preferences/com.acme.foowriter.plist", place: "~/Library/Preferences", kind: "file", size: 10, size_complete: true, confidence: "high", reason: "com.acme.foowriter.plist", admin: false, command: null },
        { id: "l2", path: "/Users/me/Library/Application Support/Foo Writer", place: "~/Library/Application Support", kind: "folder", size: 100, size_complete: false, confidence: "medium", reason: "named like the app (Foo Writer)", admin: false, command: null },
        { id: "l3", path: "/Library/Application Support/com.acme.foowriter", place: "/Library/Application Support", kind: "folder", size: null, size_complete: false, confidence: "high", reason: "named after its id com.acme.foowriter", admin: true, command: "sudo rm -rf '/Library/Application Support/com.acme.foowriter'" },
      ],
    },
    plan: opts.plan ?? null,
    forceRemove: opts.forceRemove ?? { state: "gone", message: "Its files are in the Recycle Bin and it is no longer in Installed apps." },
    closed: opts.closed ?? { closed: ["app.exe"], left: [] },
    history: opts.history ?? [],
    // One map per apps_delete call: id -> { outcome, message } (default: trashed).
    deleteRounds: opts.deleteRounds ?? [],
    selfPrepare: opts.selfPrepare ?? { outcome: "done", message: "GitSwitch's changes are taken back.", command: null, done: ["Removed GitSwitch's block from ~/.gitconfig (a backup is beside it)"], problems: [] },
  };
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    const preparedFor = (id) => {
      const a = [...cfg.apps, ...cfg.packages].find((x) => x.id === id);
      return { session: "sess-" + a.name.replace(/\W/g, ""), app: a, method: `${a.location} is moved to the Trash.`, command: null, facts: ["Bundle id: com.acme.thing"], also_removed: [], blocked: null, running: false, warnings: [], vendor_uninstaller: null, ...(cfg.prepared[id] ?? {}) };
    };
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "apps_list":
            return Promise.resolve({ platform: cfg.platform, notes: [], apps: args.kind === "packages" ? cfg.packages : cfg.apps });
          case "apps_sessions":
            return Promise.resolve(cfg.sessions);
          case "apps_size":
            return Promise.resolve([1234, true]);
          case "apps_prepare":
            return Promise.resolve(preparedFor(args.id));
          case "apps_uninstall":
            return Promise.resolve(cfg.uninstall);
          case "apps_status":
            return Promise.resolve(cfg.status.length ? cfg.status.shift() : { state: "uninstalling", message: "The uninstaller is open — follow its steps." });
          case "apps_check_gone":
            return Promise.resolve(cfg.checkGone);
          case "apps_scan":
            return Promise.resolve(cfg.scan);
          case "apps_delete": {
            const round = cfg.deleteRounds.length ? cfg.deleteRounds.shift() : {};
            return Promise.resolve(args.ids.map((id) => ({ id, outcome: "trashed", message: "Moved to the Trash.", ...(round[id] ?? {}) })));
          }
          case "apps_force_remove":
            return cfg.forceRemove.error ? Promise.reject(cfg.forceRemove.error) : Promise.resolve(cfg.forceRemove);
          case "apps_close":
            return Promise.resolve(cfg.closed);
          case "apps_history":
            return Promise.resolve(cfg.history);
          case "apps_rescan":
            return Promise.resolve("sess-again");
          case "apps_delete_at_restart":
            return Promise.resolve(args.ids.map((id) => ({ id, outcome: "at-restart", message: "Windows deletes it when this PC restarts — for good." })));
          case "apps_forget":
          case "apps_open_uninstaller":
            return Promise.resolve(null);
          case "get_current_git_config":
            return Promise.resolve("");
          case "push_lock_helper_status":
            return Promise.resolve({ supported: false, locks: [], installed: false, helper: "missing" });
          case "uninstall_plan":
            return Promise.resolve(cfg.plan);
          case "uninstall_prepare":
            return Promise.resolve(cfg.selfPrepare);
          case "uninstall_finish":
            return Promise.resolve({ how: "/Applications/GitSwitch.app is moved to the Trash once GitSwitch has quit.", manual: null, log: "/tmp/gitswitch-uninstall.log" });
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}${opts.path ?? "/uninstall"}`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.body.innerText.includes(location.pathname === "/settings" ? "Settings" : "Uninstall"), { timeout: 5000 });
  return page;
}

/** The Net speed tab (or the speed bar's window) against a mocked backend. */
async function openNetSpeedPage(browser, server, opts = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width: opts.width ?? 1200, height: 1000 });
  const now = 1793952000000;
  const history = Array.from({ length: 30 }, (_, i) => [now - (29 - i) * 1000, 1_000_000 + i * 400_000, 50_000 + i * 10_000]);
  const iface = (id, name, kind, extra = {}) => ({ id, name, detail: null, kind, up: true, in_use: false, link_bps: null, down: 0, upload: 0, ...extra });
  const cfg = {
    snapshot: {
      platform: opts.platform ?? "windows",
      down: 12_400_000,
      up: 300_000,
      source_name: "Wi-Fi",
      connection: iface("wifi", "Wi-Fi", "wifi", { in_use: true, link_bps: 390_000_000, detail: "Intel(R) Wi-Fi 6 AX201", down: 12_400_000, upload: 300_000 }),
      wifi: opts.wifi === undefined ? { ssid: "Home Network", signal: 54, rssi_dbm: -73, rx_mbps: 390, tx_mbps: 130, note: null, fix: null } : opts.wifi,
      history,
      interfaces: [
        iface("eth", "Ethernet", "ethernet", { up: false, detail: "Realtek PCIe GbE" }),
        iface("wifi", "Wi-Fi", "wifi", { in_use: true, link_bps: 390_000_000, down: 12_400_000, upload: 300_000 }),
        iface("veth", "vEthernet (WSL)", "virtual", { link_bps: 10_000_000_000, upload: 74 }),
      ],
      usage: { today: [1_240_000_000, 45_600_000], month: [38_500_000_000, 2_100_000_000], session: [340_000_000, 12_000_000], since: 1793950000 },
      settings: { tray: false, style: "icon", bar: false, bar_place: "taskbar", bar_pos: null, show: "both", unit: "bytes", interval_ms: 1000, source: "auto", start_at_login: false, ...(opts.settings ?? {}) },
      startup: opts.startup ?? { on: false, active: false, blocked: null, error: null },
    },
    tests: opts.tests ?? [
      { phase: "latency", progress: 0.05, latency_ms: null, down_bps: null, up_bps: null, used_bytes: 0, error: null, at: null },
      { phase: "download", progress: 0.4, latency_ms: 18, down_bps: null, up_bps: null, used_bytes: 0, error: null, at: null },
      { phase: "done", progress: 1, latency_ms: 18.4, down_bps: 12_500_000, up_bps: 2_500_000, used_bytes: 95_000_000, error: null, at: 1793952100 },
    ],
    bar: opts.bar ?? { down: "12.4 MB/s", up: "300 KB/s", show: "both", light: false },
  };
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    let test = { phase: "idle", progress: 0, latency_ms: null, down_bps: null, up_bps: null, used_bytes: 0, error: null, at: null };
    let started = false;
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "netspeed_snapshot":
            return Promise.resolve(JSON.parse(JSON.stringify(cfg.snapshot)));
          case "netspeed_set_settings":
            cfg.snapshot.settings = { ...args.settings };
            return Promise.resolve(cfg.snapshot.settings);
          case "netspeed_speedtest_start":
            started = true;
            return Promise.resolve(null);
          case "netspeed_speedtest_status":
            if (started && cfg.tests.length) test = cfg.tests.shift();
            return Promise.resolve(test);
          case "netspeed_bar":
            return Promise.resolve(cfg.bar);
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}${opts.path ?? "/netspeed"}`, { waitUntil: "networkidle0" });
  if (!(opts.path ?? "").includes("speedbar")) await page.waitForFunction(() => document.querySelector("[data-netspeed]"), { timeout: 5000 }).catch(() => null);
  return page;
}

/** The profile form against a mocked backend: its profiles, gh logins and GitHub's answers. */
async function openProfilePage(browser, server, opts = {}) {
  const cfg = {
    path: opts.path ?? "/profile/new",
    profiles: opts.profiles ?? [],
    ghAccounts: opts.ghAccounts ?? [],
    user: opts.user ?? null,
    keyAccount: opts.keyAccount ?? null,
    /** {[folder]: FolderState}: what folder_state answers (default: a repository). */
    folderStates: opts.folderStates ?? {},
  };
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument((cfg) => {
    window.__CALLS__ = [];
    localStorage.clear();
    // The store, as the backend keeps it: saving, making default and deleting change it.
    let store = cfg.profiles.map((p) => ({ ...p }));
    window.__TAURI_INTERNALS__ = {
      invoke: (cmd, args) => {
        window.__CALLS__.push({ cmd, args });
        switch (cmd) {
          case "get_profiles":
            return Promise.resolve(store.map((p) => ({ ...p })));
          case "folder_state":
            return Promise.resolve(cfg.folderStates[args?.path] ?? { kind: "repo" });
          case "set_default_profile": {
            store = store.map((p) => ({ ...p, is_default: p.id === args.id }));
            return Promise.resolve({ ...store.find((p) => p.id === args.id) });
          }
          case "delete_profile": {
            const wasDefault = store.find((p) => p.id === args.id)?.is_default;
            store = store.filter((p) => p.id !== args.id);
            if (wasDefault && store.length && !store.some((p) => p.is_default)) store[0].is_default = true;
            return Promise.resolve(null);
          }
          case "list_ssh_keys":
            return Promise.resolve([]);
          case "gh_list_accounts":
            return Promise.resolve(cfg.ghAccounts);
          case "gh_get_token":
            return Promise.resolve("tok");
          case "verify_github_token":
            return Promise.resolve(cfg.user ?? { id: 1, login: args?.token ?? "someone", name: null, email: null, avatar_url: "" });
          case "resolve_key_account":
            return cfg.keyAccount ? Promise.resolve(cfg.keyAccount) : Promise.reject("the key could not be probed");
          case "create_profile":
          case "update_profile": {
            // As the backend answers: the profile as stored, in its own fields.
            const given = {
              name: args.name,
              git_name: args.gitName,
              git_email: args.gitEmail,
              ssh_key_path: args.sshKeyPath === undefined ? undefined : args.sshKeyPath || null,
              directories: args.directories,
              allow_push: args.allowPush,
              signing_enabled: args.signingEnabled,
              remote_patterns: args.remotePatterns,
              push_over_ssh: args.pushOverSsh,
              github_login: args.githubLogin === undefined ? undefined : args.githubLogin || null,
            };
            const set = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
            const base =
              cmd === "update_profile"
                ? store.find((p) => p.id === args.id) ?? store[0] ?? {}
                : { id: "p-new", is_default: store.length === 0, created_at: "2026-01-02T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" };
            const saved = { ...base, ...set };
            store = [...store.filter((p) => p.id !== saved.id), saved];
            return Promise.resolve({ ...saved });
          }
          default:
            return Promise.resolve(null);
        }
      },
    };
  }, cfg);
  await page.goto(`${server.url}${cfg.path}`, { waitUntil: "networkidle0" });
  return page;
}

// webkit.sh loads the built app into the system's WebKit — the engine the app
// itself runs in on macOS — and needs this same bridge as a script to inject.
if (process.env.GITSWITCH_BRIDGE_OUT) {
  const src = await openPage(null, null, SCENARIOS.clean, {
    bridgeOnly: true,
    terminalOpenDelayMs: Number(process.env.GITSWITCH_TERMINAL_DELAY_MS ?? 0),
  });
  fs.writeFileSync(process.env.GITSWITCH_BRIDGE_OUT, src);
  process.exit(0);
}

const server = await serve();
const browser = await launch();
const open = (scenario, opts) => openPage(browser, server, scenario, opts);

try {
  // -----------------------------------------------------------------
  section("A clean, up-to-date repo");
  {
    const page = await open(SCENARIOS.clean);
    const s = await text(page);
    ok("says there is nothing to pull", s.includes("Nothing to pull"));
    ok("shows the branch and its upstream", s.includes("main") && s.includes("origin/main"));
    ok("commit is blocked with nothing staged", s.includes("Nothing is staged"));
    const commit = await button(page, "Commit");
    ok("and the Commit button is disabled", await commit.evaluate((b) => b.disabled));
    ok("staleness is shown in words", /fetched \d+ min ago|fetched just now/.test(s));
    ok("no LFS card when the repo doesn't use LFS", !s.includes("Git LFS"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("A repo with every kind of change");
  {
    const page = await open(SCENARIOS.dirty);
    const s = await text(page);
    ok("groups staged, not staged and untracked separately", s.includes("Staged") && s.includes("Not staged") && s.includes("Untracked"));
    ok("a file staged AND modified appears in both groups", (s.match(/src\/both\.ts/g) ?? []).length === 2);
    ok("line counts are shown", s.includes("+10") && s.includes("−2"));
    ok("a binary file is labelled instead of counted", s.includes("binary"));
    ok("filenames with spaces render", s.includes("new file.txt"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Pull: the mode is explained before it runs");
  {
    const page = await open(SCENARIOS.behindOnly);
    const s = await text(page);
    ok("behind only: says the branch just moves forward", s.includes("moves forward") && s.includes("4 new commits"));
    ok("and nothing of yours changes", s.includes("Nothing of yours changes"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged);
    let s = await text(page);
    ok("diverged: fast-forward explains why it can't", s.includes("Can't fast-forward") || s.includes("Not possible"));
    ok("the Pull button is disabled in that mode", await (await button(page, "Pull")).evaluate((b) => b.disabled));
    await (await button(page, "Merge")).click();
    s = await text(page);
    ok("merge: names the merge commit and hash stability", s.includes("merge commit") && s.includes("hashes stay the same"));
    ok("and the button now says Pull (merge)", s.includes("Pull (merge)"));
    await (await button(page, "Rebase")).click();
    s = await text(page);
    ok("rebase: warns the commits get new hashes", s.includes("new hashes"));
    ok("and Pull is enabled again", !(await (await button(page, "Pull")).evaluate((b) => b.disabled)));
    await page.close();
  }
  {
    const page = await open({ ...SCENARIOS.diverged, staged_count: 1, unstaged_count: 1 }, { pullMode: "rebase" });
    const s = await text(page);
    ok("rebase on a dirty tree explains the refusal", s.includes("clean working tree"));
    ok("and Pull is disabled", await (await button(page, "Pull")).evaluate((b) => b.disabled));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Push");
  {
    const page = await open(SCENARIOS.unpublished);
    const s = await text(page);
    ok("an unpublished branch offers Publish branch", s.includes("Publish branch"));
    ok("and says it isn't published yet", s.includes("not published yet"));
    await page.close();
  }
  const segment = (page, label) =>
    page.evaluate((l) => {
      const b = [...document.querySelectorAll('[role="radiogroup"][aria-label="Push access"] button')].find((x) => x.getAttribute("aria-label") === l);
      return b ? { checked: b.getAttribute("aria-checked") === "true", disabled: b.disabled, title: b.title } : null;
    }, label);
  const clickSegment = (page, label) =>
    page.evaluate((l) => {
      const b = [...document.querySelectorAll('[role="radiogroup"][aria-label="Push access"] button')].find((x) => x.getAttribute("aria-label") === l);
      if (!b) return false;
      b.click();
      return true;
    }, label);
  const openDetails = (page, label) =>
    page.evaluate((l) => {
      const d = [...document.querySelectorAll("summary")].find((x) => x.innerText.includes(l));
      if (!d) return false;
      d.click();
      return true;
    }, label);
  {
    // The block reaches into the submodules, and says so; one left out is named, with Repair.
    const full = { mode: "guardrail", submodules: [{ path: "trident", blocked: true, locked: false, needs_repair: false, covered: true }, { path: "staging", blocked: true, locked: false, needs_repair: false, covered: true }], uncovered: [], needs_repair: false, summary: "Covers this repository and 2 submodules." };
    const page = await open(SCENARIOS.blocked, { pushCoverage: full });
    await page.waitForFunction(() => document.body.innerText.includes("Covers this repository"), { timeout: 4000 }).catch(() => null);
    ok("a blocked superproject says the block covers its submodules", (await text(page)).includes("Covers this repository and 2 submodules."));
    await page.close();
    const partial = { ...full, submodules: [full.submodules[0], { ...full.submodules[1], blocked: false, covered: false }], uncovered: ["staging"], needs_repair: true, summary: "Not covering 1 of 2 submodules: staging — a push from inside it is not stopped." };
    const page2 = await open(SCENARIOS.blocked, { pushCoverage: partial });
    await page2.waitForFunction(() => document.body.innerText.includes("Not covering"), { timeout: 4000 }).catch(() => null);
    const s2 = await text(page2);
    ok("  a submodule the block does not reach is named, with what that means", s2.includes("Not covering 1 of 2 submodules: staging") && s2.includes("not stopped"));
    const repair = await button(page2, "Repair — cover them too");
    ok("  and Repair is offered for it", repair !== null);
    await repair?.click();
    await page2.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_repair_push_block"), { timeout: 4000 }).catch(() => null);
    ok("  which re-applies the block to the repository and its submodules", await page2.evaluate(() => window.__CALLS__.some((c) => c.cmd === "changes_repair_push_block" && c.args.repoPath === "/repos/gitswitch")));
    await page2.close();
  }
  {
    // Locked, and a submodule's own settings lost part of the block: Repair
    // needs no password there, so it promises no prompt; afterwards the
    // coverage is read again, though this repository's own state is the same.
    const why = "it is locked, but its own settings lost part of the block; Repair puts it back without a password";
    const cov = { mode: "locked", submodules: [{ path: "stock", blocked: true, locked: true, needs_repair: false, covered: false, why, by_superproject: true, drift: ["mirror-rewrite"] }], uncovered: ["stock"], needs_repair: true, needs_elevation: false, summary: `Not covering 1 of 1 submodule: stock (${why}).` };
    const page = await open(SCENARIOS.locked, { pushCoverage: cov });
    await page.waitForFunction(() => document.body.innerText.includes("Not covering"), { timeout: 4000 }).catch(() => null);
    const labels = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.innerText.trim()));
    ok("a submodule whose own settings lost part of the lock's block is offered Repair, promising no prompt", labels.includes("Repair — cover them too") && !labels.some((l) => l.includes("cover them too (administrator prompt)")), JSON.stringify(labels.filter((l) => l.startsWith("Repair"))));
    const title = await page.evaluate(() => [...document.querySelectorAll("p")].find((p) => p.innerText.startsWith("Not covering"))?.title ?? "");
    ok("  and the line's hover says what was measured", title.includes("stock: mirror-rewrite"), title);
    const reads = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_push_coverage").length);
    const before = await reads();
    await (await button(page, "Repair — cover them too"))?.click();
    await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "changes_push_coverage").length > n, { timeout: 4000 }, before).catch(() => null);
    ok("  after Repair the coverage is read again, though this repository's own state is unchanged", (await reads()) > before, `${before} -> ${await reads()}`);
    await page.close();
  }
  {
    // A submodule's lock layers drifted: Repair does need the administrator, and says so.
    const cov = { mode: "locked", submodules: [{ path: "stock", blocked: true, locked: true, needs_repair: false, covered: false, why: "its lock needs repair", by_superproject: true, drift: ["stanza-stale"] }], uncovered: ["stock"], needs_repair: true, needs_elevation: true, summary: "Not covering 1 of 1 submodule: stock (its lock needs repair)." };
    const page = await open(SCENARIOS.locked, { pushCoverage: cov });
    await page.waitForFunction(() => document.body.innerText.includes("Not covering"), { timeout: 4000 }).catch(() => null);
    ok("a submodule whose lock layers drifted is offered Repair with the administrator prompt named", await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Repair — cover them too (administrator prompt)")));
    await page.close();
  }
  {
    // Repair that could not cover everything says so in amber, never a green "in place".
    const cov = { mode: "locked", submodules: [{ path: "stock", blocked: true, locked: true, needs_repair: false, covered: false, why: "its lock needs repair", by_superproject: true, drift: ["stanza-stale"] }], uncovered: ["stock"], needs_repair: true, needs_elevation: true, summary: "Not covering 1 of 1 submodule: stock (its lock needs repair)." };
    const message = "Repaired 1 repository. Not covering 1 of 1 submodule: stock (its lock needs repair).";
    const page = await open(SCENARIOS.locked, { pushCoverage: cov, repairLockResult: { outcome: "incomplete", message } });
    await page.waitForFunction(() => document.body.innerText.includes("Not covering"), { timeout: 4000 }).catch(() => null);
    await (await button(page, "Repair — cover them too"))?.click();
    await page.waitForFunction((m) => document.body.innerText.includes(m), { timeout: 4000 }, message).catch(() => null);
    const box = await page.evaluate((m) => [...document.querySelectorAll("div")].reverse().find((d) => d.innerText.trim().startsWith(m.slice(0, 20)) && d.className.includes("rounded-lg border"))?.className ?? "", message);
    ok("a Repair that left a submodule uncovered says so in amber, not as done", box.includes("amber") && !box.includes("emerald"), box);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.blocked);
    const s = await text(page);
    ok("a blocked repo says so on the button", s.includes("Push blocked"));
    ok("and the button is disabled", await (await button(page, "Push blocked")).evaluate((b) => b.disabled));
    ok("the reason names the repository", s.includes("Blocked for this repository"));
    ok("the Guard-rail segment is the one on", (await segment(page, "Guard-rail"))?.checked === true);
    ok("the rewrite state per remote is shown", s.includes("origin") && s.includes("rewritten"));
    await openDetails(page, "What this doesn't stop");
    const s2 = await text(page);
    ok("gaps are disclosed, including --no-verify", s2.includes("--no-verify"));
    ok("and it never claims to be a lock", s2.includes("guard-rail, not a lock"));
    ok("and names the env-var bypass", s2.includes("GIT_CONFIG_NOSYSTEM"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.profileBlocked);
    const s = await text(page);
    ok("a profile-level block names the profile", s.includes("Blocked by profile 'Work'"));
    ok("Allowed is disabled (the UI treats the profile block as binding)", (await segment(page, "Allowed"))?.disabled === true);
    ok("  and says to change it in the profile", ((await segment(page, "Allowed"))?.title ?? "").includes("profile"));
    ok("  but Locked is still offered", (await segment(page, "Locked"))?.disabled === false);
    ok("  and the Guard-rail can still be added for this repository", (await segment(page, "Guard-rail"))?.disabled === false);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.needsRepair);
    const s = await text(page);
    ok("a drifted block offers to re-apply", s.includes("isn't fully in place") && s.includes("Re-apply"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Push lock");
  {
    const page = await open(SCENARIOS.locked);
    const s = await text(page);
    ok("the push button says locked", s.includes("Push locked"));
    ok("the Locked segment is on", (await segment(page, "Locked"))?.checked === true);
    ok("the reason names the administrator password", s.includes("administrator password"));
    ok("every layer is shown as measured", s.includes("System-wide rule") && s.includes("git itself reports the rewrite at system scope"));
    ok("the helper line is shown", s.includes("Lock helper") && s.includes("checksum matches"));
    ok("the mirrors line is shown", s.includes("Repository mirrors"));
    ok("the lock time is shown", s.includes("Locked 2026-09-23"));
    ok("the guard-rail caveat is NOT shown under a lock", !s.includes("guard-rail, not a lock"));
    await openDetails(page, "What this doesn't stop");
    const s2 = await text(page);
    ok("the caveats name the real bypass", s2.includes("GIT_CONFIG_NOSYSTEM=1"));
    ok("  and what the lock gives you", s2.includes("administrator prompt"));
    const caveats = await page.evaluate(() => {
      const d = [...document.querySelectorAll("details")].find((x) => x.innerText.includes("What this doesn't stop"));
      return d ? [...d.querySelectorAll("li")].map((li) => li.innerText) : [];
    });
    ok("  and never point at GitHub (the user chose a local lock)", caveats.length > 0 && caveats.every((c) => !c.includes("GitHub")));
    await openDetails(page, "Recent events");
    const s3 = await text(page);
    ok("recent events are listed", s3.includes("locked") && s3.includes("Lock helper installed"));
    ok("  with the honest sentence about the user-side log", s3.includes("can be edited without a password"));
    ok("  naming the administrator-only record", s3.includes("/etc/gitswitch/audit.log"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lockedHealed);
    const s = await text(page);
    ok("healed mirrors are called out", s.includes("put them back just now"));
    await openDetails(page, "Recent events");
    const s2 = await text(page);
    ok("  and the event says what drifted", s2.includes("mirror-flag, mirror-hook"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lockedNeedsRepair);
    const s = await text(page);
    ok("a drifted admin layer offers Repair with the prompt", s.includes("Repair (administrator prompt)"));
    ok("  naming the drift codes", s.includes("helper-missing"));
    ok("  and the helper line says the lock still holds", s.includes("The lock still holds"));
    const clicked = await (await button(page, "Repair (administrator prompt)")).click().then(() => true);
    await sleep(300);
    const s2 = await text(page);
    ok("repairing reports the outcome", clicked && s2.includes("Everything is in place."));
    ok("  and the Repair banner is gone", !s2.includes("Repair (administrator prompt)"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lockUnsupported);
    const seg = await segment(page, "Locked");
    ok("on an unsupported platform Locked is disabled", seg?.disabled === true);
    ok("  with a reason in its tooltip", (seg?.title ?? "").includes("not available"));
    await page.close();
  }
  {
    // A guard-railed repository whose earlier lock reached a submodule that is
    // still locked: "Allowed" unlocks that submodule, so it asks first and
    // names it — the administrator prompt must never arrive unannounced.
    const cov = { mode: "guardrail", submodules: [
      { path: "trident", blocked: true, locked: true, needs_repair: false, covered: true, why: "", by_superproject: true },
      { path: "staging", blocked: true, locked: true, needs_repair: false, covered: true, why: "", by_superproject: false },
    ], uncovered: [], needs_repair: false, summary: "Covers this repository and 2 submodules." };
    const page = await open(SCENARIOS.blocked, { pushCoverage: cov });
    await page.waitForFunction(() => document.body.innerText.includes("Covers this repository"), { timeout: 4000 }).catch(() => null);
    await clickSegment(page, "Allowed");
    await sleep(200);
    const s = await text(page);
    ok("Allowed on a repository whose lock reached a submodule asks first, naming that submodule and the prompt",
      s.includes("also unlocks the submodules this repository's lock reached (trident)") && !s.includes("(trident, staging)") && (await button(page, "Unlock (administrator prompt)")) !== null,
      s.slice(s.indexOf("Allowing pushes again"), s.indexOf("Allowing pushes again") + 220));
    ok("  and nothing has run yet", !(await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "changes_set_push_mode"))));
    await page.close();
  }
  {
    // Locking from Allowed: confirmation first, then the outcome.
    const page = await open(SCENARIOS.clean);
    ok("Allowed is on for a plain repo", (await segment(page, "Allowed"))?.checked === true);
    await clickSegment(page, "Locked");
    await sleep(150);
    const s = await text(page);
    ok("choosing Locked asks first, naming the repository and the prompt", s.includes("/repos/gitswitch") && s.includes("macOS will ask for an administrator name and password"));
    ok("  and explains the first-time helper install with its checksum", s.includes("installs its lock helper") && s.includes("ab12cd34ef56"));
    ok("  nothing has run yet", !(await text(page)).includes("Locked 1 repository"));
    await (await button(page, "Lock (administrator prompt)")).click();
    await sleep(300);
    const s2 = await text(page);
    ok("after the prompt the outcome is shown", s2.includes("Locked 1 repository."));
    ok("  and the segment moved to Locked", (await segment(page, "Locked"))?.checked === true);
    ok("  and the push button says locked", s2.includes("Push locked"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, { lockOutcome: "cancelled" });
    await clickSegment(page, "Locked");
    await sleep(150);
    await (await button(page, "Lock (administrator prompt)")).click();
    await sleep(300);
    const s = await text(page);
    ok("a cancelled prompt is reported as cancelled", s.includes("Cancelled.") && s.includes("Nothing changed."));
    ok("  and Allowed is still on", (await segment(page, "Allowed"))?.checked === true);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, { lockOutcome: "denied" });
    await clickSegment(page, "Locked");
    await sleep(150);
    await (await button(page, "Lock (administrator prompt)")).click();
    await sleep(300);
    const s = await text(page);
    ok("a refused password is reported as not allowed", s.includes("Not allowed.") && s.includes("was not accepted"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.locked, { lockOutcome: "manual-required" });
    await clickSegment(page, "Allowed");
    await sleep(150);
    const s0 = await text(page);
    ok("unlocking asks first and says what it removes", s0.includes("Unlocking removes the administrator-owned rule"));
    await (await button(page, "Unlock (administrator prompt)")).click();
    await sleep(300);
    const s = await text(page);
    ok("with no prompt available the exact command is shown", s.includes("sudo '/Library/PrivilegedHelperTools/com.gitswitch.lock-helper'") && s.includes("--sha256"));
    ok("  with an 'I ran it' button", (await button(page, "I ran it")) !== null);
    await (await button(page, "I ran it")).click();
    await sleep(300);
    const s2 = await text(page);
    ok("  which reads the result and updates the state", s2.includes("Unlocked 1 repository.") && (await segment(page, "Allowed"))?.checked === true);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Identity");
  {
    const page = await open(SCENARIOS.wrongIdentity);
    const s = await text(page);
    ok("a wrong identity blocks the commit", s.includes("wrong identity"));
    ok("it names the expected email", s.includes("me@work.test"));
    ok("and says the repo's own config is overriding the profile", s.includes(".git/config"));
    ok("the Commit button is disabled", await (await button(page, "Commit")).evaluate((b) => b.disabled));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.pushedAlready);
    const s = await text(page);
    ok("amend is disabled once the commit is pushed", s.includes("already pushed"));
    const cb = await page.$('input[aria-label="Amend the last commit"]');
    ok("and the checkbox itself is disabled", await cb.evaluate((el) => el.disabled));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("An interrupted merge");
  {
    const page = await open(SCENARIOS.rebasing);
    const s0 = await text(page);
    ok("a stopped rebase offers Continue", s0.includes("Rebase in progress") && (await button(page, "Continue")) !== null);
    ok("  enabled when nothing is conflicted", !(await (await button(page, "Continue")).evaluate((b) => b.disabled)));
    // HEAD is detached for the whole rebase; the remedy is Continue/Abort, not the branch picker.
    ok("  the header names the rebase, not a detached HEAD", s0.split("Rebase in progress").length >= 3 && !s0.includes("not on a branch"));
    ok("  nobody is told to switch branches", !s0.includes("Switch to a branch") && !s0.includes("Check out a branch first"));
    ok("  and no Choose a branch is offered", (await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Choose a branch").length)) === 0);
    ok("  Preview update waits, saying to finish or abort the rebase first", await (await button(page, "Preview update")).evaluate((b) => b.disabled && b.title.includes("Finish or abort the rebase first")));
    // The backend allows a plain commit during a rebase (it is one way to finish a stopped step), so the box asks for a message, not for a branch.
    ok("  the commit box asks for a message, not for a branch", s0.includes("A commit needs a message.") && !s0.includes("Switch to a branch before committing"));
    await (await button(page, "Continue")).click();
    await sleep(300);
    ok("  and continuing reports its outcome", (await text(page)).includes("continue ok"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.rebasingConflicted);
    const c = await button(page, "Continue");
    ok("with a conflicted file Continue is disabled", await c.evaluate((b) => b.disabled));
    ok("  and says why", (await c.evaluate((b) => b.title)).includes("Resolve and stage"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.merging);
    ok("a merge has no Continue button (the commit finishes it)", (await button(page, "Continue")) === null);
    const s = await text(page);
    ok("a banner says a merge is in progress", s.includes("Merge in progress"));
    ok("abort is offered", s.includes("Abort"));
    ok("the commit box says this finishes the merge", s.includes("finishes the merge"));
    ok("committing is allowed even with nothing staged", !(await (await button(page, "Commit")).evaluate((b) => b.disabled)));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.conflicted);
    const s = await text(page);
    ok("conflicts get their own group", s.includes("Conflicts"));
    ok("named in plain words", s.includes("both modified"));
    ok("commit is blocked while they remain", s.includes("still have conflicts") || s.includes("Resolve and stage"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Update: the latest from upstream, your work on top");
  const stashBox = (page) =>
    page.evaluate(() => document.querySelector('input[aria-label="Stash uncommitted changes during the update"]')?.click() ?? false);
  const drawer = (page) => page.$('[role="dialog"][aria-label="Update"]');
  const drawerText = (page) => page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Update"]')?.innerText ?? "");
  const waitDrawer = (page) => page.waitForFunction(() => !!document.querySelector('[role="dialog"][aria-label="Update"]'), { timeout: 4000 });
  const planCalls = (page) => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_sync_plan").map((c) => c.args));
  {
    const page = await open(SCENARIOS.diverged);
    const s0 = await text(page);
    ok("the strip names the preview as the next step on a branch that is behind", s0.includes("Next: Preview update"));
    ok("Update now is not offered before a plan exists", (await button(page, "Update now")) === null);
    const pv = await button(page, "Preview update");
    ok("Preview update is offered and enabled", pv !== null && !(await pv.evaluate((b) => b.disabled)));
    await pv.click();
    await waitDrawer(page);
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    const s1 = await drawerText(page);
    ok("the drawer explains itself", s1.includes("your work on top") && s1.includes("Nothing is pushed"));
    ok("the plan is a sentence", s1.includes("Your 2 commits are replayed on top of 3 new commits from origin/main"));
    ok("  the submodule table names A's rebase and its base", s1.includes("rebase your commits onto 7a9d38a"));
    ok("  and B's fast-forward", s1.includes("fast-forward to 3c3c3c3"));
    ok("  a skipped gitlink is collapsed, not hidden", s1.includes("1 gitlink left alone"));
    ok("  the stash choice shows the count", s1.includes("Stash my 1 uncommitted change during the update"));
    ok("  file overlap is a warning, not a blocker", s1.includes("Both sides changed shared.txt") && (await button(page, "Update now")) !== null);
    ok("  Update now is enabled", !(await (await button(page, "Update now")).evaluate((b) => b.disabled)));
    ok("  what git will run is one click away", s1.includes("What git will run"));
    const localDay = await page.evaluate((iso) => {
      const d = new Date(iso);
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }, "2026-09-23T10:30:00+02:00");
    ok("  the picture says who did what and when (in this zone), and which commits are only pointer bumps", s1.includes("3 new commits below") && s1.includes("Other") && s1.includes(localDay) && s1.includes("pointer bump"), localDay);
    ok("  and what the submodules bring in and own", s1.includes("coming in: 2") && s1.includes("yours: 1"));
    ok("  the rails draw both sides from the base and say what comes after", s1.includes("You · main") && s1.includes("where you and the remote last agreed · e81d1c5") && s1.includes("After Update now") && s1.includes("Your 2 commits are put back on top of the 3 new ones"));
    ok("  nothing is shown as dropped when nothing is", !s1.includes("already there — dropped") && (await page.evaluate(() => document.querySelectorAll('[aria-label="Update preview"] .line-through').length)) === 0);
    const c0 = await planCalls(page);
    ok("  opening the drawer assessed once, fetching, with stashing on", c0.length === 1 && c0[0].fetch === true && c0[0].stash === true);
    await stashBox(page);
    await page.waitForFunction(() => document.body.innerText.includes("Turn on stashing"), { timeout: 4000 });
    const c1 = await planCalls(page);
    ok("turning stashing off re-plans without a second fetch", c1.length === 2 && c1[1].fetch === false && c1[1].stash === false);
    ok("  and the dirty tree becomes a named blocker with a remedy button", (await drawerText(page)).includes("Turn on stashing") && (await button(page, "Turn on stashing")) !== null);
    ok("  that disables Update now", await (await button(page, "Update now")).evaluate((b) => b.disabled));
    await (await button(page, "Turn on stashing")).click();
    await page.waitForFunction(() => !document.body.innerText.includes("Turn on stashing"), { timeout: 4000 });
    ok("  the remedy turns it back on and re-plans", (await planCalls(page)).length === 3);
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Updated:"), { timeout: 4000 });
    ok("Update now closes the drawer", (await drawer(page)) === null);
    const s2 = await text(page);
    const run = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_sync_run"));
    ok("  and sends the plan's fingerprint and the choices", run && run.args.stash === true && run.args.bundles === false && run.args.fingerprint.length === 3);
    ok("  with the page's large-file choice, as Pull takes it", run?.args.withLfs === true, JSON.stringify(run?.args));
    ok("the result is a table per repository, in the outcome's own words", s2.includes("this repository") && s2.includes("aaaa111 → cccc333") && s2.includes("rebased onto 7a9d38a") && s2.includes("fast-forwarded"));
    ok("  every check passed, said so", s2.includes("All 6 checks passed"));
    ok("  the backups are one click away, with the undo commands", s2.includes("Backups: 2 branches"));
    await page.evaluate(() => [...document.querySelectorAll("summary")].find((x) => x.innerText.includes("Backups"))?.click());
    await sleep(200);
    ok("  the undo command is exact", (await text(page)).includes("git -C /repos/gitswitch reset --hard gitswitch-before-update-"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged, { syncPlan: SYNC_PLAN_BLOCKED, syncPlanAfterRemedy: SYNC_PLAN });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("checked out at"), { timeout: 4000 });
    const s = await drawerText(page);
    ok("a blocker is a sentence with the remedy", s.includes("commit that pointer (Record submodule pointers)"));
    const rec = await button(page, "Record submodule pointers");
    ok("  and a button keyed on the remedy code, not the sentence", rec !== null);
    const b = await button(page, "Update now");
    ok("  Update now stays disabled, saying why", (await b.evaluate((x) => x.disabled)) && (await b.evaluate((x) => x.title)).includes("blockers"));
    await rec.click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_record_pointers"), { timeout: 4000 });
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_sync_plan").length >= 2, { timeout: 4000 });
    const last = (await planCalls(page)).at(-1);
    ok("  the remedy records the pointers, then plans again without a second fetch", last.fetch === false);
    await page.waitForFunction(() => (document.querySelector('[role="dialog"][aria-label="Update"]')?.innerText ?? "").includes("replayed on top"), { timeout: 4000 });
    await sleep(300);
    const after = await drawerText(page);
    ok("  the new plan replaces the blocked one and stays", after.includes("Your 2 commits are replayed on top of 3 new commits") && !after.includes("checked out at"), after.slice(0, 200));
    ok("  Update now is enabled on it", !(await (await button(page, "Update now")).evaluate((b) => b.disabled)));
    ok("  made for the moved HEAD, so the fresh status keeps it and nothing fetched again", (await page.evaluate(() => window.__SCENARIO__.head_oid)) === "bbbb2222" && (await planCalls(page)).length === 2, `${(await planCalls(page)).length} plan calls`);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, { syncPlan: SYNC_PLAN_NOTHING });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Nothing to update"), { timeout: 4000 });
    ok("nothing to do is said in words, with no Update now", (await button(page, "Update now")) === null);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.unpublished);
    const b = await button(page, "Preview update");
    ok("without an upstream Preview update is disabled", await b.evaluate((x) => x.disabled));
    ok("  and says what to do", (await b.evaluate((x) => x.title)).includes("no upstream to update from"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged, { hang: true });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Updating"), { timeout: 4000 });
    const s = await text(page);
    ok("a running update is a job banner that survives leaving the page", s.includes("Updating — fetching, rebasing") && s.includes("keeps running"));
    await page.close();
  }
  {
    // An Update that downloads a submodule upstream added shows its progress
    // on the strip, as Download does — and the line goes when that download
    // is over, while the Update carries on.
    const page = await open(SCENARIOS.diverged, {
      hang: true,
      cloneProgress: { phase: "Submodules", percent: 37, done: 0, total: 1, bytes: "10.00 MiB", rate: "2.00 MiB/s", detail: "libs/new", estimate_kb: 1258291, eta_secs: 603 },
    });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Submodules 37%"), { timeout: 4000 }).catch(() => null);
    const s = await text(page);
    ok("while an Update downloads a submodule, the strip says which one, how much has arrived and how long is left",
      s.includes("Updating") && s.includes("Submodules 37%") && s.includes("libs/new") && s.includes("10.00 MiB of about 1.2 GB") && s.includes("about 10 min left"),
      s.slice(s.indexOf("Updating"), s.indexOf("Updating") + 200));
    await page.evaluate(() => { window.__NO_PROGRESS__ = true; });
    await page.waitForFunction(() => !document.body.innerText.includes("Submodules 37%"), { timeout: 4000 }).catch(() => null);
    const s2 = await text(page);
    ok("  and the line goes when that download is over, while the Update runs on", !s2.includes("Submodules 37%") && s2.includes("Updating"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged, { syncOutcome: SYNC_OUTCOME_UNRECORDED });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Updated:"), { timeout: 4000 });
    ok("a submodule ahead of the recorded pointer is named", (await text(page)).includes("B is checked out ahead of what this branch records"));
    const rec = await button(page, "Record submodule pointers");
    ok("  with a button to record it", rec !== null);
    await rec.click();
    await sleep(300);
    ok("  which makes the commit", (await text(page)).includes("Recorded 1 submodule pointer(s)."));
    await page.close();
  }
  {
    const refused = { ok: false, headline: "Upstream moved since you assessed. Assess again, then update.", detail: "", refusal: { code: "assess-again", message: "Upstream moved since you assessed. Assess again, then update." } };
    const page = await open(SCENARIOS.diverged, { syncRunResult: refused });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => document.body.innerText.includes("moved while you were reading"), { timeout: 4000 });
    ok("a run refused because upstream moved re-opens the drawer and says so", (await drawer(page)) !== null);
    const calls = await planCalls(page);
    ok("  with a second plan that fetched again", calls.length === 2 && calls[1].fetch === true);
    const outside = await page.evaluate(() => {
      const b = document.body.cloneNode(true);
      b.querySelector('[role="dialog"][aria-label="Update"]')?.remove();
      return b.textContent || "";
    });
    ok("  and no error card or toast for it outside the drawer", !outside.includes("Upstream moved since you assessed") && !outside.includes("That didn't work"));
    await page.close();
  }
  {
    // The plan re-made because upstream moved has a blocker, and its remedy button takes the drawer down.
    const refused = { ok: false, headline: "Upstream moved since you assessed. Assess again, then update.", detail: "", refusal: { code: "assess-again", message: "Upstream moved since you assessed. Assess again, then update." } };
    const blocked = {
      ...SYNC_PLAN,
      can_run: false,
      blockers: ["Untracked file would be overwritten by incoming commits: conf. Move or remove them first."],
      superproject: { ...SYNC_PLAN.superproject, remedies: ["untracked-in-the-way"] },
    };
    const page = await open(SCENARIOS.diverged, { syncRunResult: refused, syncPlanSecond: blocked });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => document.body.innerText.includes("moved while you were reading"), { timeout: 4000 });
    await page.waitForFunction(() => [...document.querySelectorAll('[role="dialog"][aria-label="Update"] button')].some((b) => b.innerText.trim() === "Go to Changes"), { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll('[role="dialog"][aria-label="Update"] button')].find((b) => b.innerText.trim() === "Go to Changes").click());
    await page.waitForFunction(() => !document.querySelector('[role="dialog"][aria-label="Update"]'), { timeout: 4000 });
    ok("a remedy that leads away takes the drawer down", (await drawer(page)) === null);
    await (await button(page, "Preview update")).click();
    await waitDrawer(page);
    await sleep(500);
    const again = await drawerText(page);
    ok("  opened again, the plan that was kept is shown", again.includes("Untracked file would be overwritten"), again.slice(0, 200));
    ok("  without saying upstream moved while you were reading — this time nothing did", !again.includes("moved while you were reading"), again.slice(0, 300));
    ok("  and without fetching again", (await planCalls(page)).length === 2, `${(await planCalls(page)).length} plan calls`);
    await page.close();
  }
  {
    // git spells the upstream "remotes/origin/main" when a local branch or tag has the short name too.
    const page = await open({ ...SCENARIOS.diverged, upstream: "remotes/origin/main" });
    await (await button(page, "Preview update")).click();
    // (No throw on a timeout: a plan that never stays is what the checks below report.)
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 }).catch(() => {});
    await sleep(800);
    const s = await drawerText(page);
    ok("a plan stays when git spells the upstream with its remotes/ prefix", s.includes("replayed on top"), s.slice(0, 200));
    const b = await button(page, "Update now");
    ok("  and can be run", b !== null && !(await b.evaluate((x) => x.disabled)));
    ok("  after one assessment, not one after another", (await planCalls(page)).length === 1, `${(await planCalls(page)).length} plan calls`);
    await page.evaluate(() => [...document.querySelectorAll("summary")].find((x) => x.innerText.includes("What git will run"))?.click());
    await sleep(150);
    const cmds = await drawerText(page);
    ok("  the fetch names the remote, not the word remotes", cmds.includes("git fetch origin") && !cmds.includes("git fetch remotes"), cmds.slice(cmds.indexOf("git fetch"), cmds.indexOf("git fetch") + 40));
    ok("  the rebase line keeps git's own unambiguous spelling", cmds.includes("git rebase --autostash remotes/origin/main"));
    ok("  and the title uses the plain name", cmds.includes("the latest from origin/main, your work on top") && !cmds.includes("from remotes/origin/main"));
    await page.close();
  }
  {
    // Three ways a commit of mine can be absent afterwards, and the card says which is which.
    const c = SYNC_PLAN.superproject.own_commits[0];
    const outcome = {
      ...SYNC_OUTCOME,
      own_kept_total: 2,
      own_dropped: [
        { ...c, oid: "d1".repeat(20), subject: "same as upstream", already_upstream: true },
        { ...c, oid: "d2".repeat(20), subject: "edit readme", already_upstream: false, resolved_away: true },
        { ...c, oid: "d3".repeat(20), subject: "wip", already_upstream: false },
      ],
      verified: { ...SYNC_OUTCOME.verified, own_on_top: false },
    };
    const result = { ok: false, headline: "Update finished, but a check did not pass — read the details.", detail: "", sync: outcome };
    const page = await open(SCENARIOS.diverged, { syncRunResult: result });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => document.body.innerText.includes("a check did not pass"), { timeout: 4000 });
    const s = (await text(page)).replace(/\s+/g, " ");
    ok("a commit upstream already had is said to be left out for that reason", s.includes("Left out because upstream already had it: same as upstream."), s.slice(0, 300));
    ok("  one resolved into nothing is said to be that", s.includes("Left out because nothing of it remained once its conflict was resolved: edit readme."));
    ok("  and one that is simply gone is called missing, with where the original is", s.includes("Missing after the replay and not found upstream: wip. The original is on the backup branch — see Backups."));
    ok("  the row counts them apart", s.includes("2 of yours kept, 2 left out, 1 missing"));
    ok("  nothing missing is filed under upstream-had-it", !/already had (it|them): [^.]*wip/.test(s));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.behindOnly, { pullResult: { ok: true, headline: "Pulled 2 commit(s) (fast-forward).", detail: "", pull: PULL_MOVED_OUTCOME } });
    await (await button(page, "Pull")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Pulled 2 commit(s)"), { timeout: 4000 });
    const s = await text(page);
    ok("a pull that moved submodule pointers says so", s.includes("2 submodule pointers moved"));
    const up = await button(page, "Update…");
    ok("  and offers the update", up !== null);
    await up.click();
    await waitDrawer(page);
    ok("  which opens the drawer", (await drawer(page)) !== null);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.syncPaused);
    const s = await text(page);
    ok("a paused update replaces the plain rebase banner", s.includes("Update paused") && !s.includes("Rebase in progress"));
    ok("  with the hint", s.includes("Resolve the conflicts listed on this page"));
    ok("  and the file", s.includes("shared.txt"));
    ok("  Preview update waits for the rebase to finish", await (await button(page, "Preview update")).evaluate((b) => b.disabled));
    const c = await button(page, "Continue update");
    ok("  Continue update is disabled while conflicts remain", await c.evaluate((b) => b.disabled));
    ok("  saying why, with the count", (await c.evaluate((b) => b.title)).includes("Resolve and stage") && (await c.evaluate((b) => b.title)).includes("1 left"));
    ok("  the conflict list is there to resolve them", s.includes("Conflicts") && s.includes("both modified"));
    await page.evaluate(() => {
      window.__SCROLLED__ = [];
      const orig = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...a) {
        window.__SCROLLED__.push(this.id || this.tagName);
        return orig.apply(this, a);
      };
    });
    await (await button(page, "Go to the conflicts")).click();
    await sleep(400);
    ok(
      "  Go to the conflicts scrolls to the list and lands on it",
      await page.evaluate(() => {
        const el = document.getElementById("conflicts");
        if (!el || !window.__SCROLLED__.includes("conflicts")) return false;
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.top < window.innerHeight;
      }),
      JSON.stringify(await page.evaluate(() => window.__SCROLLED__))
    );
    const rowButtons = await page.evaluate(() => {
      const row = [...document.querySelectorAll("li")].find((r) => r.innerText.includes("shared.txt"));
      return row ? [...row.querySelectorAll("button")].map((b) => b.innerText.trim()) : null;
    });
    ok(
      "  the conflicted row offers the editor and the file manager beside Keep mine / Take theirs",
      rowButtons?.includes("Open in editor") && rowButtons?.includes("Reveal") && rowButtons?.includes("Keep mine") && rowButtons?.includes("Take theirs"),
      JSON.stringify(rowButtons)
    );
    await clickInRow(page, "shared.txt", { text: "Open in editor" });
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_open_path"), { timeout: 4000 });
    const opened = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_open_path").args);
    ok("  Open in editor asks the backend to open that path inside the repository", opened.repoPath === "/repos/gitswitch" && opened.path === "shared.txt" && opened.reveal === false, JSON.stringify(opened));
    await page.evaluate(() => {
      const row = [...document.querySelectorAll("li")].find((r) => r.innerText.includes("shared.txt"));
      row.querySelector("button").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Conflict view"]'), { timeout: 4000 });
    const cv = await page.evaluate(() => document.querySelector('[aria-label="Conflict view"]').innerText);
    ok("  clicking the row shows the conflict by its sides, named as on the list", cv.includes("mine = your commit being replayed") && cv.includes("theirs = origin/main") && cv.includes("shared line 2 (mine)") && cv.includes("shared line 2 (upstream)"));
    ok("  with the count of conflicts left in the file", cv.includes("1 conflict left in the file"));
    await page.click('button[aria-label="Close"]');
    await sleep(100);
    await (await button(page, "Abort update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Update aborted."), { timeout: 4000 });
    ok("  Abort update reports itself", true);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.syncPausedInSub);
    const s = await text(page);
    ok("paused inside a submodule says so", s.includes("Update paused inside A"));
    const c = await button(page, "Continue update");
    ok("  Continue update waits for A's own conflict", await c.evaluate((b) => b.disabled));
    const o = await button(page, "Open A");
    ok("  and Open A hands over", o !== null);
    await o.click();
    await sleep(400);
    ok(
      "  making A the scope on the Changes tab",
      (await page.evaluate(() => JSON.parse(localStorage.getItem("gitswitch:repo.sub") ?? '""'))) === "A" && (await page.evaluate(() => location.pathname)) === "/repo/changes"
    );
    await page.close();
  }
  {
    const page = await open(SCENARIOS.syncHandedOver);
    const s = await text(page);
    ok("a pointer the update handed over says what is needed, not that something is inside it", s.includes("Update paused: the pointer of A needs staging.") && !s.includes("Update paused inside A"));
    ok("  with the backend's sentence about where to put it", s.includes("Put it where you want it"));
    const c = await button(page, "Continue update");
    ok("  Continue update waits until it is staged, saying where", (await c.evaluate((b) => b.disabled)) && (await c.evaluate((b) => b.title)).includes("Stage A on this tab first"));
    ok("  the list it is in is one click away, and so is A itself", (await button(page, "Go to the conflicts")) !== null && (await button(page, "Open A")) !== null);
    const rowTitles = await page.evaluate(() => {
      const row = [...document.querySelectorAll("li")].find((r) => r.innerText.trim().startsWith("A") || r.innerText.includes("A\n"));
      return row ? [...row.querySelectorAll("button")].map((b) => b.title) : null;
    });
    ok("  and its row can be marked resolved", rowTitles !== null && rowTitles.includes("Mark resolved"), JSON.stringify(rowTitles));
    // Opening the row shows the pointer's diff: a pointer has no conflict sides to split.
    await page.evaluate(() => {
      const row = [...document.querySelectorAll("#conflicts li")].find((r) => r.innerText.trim().startsWith("A") || r.innerText.includes("A\n"));
      row.querySelector("button").click();
    });
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_file_diff"), { timeout: 4000 }).catch(() => {});
    const opened = await page.evaluate(() => ({
      diff: window.__CALLS__.filter((c) => c.cmd === "changes_file_diff").map((c) => c.args.path),
      view: window.__CALLS__.filter((c) => c.cmd === "changes_conflict_view").length,
    }));
    ok("  opening it reads the pointer's diff, not a conflict view", opened.diff.includes("A") && opened.view === 0, JSON.stringify(opened));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.syncPausedChild);
    const s = await text(page);
    ok("the submodule's own page knows the parent's update is paused here", s.includes("An update of gitswitch is paused inside this submodule"));
    ok("  and offers to go back to the parent", (await button(page, "Open gitswitch")) !== null);
    ok("  without a Continue update of its own", (await button(page, "Continue update")) === null);
    ok("  and names theirs as the parent's upstream's record for A", s.includes("origin/main's A (7a9d38a)"));
    await page.close();
  }
  {
    const refusal = { code: "conflict-markers", message: "shared.txt still contains conflict markers (lines 2, 6). Finish the edit, or Keep mine / Take theirs." };
    const page = await open(SCENARIOS.syncPaused, { stageRefusal: refusal });
    ok("Mark resolved on a file with its markers still in it", await clickInRow(page, "shared.txt", { title: "Mark resolved" }));
    await page.waitForFunction(() => document.body.innerText.includes("still contains conflict markers"), { timeout: 4000 });
    ok("  is refused by name, with the lines", (await text(page)).includes("shared.txt still contains conflict markers (lines 2, 6)"));
    const anyway = await button(page, "Mark resolved anyway");
    ok("  and offers to do it anyway", anyway !== null);
    await anyway.click();
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_stage").length >= 2, { timeout: 4000 });
    const calls = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stage").map((c) => c.args));
    ok("  which stages the same file with markers allowed", calls.length === 2 && calls[0].allowMarkers === false && calls[1].allowMarkers === true && calls[1].paths[0] === "shared.txt", JSON.stringify(calls));
    await page.close();
  }

  {
    const page = await open(SCENARIOS.diverged, { syncPlan: SYNC_PLAN_DROPPED });
    await (await button(page, "Preview update")).click();
    await waitDrawer(page);
    await page.waitForFunction(() => document.body.innerText.includes("After Update now"), { timeout: 4000 });
    const s = await drawerText(page);
    const struck = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Update preview"] .line-through')].map((e) => e.innerText.trim()));
    ok("a commit upstream already has is struck through and named as dropped", s.includes("already there — dropped") && JSON.stringify(struck) === '["seal work"]', JSON.stringify(struck));
    ok("  and what stays on top is counted without it", s.includes("your 1 commit on top") && s.includes("1 commit of yours is dropped because origin/main already has it") && s.includes("Your 1 commit is put back on top of the 3 new ones"), s.slice(0, 400));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged, { syncPlan: SYNC_PLAN_MANY });
    await (await button(page, "Preview update")).click();
    await waitDrawer(page);
    await page.waitForFunction(() => document.body.innerText.includes("After Update now"), { timeout: 4000 });
    const s = await drawerText(page);
    ok("with more commits than are listed, the count is of all of them, less the ones upstream has", s.includes("your 32 commits on top") && s.includes("3 commits of yours are dropped"), s.slice(0, 500));
    ok("  and the rail says how many more there are and how many of those are already there", s.includes("+33 more (3 of them already in origin/main)"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged, { syncPlan: SYNC_PLAN_LEVEL });
    await (await button(page, "Preview update")).click();
    await waitDrawer(page);
    await page.waitForFunction(() => document.body.innerText.includes("After Update now"), { timeout: 4000 });
    const s = await drawerText(page);
    ok("level with upstream, the preview says the branch is not touched", s.includes("already level with origin/main: it is not touched and no commit id changes"));
    ok("  and promises no new ids", !s.includes("new ids") && !s.includes("Their ids change"));
    const willRun = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] details')].find((d) => d.querySelector("summary")?.innerText.includes("What git will run"))?.textContent ?? "");
    ok("  nor a rebase among the commands", willRun.includes("git fetch") && !willRun.includes("git rebase origin/main"), willRun);
    await page.close();
  }
  {
    // The plan stays in the store; the repository itself may stop allowing it.
    const page = await open(SCENARIOS.diverged);
    await (await button(page, "Preview update")).click();
    await waitDrawer(page);
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    ok("with a plan and nothing in the way, Update now is live", !(await (await button(page, "Update now")).evaluate((b) => b.disabled)));
    await page.evaluate((op) => {
      window.__SCENARIO__ = { ...window.__SCENARIO__, operation: op };
    }, MERGE_OP);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Refresh").click());
    await page.waitForFunction(() => (document.querySelector('[role="dialog"][aria-label="Update"]')?.innerText ?? "").includes("Finish or abort the merge first"), { timeout: 4000 });
    ok("a merge started meanwhile blocks the kept plan: Update now is off", await (await button(page, "Update now")).evaluate((b) => b.disabled));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.syncPausedAligning);
    const b = await button(page, "Preview update");
    ok("an update paused with no git operation in progress still owns the repository", b !== null && (await b.evaluate((x) => x.disabled)) && (await b.evaluate((x) => x.title)).includes("An update is paused here"), b ? await b.evaluate((x) => x.title) : "no button");
    await page.close();
  }
  {
    const refusal = { code: "conflict-markers", message: "shared.txt still contains conflict markers (line 2). Finish the edit, or Keep mine / Take theirs." };
    const page = await open(SCENARIOS.syncPausedResolved, { syncContinueRefusal: refusal });
    await (await button(page, "Continue update")).click();
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Continue update anyway"), { timeout: 4000 });
    ok("Continue update refused for markers offers its own retry", (await text(page)).includes("shared.txt still contains conflict markers (line 2)"));
    await (await button(page, "Continue update anyway")).click();
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_sync_continue").length >= 2, { timeout: 4000 });
    const calls = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_sync_continue").map((c) => c.args));
    ok("  which continues the update with markers allowed", calls.length === 2 && calls[0].allowMarkers === false && calls[1].allowMarkers === true, JSON.stringify(calls));
    await page.close();
  }
  {
    const refusal = { code: "conflict-markers", message: "a.txt still contains conflict markers (line 1). Finish the edit, or Keep mine / Take theirs." };
    const page = await open(SCENARIOS.rebasing, { continueRefusal: refusal });
    await (await button(page, "Continue")).click();
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Continue anyway"), { timeout: 4000 });
    await (await button(page, "Continue anyway")).click();
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_continue").length >= 2, { timeout: 4000 });
    const calls = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_continue").map((c) => c.args));
    ok("a plain Continue refused for markers offers Continue anyway, the same call with markers allowed", calls.length === 2 && calls[0].allowMarkers === false && calls[1].allowMarkers === true && calls[1].repoPath === "/repos/gitswitch", JSON.stringify(calls));
    await page.close();
  }
  {
    // Update now, then away to another scope before the refusal comes back.
    const refused = { ok: false, headline: "Upstream moved since you assessed. Assess again, then update.", detail: "", refusal: { code: "assess-again", message: "Upstream moved since you assessed. Assess again, then update." } };
    const page = await open(SCENARIOS.diverged, { syncRunHold: true, submodules: SUBMODULES, subInner: SUB_INNER });
    await (await button(page, "Preview update")).click();
    await page.waitForFunction(() => document.body.innerText.includes("replayed on top"), { timeout: 4000 });
    await (await button(page, "Update now")).click();
    await page.waitForFunction(() => typeof window.__RELEASE_RUN__ === "function", { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("Submodules")).click());
    await page.waitForFunction(() => [...document.querySelectorAll("tr button")].some((b) => b.innerText.trim().startsWith("Work inside")), { timeout: 4000 });
    await page.evaluate(() => {
      const row = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes("delivery"));
      [...row.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("Work inside")).click();
    });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("gitswitch:repo.sub") ?? '""') === "delivery", { timeout: 4000 });
    await sleep(300);
    const before = (await planCalls(page)).length;
    await page.evaluate((r) => window.__RELEASE_RUN__(r), refused);
    await sleep(500);
    ok("a run refused while another scope is on screen does not open the drawer there", (await drawer(page)) === null);
    ok("  nor assess the repository that is on screen", (await planCalls(page)).length === before, `${(await planCalls(page)).length} vs ${before}`);
    // Back to the repository the run belonged to: the scope picker, "This repository".
    await page.evaluate(() => {
      const label = [...document.querySelectorAll("label")].find((l) => l.innerText.trim() === "Scope");
      label.parentElement.querySelector("button").click();
    });
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "This repository"), { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "This repository").click());
    const told = await page
      .waitForFunction(() => (document.querySelector('[role="dialog"][aria-label="Update"]')?.innerText ?? "").includes("moved while you were reading"), { timeout: 5000 })
      .then(() => true, () => false);
    ok(
      "back on it, the refusal is told: the drawer opens and says upstream moved",
      told && (await drawer(page)) !== null,
      JSON.stringify(await page.evaluate(() => ({ sub: localStorage.getItem("gitswitch:repo.sub"), path: location.pathname, dialog: (document.querySelector('[role="dialog"]')?.innerText ?? "none").slice(0, 200), body: document.body.innerText.slice(0, 300) })))
    );
    const after = await planCalls(page);
    ok("  with one new plan, fetched again, for that repository", after.length === before + 1 && after.at(-1).fetch === true && after.at(-1).repoPath === "/repos/gitswitch", JSON.stringify(after.at(-1)));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged, { width: 700 });
    await (await button(page, "Preview update")).click();
    await waitDrawer(page);
    await page.waitForFunction(() => document.body.innerText.includes("After Update now"), { timeout: 4000 });
    const over = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-label="Update"]');
      const inner = [...d.querySelectorAll("*")].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "auto" && getComputedStyle(el).overflowX !== "scroll" && !el.closest(".overflow-x-auto"));
      return { page: document.documentElement.scrollWidth > window.innerWidth + 1, drawer: d.scrollWidth > d.clientWidth + 1, inner: inner.length };
    });
    ok("the drawer with the rails fits a 700px window", !over.page && !over.drawer, JSON.stringify(over));
    ok("  and nothing inside it is clipped sideways", over.inner === 0, `${over.inner} element(s) wider than their box`);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Diff viewer");
  {
    const page = await open(SCENARIOS.dirty);
    ok("clicking a file opens its diff", await clickInRow(page, "src/mod.ts", { index: 0 }));
    await page.waitForFunction(() => document.body.innerText.includes("@@ -1,3 +1,4 @@"), { timeout: 4000 });
    const s = await text(page);
    ok("hunk headers and both line kinds render", s.includes("+added line") && s.includes("-removed line"));
    ok("with +/- counts in the header", s.includes("+1") && s.includes("−1"));
    await page.keyboard.press("Escape");
    await sleep(200);
    ok("Escape closes it", !(await text(page)).includes("@@ -1,3 +1,4 @@"));
    await clickInRow(page, "logo.png", { index: 0 });
    await page.waitForFunction(() => document.body.innerText.includes("Binary file"), { timeout: 4000 });
    ok("a binary file says so instead of rendering", true);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Diffs: unified as before, or side by side — one choice, remembered, for every diff");
  {
    const SQL = {
      ...DIFF_TEXT,
      path: "db/q.sql",
      lines: [
        { kind: "meta", text: "diff --git a/db/q.sql b/db/q.sql" },
        { kind: "meta", text: "--- a/db/q.sql" },
        { kind: "meta", text: "+++ b/db/q.sql" },
        { kind: "hunk", text: "@@ -10,4 +10,5 @@ select" },
        { kind: "context", text: " select 1;" },
        // A removed SQL comment: git writes "-" + "-- old"; read by the hunk's counts it is a removed line.
        { kind: "meta", text: "--- old comment" },
        { kind: "del", text: "-where a = 1" },
        { kind: "add", text: "+-- new comment" },
        { kind: "add", text: "+where a = 2" },
        { kind: "add", text: "+  and b = 3" },
        { kind: "context", text: " limit 5;" },
        { kind: "meta", text: "\\ No newline at end of file" },
      ],
    };
    const view = (page) =>
      page.evaluate(() => ({
        pre: !!document.querySelector("pre"),
        table: !!document.querySelector('[data-diff-view="split"]'),
        toggles: document.querySelectorAll("[data-diff-toggle]").length,
        stored: localStorage.getItem("gitswitch:diff.view"),
      }));
    const rowsOf = (page) =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-diff-view="split"] tr')].map((r) =>
          r.dataset.splitRow === "full"
            ? r.innerText.trim()
            : [r.dataset.old, r.querySelector('[data-side="old"]').innerText, r.dataset.new, r.querySelector('[data-side="new"]').innerText]
        )
      );
    const pick = (page, label) => page.evaluate((label) => [...document.querySelectorAll("[data-diff-toggle] button")].find((b) => b.innerText.trim() === label)?.click(), label);

    const page = await open(SCENARIOS.dirty, { diffText: SQL });
    await clickInRow(page, "src/mod.ts", { index: 0 });
    await page.waitForFunction(() => document.body.innerText.includes("@@ -10,4 +10,5 @@"), { timeout: 4000 });
    let v = await view(page);
    ok("a diff opens unified, as before", v.pre && !v.table && v.toggles === 1, JSON.stringify(v));
    await pick(page, "Side by side");
    await sleep(150);
    v = await view(page);
    ok("Side by side shows it as a table instead", v.table && !v.pre, JSON.stringify(v));
    ok("  and remembers the choice", v.stored === '"split"');
    const rows = await rowsOf(page);
    ok("  headers and the hunk line span the table", rows[0] === "diff --git a/db/q.sql b/db/q.sql" && rows[3] === "@@ -10,4 +10,5 @@ select", JSON.stringify(rows.slice(0, 4)));
    ok("  a context line sits on both sides with both numbers", JSON.stringify(rows[4]) === JSON.stringify(["10", "select 1;", "10", "select 1;"]), JSON.stringify(rows[4]));
    ok("  removed lines pair with added ones, row by row — a removed \"--\" line too", JSON.stringify(rows[5]) === JSON.stringify(["11", "-- old comment", "11", "-- new comment"]) && JSON.stringify(rows[6]) === JSON.stringify(["12", "where a = 1", "12", "where a = 2"]), JSON.stringify(rows.slice(5, 8)));
    ok("  an added line with nothing opposite leaves its left side empty", JSON.stringify(rows[7]) === JSON.stringify(["", "", "13", "  and b = 3"]), JSON.stringify(rows[7]));
    ok("  the numbering carries on after the change", JSON.stringify(rows[8]) === JSON.stringify(["13", "limit 5;", "14", "limit 5;"]), JSON.stringify(rows[8]));
    ok("  and git's \"no newline\" note spans the table", rows[9] === "\\ No newline at end of file", JSON.stringify(rows[9]));
    ok("  the removed side is red and the added side green", await page.evaluate(() => { const r = document.querySelectorAll('[data-diff-view="split"] tr[data-split-row="pair"]')[1]; return r.querySelector('[data-side="old"]').className.includes("red") && r.querySelector('[data-side="new"]').className.includes("emerald"); }));
    // UI_SHOTS=<folder>: a picture of it, for people to look at.
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/diff-side-by-side.png` });
    await page.keyboard.press("Escape");
    await sleep(200);
    await clickInRow(page, "src/mod.ts", { index: 0 });
    await page.waitForFunction(() => !!document.querySelector('[data-diff-view="split"]'), { timeout: 4000 }).catch(() => null);
    ok("the next diff opens side by side too", (await view(page)).table);
    await pick(page, "Unified");
    await sleep(150);
    v = await view(page);
    ok("Unified brings back the view as it was", v.pre && !v.table && v.stored === '"unified"' && (await text(page)).includes("-where a = 1"));
    await page.close();

    const again = await open(SCENARIOS.dirty, { storage: { "diff.view": "split" } });
    await clickInRow(again, "src/mod.ts", { index: 0 });
    await again.waitForFunction(() => !!document.querySelector('[data-diff-view="split"]'), { timeout: 4000 }).catch(() => null);
    ok("the choice holds the next time the app opens", (await view(again)).table);
    const merge = await open(SCENARIOS.dirty, { storage: { "diff.view": "split" }, diffText: { ...DIFF_TEXT, lines: [{ kind: "hunk", text: "@@@ -1,2 -1,2 +1,3 @@@" }, { kind: "context", text: "  both" }] } });
    await clickInRow(merge, "src/mod.ts", { index: 0 });
    await merge.waitForFunction(() => document.body.innerText.includes("@@@ -1,2"), { timeout: 4000 }).catch(() => null);
    ok("a combined merge diff it can't lay out is shown unified, saying so", (await view(merge)).pre && (await text(merge)).includes("This diff can only be shown unified."));
    await again.close();
    await merge.close();

    const narrow = await open(SCENARIOS.dirty, { width: 700, storage: { "diff.view": "split" }, diffText: SQL });
    await clickInRow(narrow, "src/mod.ts", { index: 0 });
    await narrow.waitForFunction(() => !!document.querySelector('[data-diff-view="split"]'), { timeout: 4000 }).catch(() => null);
    const over = await narrow.evaluate(() => { const t = document.querySelector('[data-diff-view="split"]'); return { page: document.documentElement.scrollWidth > window.innerWidth + 1, table: t ? t.scrollWidth > t.parentElement.clientWidth + 1 : true }; });
    ok("side by side fits a 700px window: long lines wrap inside their half", !over.page && !over.table, JSON.stringify(over));
    await narrow.close();
  }

  // -----------------------------------------------------------------
  section("Discard asks first");
  {
    const page = await open(SCENARIOS.dirty);
    await (await button(page, "Discard all")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Discard these changes?"), { timeout: 4000 });
    const s = await text(page);
    ok("a confirmation appears", s.includes("Discard these changes?"));
    ok("it says the change is permanent", s.includes("cannot be undone"));
    ok("it lists the files by name", s.includes("src/mod.ts"));
    const calls = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_discard").length);
    ok("and nothing was discarded before confirming", calls === 0);
    await (await button(page, "Keep them")).click();
    await sleep(200);
    ok("cancelling really cancels", (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_discard").length)) === 0);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty);
    await clickInRow(page, "new file.txt", { title: "Discard — this cannot be undone" });
    await page.waitForFunction(() => document.body.innerText.includes("Discard these changes?"), { timeout: 4000 });
    ok("discarding a new file warns it will be deleted from disk", (await text(page)).includes("deleted from disk"));
    await page.close();
  }
  {
    // Discarding goes back to the last commit, which has no file at a rename's new name.
    const page = await open(SCENARIOS.renamed);
    ok("(control: the rename's row is listed)", await clickInRow(page, "src/new.ts", { title: "Discard — this cannot be undone" }));
    await page.waitForFunction(() => document.body.innerText.includes("Discard these changes?"), { timeout: 4000 });
    const s = await text(page);
    ok("discarding a staged rename warns its new name is deleted from disk", s.includes("1 of them is a new file and will be deleted from disk."));
    ok("  a modal dialog named by its title, its ✕ named Close dialog, the page behind hidden from screen readers", modalOk(await modalA11y(page), "Discard these changes?"), JSON.stringify(await modalA11y(page)));
    ok("  its ✕ is not one of the panels' Close buttons", !(await page.$('body > div.fixed > div[role="dialog"] button[aria-label="Close"]')));
    ok("  and says the file goes back to its old name", s.includes("it goes back to its old name, as in the last commit"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.renamed);
    await clickInRow(page, "src/mod.ts", { title: "Discard — this cannot be undone" });
    await page.waitForFunction(() => document.body.innerText.includes("Discard these changes?"), { timeout: 4000 });
    ok("(control: a plain modified file is not called deleted)", !(await text(page)).includes("deleted from disk"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Staging");
  {
    const page = await open(SCENARIOS.dirty);
    await (await button(page, "Stage all")).click();
    await sleep(300);
    const call = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_stage"));
    ok("Stage all sends explicit paths, never a blank list", Array.isArray(call?.args?.paths) && call.args.paths.length > 0);
    ok("and only the files in that group", !call.args.paths.includes("new file.txt"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("A long operation survives leaving the page");
  {
    const page = await open(SCENARIOS.behindOnly, { hang: true });
    await (await button(page, "Pull")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Pulling"), { timeout: 4000 });
    ok("a running banner appears", (await text(page)).includes("Pulling"));
    ok("and says it keeps running", (await text(page)).includes("keeps running"));
    await page.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.innerText.trim() === "Doctor")?.click());
    await sleep(400);
    ok("leaving the page works", !(await text(page)).includes("Not staged"));
    await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim() === "Repository")?.click());
    await page.waitForFunction(() => document.body.innerText.includes("Pulling"), { timeout: 4000 });
    ok("coming back still shows the pull running", (await text(page)).includes("Pulling"));
    ok("the elapsed time is shown", /\d+s/.test(await text(page)));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Other states");
  {
    const page = await open(SCENARIOS.truncated);
    ok("a huge untracked list says it was capped", (await text(page)).includes("only the first 2000"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.submodules, { submodules: [] });
    await sleep(300);
    ok("no submodule card when the repo has no gitlinks", !(await text(page)).includes("Submodules"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Publish: the address is checked before it is saved");
  {
    const missing = { saved: false, problem: "There's no repository me/brand-new on GitHub yet: the key id_me signs in as me, who would see it even if it were private. Create it there (empty: no README, licence or .gitignore), then publish again.", create_url: "https://github.com/new?owner=me&name=brand-new&visibility=private", existing_branches: [], repo: "me/brand-new" };
    const notEmpty = { saved: false, problem: "That repository isn't empty: it already has a branch (dev). Publishing puts main there beside it, with a history of its own. Use an empty repository instead (no README, licence or .gitignore), or publish there anyway.", create_url: null, existing_branches: ["dev"], repo: null };
    const page = await open(SCENARIOS.noRemote, { addressChecks: [missing, notEmpty] });
    await (await button(page, "Publish branch")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Create and publish"), { timeout: 4000 });
    const atOpen = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").length);
    ok("Publish branch with no remote opens the dialog at once, on Create on GitHub, with no refused push first", atOpen === 0, `pushes=${atOpen}`);
    await (await button(page, "Use an address")).click();
    await page.waitForSelector('input[aria-label="Remote address"]', { timeout: 4000 });
    await page.type('input[aria-label="Remote address"]', "git@github.com:me/brand-new.git");
    await (await button(page, "Add and publish")).click();
    await page.waitForFunction(() => document.body.innerText.includes("There's no repository me/brand-new on GitHub yet"), { timeout: 4000 });
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/publish-address-problem.png` });
    const pushes = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").length);
    ok("an address with no repository behind it is not saved: the dialog says so, stays open and publishes nothing", (await text(page)).includes("Create it on GitHub") && pushes === 0, `pushes=${pushes}`);
    await (await button(page, "Create it on GitHub")).click();
    await page.waitForSelector('input[aria-label="Repository name"]', { timeout: 4000 });
    const named = await page.$eval('input[aria-label="Repository name"]', (el) => el.value);
    const browsed = await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url"));
    ok("  Create it on GitHub opens the create form here, filled in from the address, not the browser", named === "brand-new" && !browsed, `name=${named} browser=${browsed}`);
    await (await button(page, "Use an address")).click();
    await page.waitForSelector('input[aria-label="Remote address"]', { timeout: 4000 });
    await (await button(page, "Add and publish")).click();
    await page.waitForFunction(() => document.body.innerText.includes("isn't empty"), { timeout: 4000 });
    ok("a repository that already has branches is not saved without the person's word", (await text(page)).includes("Publish there anyway"));
    await (await button(page, "Publish there anyway")).click();
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_add_remote").length >= 3, { timeout: 4000 });
    const adds = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_add_remote").map((c) => c.args));
    ok("  Publish there anyway sends the person's word, for the same address", adds.length === 3 && adds[2].allowExisting === true && adds[2].url === "git@github.com:me/brand-new.git" && adds[0].allowExisting === false, JSON.stringify(adds));
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").length >= 1, { timeout: 4000 });
    const last = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").at(-1).args);
    ok("  once saved, the branch is published", last.setUpstream === true, JSON.stringify(last));
    await page.close();
  }
  {
    // A page behind the folder: it shows a remote, the push is refused as no-remote.
    const noRemote = { ok: false, headline: "This repository isn't on a server yet.", detail: "", refusal: { code: "no-remote", message: "This repository isn't on a server yet: it has no remote to push to. Add one (the address of an empty repository) and publish there." } };
    const page = await open(SCENARIOS.unpublished, { pushResult: noRemote, publishContext: { accounts: [{ account: "gh:me", login: "me", source: "GitHub CLI" }], suggested: "gh:me", push_login: "me", target: { kind: "add", remote: "origin", url: null, repo: null }, default_name: "gitswitch", branch: "main", blocked: null } });
    await (await button(page, "Publish branch")).click();
    await page.waitForFunction(() => document.body.innerText.includes("isn't on a server yet"), { timeout: 4000 });
    const s = await text(page);
    ok("a no-remote refusal offers to create it on GitHub, or an address", s.includes("Create it on GitHub") && s.includes("Use an address"));
    await (await button(page, "Use an address")).click();
    const addressTab = await page.waitForSelector('input[aria-label="Remote address"]', { timeout: 4000 }).then(() => true, () => false);
    ok("  Use an address opens the dialog on the address tab", addressTab);
    await page.close();
  }
  {
    // A push that found no repository at an address nothing was ever fetched from or pushed to.
    const guidance = "There's no repository me/gitswitch on GitHub: the SSH key id_me signs in as me, who would see it even if it were private. If it's new, create it on GitHub (empty: no README, licence or .gitignore), then try again; otherwise the address is wrong, or the repository was deleted.";
    const failed = {
      ok: false,
      headline: "GitHub has no repository at this address.",
      detail: guidance,
      advice: { headline: "GitHub has no repository at this address.", guidance, action: "change-remote", link: "https://github.com/new?owner=me&name=gitswitch&visibility=private", remote: "origin", git_said: "ERROR: Repository not found." },
    };
    const page = await open(SCENARIOS.unpublished, { pushResult: failed });
    await (await button(page, "Publish branch")).click();
    await page.waitForFunction(() => document.body.innerText.includes("GitHub has no repository at this address"), { timeout: 4000 });
    const s = await text(page);
    ok("a push that found no repository offers to create it and to correct the address", s.includes("Create it on GitHub") && s.includes("Change the address"));
    await (await button(page, "Change the address")).click();
    await page.waitForSelector('input[aria-label="Remote address"]', { timeout: 4000 });
    const prefilled = await page.$eval('input[aria-label="Remote address"]', (el) => el.value);
    ok("  the dialog starts from the remote's current address", prefilled === "git@github.com:me/gitswitch.git", prefilled);
    await page.click('input[aria-label="Remote address"]', { clickCount: 3 });
    await page.keyboard.type("git@github.com:me/gitswitch-app.git");
    await (await button(page, "Change and publish")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_change_remote"), { timeout: 4000 });
    const change = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_change_remote").args);
    ok("  Change and publish names the remote and the address it replaces", change.remote === "origin" && change.from === "git@github.com:me/gitswitch.git" && change.url === "git@github.com:me/gitswitch-app.git" && change.allowExisting === false, JSON.stringify(change));
    const published = await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").length >= 2, { timeout: 4000 }).then(() => true, () => false);
    ok("  then publishes", published);
    await page.close();
  }
  {
    // The create form, end to end: what it starts from, what it sends, then the publish.
    const page = await open(SCENARIOS.noRemote, { createDelay: 300 });
    await (await button(page, "Publish branch")).click();
    await page.waitForSelector('input[aria-label="Repository name"]', { timeout: 4000 });
    await page.waitForFunction(() => !document.body.innerText.includes("Loading…"), { timeout: 4000 });
    const named = await page.$eval('input[aria-label="Repository name"]', (el) => el.value);
    const privateBox = await page.$eval('input[name="visibility"][aria-label^="Private"]', (el) => el.checked);
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/publish-create.png` });
    const s = await text(page);
    ok("Create on GitHub starts from the folder's account, you as owner, the folder's name, and private", named === "gitswitch" && privateBox && s.includes("me") && s.includes("Creates me/gitswitch on GitHub as a private repository, then publishes main to it"), `name=${named} private=${privateBox}`);
    ok("  a modal dialog named by its title, Publish this repository, with its tabs", modalOk(await modalA11y(page), "Publish this repository") && !!(await page.$('[role="tablist"][aria-label="Where to publish"]')), JSON.stringify(await modalA11y(page)));
    await page.click('input[aria-label="Repository name"]', { clickCount: 3 });
    await page.keyboard.type("Subtitle Maker!");
    ok("  a name GitHub would rewrite shows what it will be", (await text(page)).includes("Will be created as Subtitle-Maker"));
    await page.type('input[aria-label="Description"]', "Makes subtitles");
    const go = await button(page, "Create and publish");
    await go.click();
    await go.click().catch(() => {});
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").length >= 1, { timeout: 4000 });
    const creates = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_create_github_repo").map((c) => c.args));
    ok("  a double click asks GitHub once", creates.length === 1, `creates=${creates.length}`);
    const c = creates[0] || {};
    ok("  it sends the account, owner, name, description, private and where to connect it", c.account === "gh:me" && c.owner === "me" && c.name === "Subtitle-Maker" && c.description === "Makes subtitles" && c.private === true && JSON.stringify(c.target) === '{"kind":"add"}', JSON.stringify(c));
    const last = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").at(-1).args);
    ok("  then the branch is published", last.setUpstream === true, JSON.stringify(last));
    ok("  and it says what was created", (await text(page)).includes("Created me/Subtitle-Maker on GitHub (private)"));
    await page.close();
  }
  {
    // A failed push to a repository that doesn't exist: created here, filled in from the remote, never the browser.
    const guidance = "There's no repository me/gitswitch on GitHub: the SSH key id_me signs in as me, who would see it even if it were private.";
    const failed = {
      ok: false,
      headline: "GitHub has no repository at this address.",
      detail: guidance,
      advice: { headline: "GitHub has no repository at this address.", guidance, action: "change-remote", link: "https://github.com/new?owner=me&name=gitswitch&visibility=private", remote: "origin", repo: "me/gitswitch", git_said: "ERROR: Repository not found." },
    };
    const page = await open(SCENARIOS.unpublished, { pushResult: failed });
    await (await button(page, "Publish branch")).click();
    await page.waitForFunction(() => document.body.innerText.includes("GitHub has no repository at this address"), { timeout: 4000 });
    await (await button(page, "Create it on GitHub")).click();
    await page.waitForSelector('input[aria-label="Repository name"]', { timeout: 4000 });
    const named = await page.$eval('input[aria-label="Repository name"]', (el) => el.value);
    const browsed = await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url"));
    ok("after a failed push, Create it on GitHub opens the form here, filled in from the remote", named === "gitswitch" && !browsed, `name=${named} browser=${browsed}`);
    await page.waitForFunction(() => !document.body.innerText.includes("Loading…"), { timeout: 4000 });
    await (await button(page, "Create and publish")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 });
    const c = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_github_repo").args);
    ok("  and connects it in place of the address the push found nothing at", JSON.stringify(c.target) === JSON.stringify({ kind: "change", remote: "origin", from: "git@github.com:me/gitswitch.git" }), JSON.stringify(c.target));
    await page.close();
  }
  {
    // No GitHub account in GitSwitch: say so, and where to sign in.
    const page = await open(SCENARIOS.noRemote, { publishContext: { accounts: [], suggested: null, push_login: null, target: { kind: "add", remote: "origin", url: null, repo: null }, default_name: "gitswitch", branch: "main", blocked: null } });
    await (await button(page, "Publish branch")).click();
    await page.waitForFunction(() => document.body.innerText.includes("no GitHub account"), { timeout: 4000 });
    const s = await text(page);
    ok(
      "with no GitHub account, the create tab says so and offers the GitHub Auth page (named as the sidebar names it) and an address",
      s.includes("Sign in on the GitHub Auth page") && !!(await button(page, "Go to GitHub Auth")) && !s.includes("the GitHub page") && s.includes("Use an address")
    );
    await page.close();
  }
  {
    // The folder pushes as another account than the one picked: warned before anything is created.
    const page = await open(SCENARIOS.noRemote, { publishContext: { accounts: [{ account: "gh:me", login: "me", source: "GitHub CLI" }], suggested: null, push_login: "work-me", target: { kind: "add", remote: "origin", url: null, repo: null }, default_name: "gitswitch", branch: "main", blocked: null } });
    await (await button(page, "Publish branch")).click();
    await page.waitForSelector('input[aria-label="Repository name"]', { timeout: 4000 });
    await page.waitForFunction(() => document.body.innerText.includes("This folder pushes as @work-me"), { timeout: 4000 }).catch(() => {});
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/publish-mismatch.png` });
    ok("an owner the folder doesn't push as is warned about", (await text(page)).includes("This folder pushes as @work-me, and a repository under @me won't accept its pushes"));
    await page.close();
  }
  const createReady = (page, ms) =>
    page
      .waitForFunction(
        () => {
          const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Create and publish");
          return !!b && !b.disabled;
        },
        { timeout: ms }
      )
      .then(
        () => true,
        () => false
      );
  {
    // GitHub slow to list the organizations, the folder slow to read: the form is usable at once all the same.
    const page = await open(SCENARIOS.noRemote, { ownersDelay: 5000, contextDelay: 5000 });
    const t0 = Date.now();
    await (await button(page, "Publish branch")).click();
    const ready = await createReady(page, 1500);
    const took = Date.now() - t0;
    ok("Publish's form is usable at once though GitHub takes 5 s to list the organizations", ready && took < 1500, `ready=${ready} after ${took} ms`);
    const s = await text(page);
    ok("  it says the organizations are still being listed", s.includes("Listing your organizations"));
    const ctx = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "github_publish_context").length);
    ok("  with no remote on the page, the folder isn't read again before Create (the create command checks)", ctx === 0, `context reads=${ctx}`);
    await (await button(page, "Create and publish")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 });
    const c = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_github_repo").args);
    ok("  Create goes ahead under the account itself, origin to be added", c.owner === "me" && c.account === "gh:me" && JSON.stringify(c.target) === '{"kind":"add"}', JSON.stringify(c));
    await page.close();
  }
  {
    // Public, chosen on purpose: said plainly, with what it shows.
    const page = await open(SCENARIOS.noRemote);
    await (await button(page, "Publish branch")).click();
    await createReady(page, 4000);
    await page.evaluate(() => document.querySelector('input[name="visibility"][aria-label^="Public"]').closest("label").click());
    await sleep(100);
    const s = await text(page);
    ok("Public says who can see it and warns about the whole history", s.includes("Anyone on the internet can see it") && s.includes("Everything in this branch's history becomes visible") && s.includes("as a public repository"));
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/publish-public.png` });
    await (await button(page, "Create and publish")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 });
    const c = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_github_repo").args);
    ok("  and creates it public", c.private === false, JSON.stringify(c));
    await page.close();
  }
  {
    // Accounts read late (a moment): drawn at once, Create waits for an account.
    const page = await open(SCENARIOS.noRemote, { accountsDelay: 1200 });
    await (await button(page, "Publish branch")).click();
    await page.waitForSelector('input[aria-label="Repository name"]', { timeout: 1000 });
    const early = await buttonState(page, "Create and publish");
    ok("the form is drawn before the accounts are read, Create waiting for one", early && early.disabled && (await text(page)).includes("Reading this folder's accounts"), JSON.stringify(early));
    ok("  then Create is ready", await createReady(page, 3000));
    await page.close();
  }
  {
    // The folder's key turns out to sign in as the other account: the form follows until the person picks.
    const two = { accounts: [{ account: "gh:me", login: "me", source: "GitHub CLI" }, { account: "gh:work-me", login: "work-me", source: "GitHub CLI" }], suggested: null, push_login: null, target: { kind: "add", remote: "origin", url: null, repo: null }, default_name: "gitswitch", branch: "main", blocked: null };
    const page = await open(SCENARIOS.noRemote, { publishContext: two, pushLoginPending: true, pushLoginLater: "work-me", pushLoginDelay: 700 });
    await (await button(page, "Publish branch")).click();
    await createReady(page, 3000);
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "github_publish_push_login"), { timeout: 3000 });
    await sleep(1000);
    await (await button(page, "Create and publish")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 });
    const c = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_github_repo").args);
    ok("who the folder's key signs in as, found after the form was drawn, picks the account", c.account === "gh:work-me" && c.owner === "work-me", JSON.stringify(c));
    await page.close();
  }
  {
    // Publish pressed on another tab: the dialog shows there, over the page.
    const page = await open(SCENARIOS.noRemote);
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("History"))?.click());
    await sleep(400);
    await (await button(page, "Publish branch")).click();
    const shown = await page
      .waitForFunction(
        () => {
          const i = document.querySelector('input[aria-label="Repository name"]');
          return !!i && i.getClientRects().length > 0;
        },
        { timeout: 2000 }
      )
      .then(
        () => true,
        () => false
      );
    ok("Publish pressed on the History tab shows the dialog right there", shown && (await page.evaluate(() => location.pathname)) === "/repo/history");
    await page.close();
  }
  {
    // Another folder picked while the Publish dialog is open (the page behind it can still be reached): the dialog
    // closes — it never creates or publishes for one folder with what it read for the other.
    const page = await open(SCENARIOS.noRemote);
    await (await button(page, "Publish branch")).click();
    await createReady(page, 4000);
    const before = await page.$eval('input[aria-label="Repository name"]', (el) => el.value).catch(() => null);
    const opened = await page.evaluate(() => {
      const label = [...document.querySelectorAll("label")].find((l) => l.innerText.trim() === "Repository");
      label?.parentElement.querySelector("button")?.click();
      return !!label;
    });
    await page.waitForFunction(() => [...document.querySelectorAll(".absolute.z-50 button")].some((b) => b.innerText.trim().startsWith("atlas")), { timeout: 2000 }).catch(() => null);
    const chose = await page.evaluate(() => {
      const b = [...document.querySelectorAll(".absolute.z-50 button")].find((x) => x.innerText.trim().startsWith("atlas"));
      b?.click();
      return !!b;
    });
    await page.waitForFunction(() => !document.querySelector("[data-create-mode]"), { timeout: 4000 }).catch(() => null);
    await sleep(200);
    const dialogs = await modalA11y(page);
    ok(
      "another folder picked while the Publish dialog is open: the dialog closes, nothing created — it never acts on one folder with what it read for the other",
      before === "gitswitch" && opened && chose && !(await page.$("[data-create-mode]")) && dialogs.length === 0 && (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_create_github_repo").length)) === 0,
      JSON.stringify({ before, opened, chose, dialogs })
    );
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Publish branch" && !b.disabled), { timeout: 4000 }).catch(() => null);
    await (await button(page, "Publish branch"))?.click();
    await createReady(page, 4000);
    const named = await page.$eval('input[aria-label="Repository name"]', (el) => el.value).catch(() => null);
    ok("  opened again, it is the new folder's: named atlas", named === "atlas", String(named));
    await page.close();
  }
  {
    // Before the first commit there is nothing to publish: the button says so instead of doing nothing.
    const page = await open({ ...SCENARIOS.noRemote, unborn: true, branch: "main" });
    await page.waitForFunction(() => document.body.innerText.includes("Publish branch"), { timeout: 4000 });
    const st = await buttonState(page, "Publish branch");
    ok("a disabled Publish says why: no commit yet", st && st.disabled && st.title === "Nothing to publish yet: make the first commit first", JSON.stringify(st));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Publish: GitHub lost the repository a folder pushes to — made again here under the same name, the address kept, never the browser");
  {
    const guidance = "There's no repository me/gitswitch on GitHub: the SSH key id_me signs in as me, who would see it even if it were private.";
    // A remote reached before (action null: no address to correct), under the key's own account.
    const failed = {
      ok: false,
      headline: "GitHub has no repository at this address.",
      detail: guidance,
      advice: { headline: "GitHub has no repository at this address.", guidance, action: null, link: "https://github.com/new?owner=me&name=gitswitch&visibility=private", remote: "origin", repo: "me/gitswitch", git_said: "ERROR: Repository not found." },
    };
    const reached = { accounts: [{ account: "gh:me", login: "me", source: "GitHub CLI" }], suggested: "gh:me", push_login: "me", target: { kind: "none", remote: "origin", url: "git@github.com:me/gitswitch.git", repo: "me/gitswitch" }, default_name: "gitswitch", branch: "main", blocked: null };
    // Named as the GitHub tab names it: it opens the dialog to make it again.
    const AGAIN = "Create it again on GitHub…";
    const againDialog = (page) => page.evaluate(() => document.querySelector("[data-create-mode]")?.closest("[role=dialog]")?.innerText ?? "");
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    /** Pick an account by its login in the open dialog's Account list, as a person would. */
    const pickAccount = async (page, login) => {
      await page.evaluate(() => {
        const label = [...document.querySelectorAll("[data-create-mode] span")].find((s) => s.innerText.trim() === "Account");
        label?.nextElementSibling?.querySelector(":scope > button")?.click();
      });
      await page.waitForSelector("[data-create-mode] .absolute.z-50 button", { timeout: 2000 }).catch(() => null);
      return page.evaluate((login) => {
        const b = [...document.querySelectorAll("[data-create-mode] .absolute.z-50 button")].find((x) => x.querySelector("span.truncate.flex-1")?.innerText.trim() === login);
        b?.click();
        return !!b;
      }, login);
    };
    /** What the dialog says when the account picked can't create repositories in the owner, or null. */
    const cantCreate = (page) => page.evaluate(() => document.querySelector("[data-cant-create-here] p")?.innerText.trim() ?? null);
    const pushAndCreate = async (page) => {
      await (await button(page, "Push (1)")).click();
      await page.waitForFunction(() => document.body.innerText.includes("GitHub has no repository at this address"), { timeout: 4000 });
      await (await button(page, AGAIN))?.click();
      await page.waitForSelector("[data-again-repo]", { timeout: 4000 }).catch(() => null);
    };
    {
      // The folder is read a moment late, so what is shown before its answer can be looked at.
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failed, publishContext: reached, contextDelay: 700 });
      await (await button(page, "Push (1)")).click();
      await page.waitForFunction(() => document.body.innerText.includes("GitHub has no repository at this address"), { timeout: 4000 });
      const s = await text(page);
      ok(
        "a push to a remote reached before that finds nothing there offers to create it again — named as the GitHub tab names it; no address to change, no browser",
        s.includes(AGAIN) && !s.includes("Change the address") && !s.includes("Create it on github.com")
      );
      await (await button(page, AGAIN))?.click();
      await page.waitForSelector("[data-again-repo]", { timeout: 4000 }).catch(() => null);
      const early = await againDialog(page);
      const earlyRepo = await page.evaluate(() => document.querySelector("[data-again-repo]")?.innerText.trim() ?? null);
      ok(
        "  while the folder's address is still being read, nothing is claimed about it: the repository, and the wait",
        early.includes("Checking this folder's address…") &&
          earlyRepo === "me/gitswitch" &&
          !(await page.$("[data-again-intro]")) &&
          !(await page.$('[data-testid="create-summary"]')) &&
          !early.includes("stays as it is"),
        `${earlyRepo} | ${early}`
      );
      await createReady(page, 4000);
      const d = await againDialog(page);
      ok(
        "  Create it again on GitHub… opens the dialog here: no tabs, no name to type, the repository fixed as the folder's address",
        !(await page.$('[role="tablist"][aria-label="Where to publish"]')) &&
          !(await page.$('input[aria-label="Repository name"]')) &&
          !d.includes("Owner") &&
          !d.includes("Use an address") &&
          !!(await page.$('[data-again-repo="me/gitswitch"]')) &&
          d.includes("this folder's address"),
        d
      );
      ok("  it is a dialog named by its title, Create it again on GitHub", modalOk(await modalA11y(page), "Create it again on GitHub"), JSON.stringify(await modalA11y(page)));
      ok(
        "  it says what happened and what it does: same name, the address kept, private, nothing else added",
        d.includes("GitHub has no repository at this folder's address any more, or @me can't see it. Create it again under the same name: this folder's address stays as it is.") &&
          d.includes("Creates me/gitswitch on GitHub again as a private repository, then publishes main to it. This folder's address stays as it is. Nothing else is added (no README, licence or .gitignore).") &&
          (await page.$eval('input[name="visibility"][aria-label^="Private"]', (el) => el.checked).catch(() => false)) &&
          d.includes("or create it on github.com") &&
          !d.includes("Publish to it"),
        d
      );
      ok(
        "  and that it is no undo: a new, empty repository — GitSwitch didn't delete it, so of restoring it only what may be true: GitHub may still keep it, not for a fork network, an organization's restored by its owners; no restore link",
        d.includes(
          "It is a new, empty repository: only this folder's commits go to it. If it was deleted by mistake, GitHub may still keep it for 90 days: restoring it brings back its issues and pull requests too (not for a fork network; an organization's is restored by its owners)."
        ) &&
          !d.includes("Restore it instead") &&
          !(await page.$("[data-again-restore]")),
        d
      );
      ok("  the folder was read for where it publishes, though the page shows a remote", (await calls(page, "github_publish_context")).length >= 1);
      if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-from-push.png` });
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
      const c = (await calls(page, "changes_create_github_repo"))[0] ?? {};
      ok(
        "  Create makes it again: me/gitswitch as @me, private, at the address origin has (kept)",
        JSON.stringify(c.target) === JSON.stringify({ kind: "again", remote: "origin", from: "git@github.com:me/gitswitch.git" }) && c.owner === "me" && c.name === "gitswitch" && c.account === "gh:me" && c.private === true,
        JSON.stringify(c)
      );
      await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").length >= 2, { timeout: 4000 }).catch(() => null);
      const pushes = await calls(page, "changes_push");
      ok("  then publishes the branch, as before", pushes.length === 2 && pushes[1].setUpstream === true, JSON.stringify(pushes));
      ok("  and says it was created again; the browser was never opened", (await text(page)).includes("Created me/gitswitch again on GitHub (private).") && (await calls(page, "plugin:opener|open_url")).length === 0);
      await page.close();
    }
    {
      // Cancelled: the focus goes back where it was. Later the dialog opens for this folder with no remote any more
      // (another folder picked, say): nothing read for the earlier opening is used.
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failed, publishContext: reached });
      await pushAndCreate(page);
      await createReady(page, 4000);
      await page.evaluate(() => document.querySelector("[data-create-cancel]")?.click());
      await page.waitForFunction(() => !document.querySelector("[data-create-mode]"), { timeout: 4000 }).catch(() => null);
      await page.waitForFunction((label) => document.activeElement?.innerText?.trim() === label, { timeout: 2000 }, AGAIN).catch(() => null);
      ok(
        "Cancel closes it with nothing created, and the focus is back on Create it again on GitHub…, the button that opened it",
        !(await page.$("[data-create-mode]")) && (await page.evaluate(() => document.activeElement?.innerText?.trim() ?? "")) === AGAIN && (await calls(page, "changes_create_github_repo")).length === 0
      );
      await page.evaluate(() => {
        window.__SCENARIO__ = { ...window.__SCENARIO__, upstream: null, ahead: 0, push: { ...window.__SCENARIO__.push, remotes: [] } };
        document.querySelector('button[title="Re-read this repository"]')?.click();
      });
      await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Publish branch" && !b.disabled), { timeout: 4000 }).catch(() => null);
      const reads = (await calls(page, "github_publish_context")).length;
      await (await button(page, "Publish branch"))?.click();
      await page.waitForSelector('input[aria-label="Repository name"]', { timeout: 4000 }).catch(() => null);
      const ready = await createReady(page, 4000);
      const d = await againDialog(page);
      const named = await page.$eval('input[aria-label="Repository name"]', (el) => el.value).catch(() => null);
      ok(
        "  a later opening for this folder, now with no remote: the usual form, its tabs, the folder's name and Create ready — nothing of the earlier opening's address",
        ready &&
          named === "gitswitch" &&
          !!(await page.$('[role="tablist"][aria-label="Where to publish"]')) &&
          !(await page.$("[data-again-repo]")) &&
          !d.includes("already publishes") &&
          !d.includes("origin") &&
          (await calls(page, "github_publish_context")).length === reads,
        d
      );
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
      const c = (await calls(page, "changes_create_github_repo"))[0] ?? {};
      ok("  and Create adds origin for it", JSON.stringify(c.target) === '{"kind":"add"}' && c.name === "gitswitch", JSON.stringify(c));
      await page.close();
    }
    {
      // Two accounts, the folder pushing as @work-me: the repository is @me's, so @me makes it again.
      const both = {
        ...reached,
        accounts: [{ account: "gh:work-me", login: "work-me", source: "GitHub CLI" }, { account: "gh:me", login: "me", source: "GitHub CLI" }],
        suggested: "gh:work-me",
        push_login: "work-me",
      };
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failed, publishContext: both });
      await pushAndCreate(page);
      await createReady(page, 4000);
      const d = await againDialog(page);
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
      const c = (await calls(page, "changes_create_github_repo"))[0] ?? {};
      ok(
        "two accounts, the folder pushing as @work-me (the suggested one): the repository is @me's, so @me makes it again, at the address origin has",
        c.account === "gh:me" && c.owner === "me" && c.name === "gitswitch" && JSON.stringify(c.target) === JSON.stringify({ kind: "again", remote: "origin", from: "git@github.com:me/gitswitch.git" }),
        JSON.stringify(c)
      );
      ok("  and it said first that @work-me needs access to it before the publish works", d.includes("This folder pushes as @work-me, but the repository is @me's: @work-me needs access to it before the publish works."), d);
      await page.close();
    }
    {
      // The folder's address names another repository by now: nothing to make again there.
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failed, publishContext: { ...reached, target: { kind: "none", remote: "origin", url: "git@github.com:me/other.git", repo: "me/other" } } });
      await pushAndCreate(page);
      await page.waitForFunction(() => document.body.innerText.includes("This folder publishes to origin"), { timeout: 4000 }).catch(() => null);
      const d = await againDialog(page);
      const st = await buttonState(page, "Create and publish");
      ok(
        "a folder whose address names another repository: says so, and the way that is left, without the form it couldn't use; Create stays greyed",
        d.includes("This folder publishes to origin (me/other), not me/gitswitch, so it can't be made again from here. To create it anyway, use the link below.") &&
          st?.disabled === true &&
          !d.includes("this folder's address stays") &&
          !d.includes("Creates me/gitswitch") &&
          !(await page.$("[data-create-mode] [data-again-repo]")) &&
          !(await page.$('[data-create-mode] input[aria-label="Description"]')) &&
          !(await page.$('[data-create-mode] input[name="visibility"]')) &&
          d.includes("Create it on github.com"),
        d
      );
      await page.waitForFunction(() => !!document.activeElement?.hasAttribute("data-create-cancel"), { timeout: 2000 }).catch(() => null);
      if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-elsewhere.png` });
      ok("  the field that had the focus went with the form: the focus is on Cancel", await page.evaluate(() => !!document.activeElement?.hasAttribute("data-create-cancel")));
      await page.evaluate(() => [...document.querySelectorAll("[data-create-mode] button")].find((b) => b.innerText.trim() === "Create it on github.com")?.click());
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url"), { timeout: 2000 }).catch(() => null);
      ok(
        "  the link opens GitHub's form for me/gitswitch, private",
        JSON.stringify((await calls(page, "plugin:opener|open_url")).map((a) => a.url)) === JSON.stringify(["https://github.com/new?owner=me&name=gitswitch&visibility=private"]),
        JSON.stringify(await calls(page, "plugin:opener|open_url"))
      );
      await page.close();
    }
    {
      // The account can't create repositories in that owner, and GitSwitch has no other account.
      const failedAcme = { ...failed, advice: { ...failed.advice, link: "https://github.com/new?owner=acme&name=gitswitch&visibility=private", repo: "acme/gitswitch" } };
      const acme = { ...reached, target: { kind: "none", remote: "origin", url: "git@github.com:acme/gitswitch.git", repo: "acme/gitswitch" } };
      const onlyMe = { owners: [{ login: "me", kind: "user" }], sso_hidden: 0 };
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failedAcme, publishContext: acme, owners: onlyMe });
      await pushAndCreate(page);
      await page.waitForSelector("[data-cant-create-here]", { timeout: 4000 }).catch(() => null);
      const d = await againDialog(page);
      const st = await buttonState(page, "Create and publish");
      if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-cant-create.png` });
      ok(
        "an account that can't create repositories in that owner, and no other account: says so, and that another sign-in is the way on; Create stays greyed",
        d.includes("@me can't create repositories in acme. Sign in on the GitHub Auth page with an account that can, then come back.") &&
          !d.includes("Pick another account") &&
          (await page.$eval("[data-cant-create-here] button", (b) => b.innerText.trim()).catch(() => null)) === "Go to GitHub Auth" &&
          st?.disabled === true &&
          !!(await page.$('[data-again-repo="acme/gitswitch"]')),
        d
      );
      ok("  nothing was created", (await calls(page, "changes_create_github_repo")).length === 0);
      await page.close();
      // With another account in GitSwitch, not in acme either: "Pick another account" only while it may be.
      const two = { ...acme, accounts: [...acme.accounts, { account: "gh:work-me", login: "work-me", source: "GitHub CLI" }] };
      const workMeAlone = { owners: [{ login: "work-me", kind: "user" }], sso_hidden: 0 };
      const other = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failedAcme, publishContext: two, owners: onlyMe, ownersBy: { "gh:work-me": workMeAlone } });
      await pushAndCreate(other);
      await other.waitForSelector("[data-cant-create-here]", { timeout: 4000 }).catch(() => null);
      const d2 = await againDialog(other);
      ok(
        "  with another account in GitSwitch whose organizations aren't read yet (it may be in acme), it says to pick another account (no sign-in button)",
        d2.includes("@me can't create repositories in acme. Pick another account.") && !(await other.$("[data-cant-create-here] button")),
        d2
      );
      const pickedWork = await pickAccount(other, "work-me");
      await other.waitForFunction(() => (document.querySelector("[data-cant-create-here] p")?.innerText ?? "").includes("@work-me"), { timeout: 4000 }).catch(() => null);
      const d3 = await cantCreate(other);
      if (process.env.UI_SHOTS) await other.screenshot({ path: `${process.env.UI_SHOTS}/again-cant-create-no-other.png` });
      ok(
        "  @work-me picked and read, not in acme either: no account left that may create it there — the sign-in sentence and Go to GitHub Auth, not “Pick another account”; Create stays greyed",
        pickedWork &&
          JSON.stringify((await calls(other, "github_owners")).map((a) => a.account)) === JSON.stringify(["gh:me", "gh:work-me"]) &&
          d3 === "@work-me can't create repositories in acme. Sign in on the GitHub Auth page with an account that can, then come back." &&
          (await other.$eval("[data-cant-create-here] button", (b) => b.innerText.trim()).catch(() => null)) === "Go to GitHub Auth" &&
          (await buttonState(other, "Create and publish"))?.disabled === true,
        JSON.stringify({ pickedWork, d3, owners: await calls(other, "github_owners") })
      );
      await pickAccount(other, "me");
      await other.waitForFunction(() => (document.querySelector("[data-cant-create-here] p")?.innerText ?? "").includes("@me"), { timeout: 4000 }).catch(() => null);
      const d4 = await cantCreate(other);
      ok(
        "  back to @me: @work-me is known not to be in acme, so the sign-in sentence and Go to GitHub Auth again — no account to point at",
        d4 === "@me can't create repositories in acme. Sign in on the GitHub Auth page with an account that can, then come back." &&
          (await other.$eval("[data-cant-create-here] button", (b) => b.innerText.trim()).catch(() => null)) === "Go to GitHub Auth" &&
          (await calls(other, "changes_create_github_repo")).length === 0,
        String(d4)
      );
      await other.close();
      // The other account is in acme: once read, it is the way on — and it makes it.
      const workMeInAcme = { owners: [{ login: "work-me", kind: "user" }, { login: "acme", kind: "org" }], sso_hidden: 0 };
      const member = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failedAcme, publishContext: two, owners: onlyMe, ownersBy: { "gh:work-me": workMeInAcme } });
      await pushAndCreate(member);
      await member.waitForSelector("[data-cant-create-here]", { timeout: 4000 }).catch(() => null);
      await pickAccount(member, "work-me");
      const readyAsWork = await createReady(member, 4000);
      const asWork = { cant: await cantCreate(member), create: await buttonState(member, "Create and publish") };
      await pickAccount(member, "me");
      await member.waitForSelector("[data-cant-create-here]", { timeout: 4000 }).catch(() => null);
      const d5 = await cantCreate(member);
      ok(
        "  another account known to be in acme: picked, Create is ready; back on @me, “Pick another account” points at it (no sign-in button)",
        readyAsWork &&
          asWork.cant === null &&
          d5 === "@me can't create repositories in acme. Pick another account." &&
          !(await member.$("[data-cant-create-here] button")),
        JSON.stringify({ asWork, d5 })
      );
      await pickAccount(member, "work-me");
      await createReady(member, 4000);
      await (await button(member, "Create and publish"))?.click();
      await member.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
      const madeAs = (await calls(member, "changes_create_github_repo"))[0] ?? {};
      ok(
        "    and picking it makes acme/gitswitch again as @work-me, at the address origin has",
        madeAs.account === "gh:work-me" && madeAs.owner === "acme" && madeAs.name === "gitswitch" && JSON.stringify(madeAs.target) === JSON.stringify({ kind: "again", remote: "origin", from: "git@github.com:acme/gitswitch.git" }),
        JSON.stringify(madeAs)
      );
      await member.close();
    }
    {
      // GitHub lists @me's organizations without acme, but hides one behind single sign-on: acme may be that one, so it
      // is not called an owner @me can't create in. GitHub decides when it is created: Create isn't greyed for it.
      const failedAcme = { ...failed, advice: { ...failed.advice, link: "https://github.com/new?owner=acme&name=gitswitch&visibility=private", repo: "acme/gitswitch" } };
      const acme = { ...reached, target: { kind: "none", remote: "origin", url: "git@github.com:acme/gitswitch.git", repo: "acme/gitswitch" } };
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failedAcme, publishContext: acme, owners: { owners: [{ login: "me", kind: "user" }], sso_hidden: 1 } });
      await pushAndCreate(page);
      const ready = await createReady(page, 4000);
      await page.waitForSelector("[data-sso-maybe]", { timeout: 2000 }).catch(() => null);
      const d = await againDialog(page);
      const sso = await page.evaluate(() => document.querySelector("[data-sso-maybe]")?.innerText.trim() ?? null);
      if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-sso-maybe.png` });
      ok(
        "an organization GitHub may be hiding behind single sign-on: no “can't create repositories in acme” — a line saying acme may be one of those, GitHub decides — and Create is not greyed for it",
        ready &&
          !(await page.$("[data-cant-create-here]")) &&
          sso === "acme isn't among @me's organizations as GitHub lists them, but it may be one of those hidden by single sign-on: GitHub says whether @me can create it there when you create it." &&
          d.includes("1 organization is hidden: this login isn't authorized for its single sign-on.") &&
          !d.includes("can't create repositories in acme"),
        JSON.stringify({ ready, sso, d })
      );
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
      const c = (await calls(page, "changes_create_github_repo"))[0] ?? {};
      ok(
        "  Create asks GitHub to make acme/gitswitch again as @me, at the address origin has: GitHub says whether it can",
        c.account === "gh:me" && c.owner === "acme" && c.name === "gitswitch" && JSON.stringify(c.target) === JSON.stringify({ kind: "again", remote: "origin", from: "git@github.com:acme/gitswitch.git" }),
        JSON.stringify(c)
      );
      await page.close();
    }
    {
      // GitHub still has it after all (the folder's account can't reach it): the backend refuses; nothing is created.
      const still = "me/gitswitch is still on GitHub, so nothing was created. The account this folder pushes with can't reach it: ask for access to it, or check this folder's profile.";
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failed, publishContext: reached, createError: still });
      await pushAndCreate(page);
      await createReady(page, 4000);
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => !!document.querySelector("[data-create-mode] p[role=alert]"), { timeout: 4000 }).catch(() => null);
      await createReady(page, 2000);
      const d = await againDialog(page);
      const alerts = await page.evaluate(() => [...document.querySelectorAll("[data-create-mode] [role=alert]")].map((a) => a.innerText.trim()));
      ok(
        "GitHub still has it: the backend's words in the dialog, which stays open with Create ready again — no Publish to it, nothing pushed, no browser",
        alerts.includes(still) &&
          !!(await page.$("[data-create-mode]")) &&
          (await buttonState(page, "Create and publish"))?.disabled === false &&
          !d.includes("Publish to it") &&
          (await calls(page, "changes_push")).length === 1 &&
          (await calls(page, "plugin:opener|open_url")).length === 0,
        JSON.stringify({ alerts, d })
      );
      await page.close();
    }
    {
      // Made again where the address points, a name taken said in the usual words: still no "Publish to it" and no
      // tabs — the folder's address is the repository's; there is no address tab to finish it on.
      const taken = 'There\'s already a repository me/gitswitch on GitHub. Pick another name, or publish to that one with "Use an address" (only if it\'s empty).';
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failed, publishContext: reached, createError: taken });
      await pushAndCreate(page);
      await createReady(page, 4000);
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => !!document.querySelector("[data-create-mode] p[role=alert]"), { timeout: 4000 }).catch(() => null);
      const d = await againDialog(page);
      ok(
        "made again where the address points, a name taken in GitHub's usual words: still no Publish to it and no tabs, the dialog titled Create it again on GitHub",
        d.includes(taken) && !(await button(page, "Publish to it")) && !(await page.$('[role="tablist"][aria-label="Where to publish"]')) && modalOk(await modalA11y(page), "Create it again on GitHub"),
        d
      );
      await page.close();
    }
    {
      // Made again, but git can't reach it yet: created on GitHub, not published. The reason is said where the person
      // is (an error toast), and stays on the Changes tab as a red card in place of the push's "GitHub has no
      // repository" card — its Create it again on GitHub… with it: GitHub has it now. A status read (Refresh, coming
      // back to the window) leaves the card as it is. Nothing is pushed.
      const problem = "me/gitswitch was created on GitHub, but git can't reach it yet: the SSH key id_me isn't allowed to push to it. Then push again.";
      const made = { saved: "kept", full_name: "me/gitswitch", html_url: "https://github.com/me/gitswitch", private: true, renamed: false, remote: "origin", url: "git@github.com:me/gitswitch.git", problem };
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: failed, publishContext: reached, createResult: made });
      const panel = () => page.evaluate(() => document.querySelector('[role="tabpanel"][aria-label="Changes"]')?.innerText ?? "");
      /** The headlines of the Changes tab's red result cards. */
      const headlines = () => page.evaluate(() => [...document.querySelectorAll('[role="tabpanel"][aria-label="Changes"] p.text-red-100')].map((p) => p.innerText.trim()));
      const statusReads = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status").length);
      await pushAndCreate(page);
      const before = await headlines();
      await createReady(page, 4000);
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => !document.querySelector("[data-create-mode]"), { timeout: 4000 }).catch(() => null);
      await page.waitForFunction((p) => [...document.querySelectorAll('[data-toast="error"]')].some((t) => t.innerText.includes(p)), { timeout: 4000 }, problem).catch(() => null);
      await sleep(300);
      if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-problem-card.png` });
      const toastSaid = await page.evaluate((p) => [...document.querySelectorAll('[data-toast="error"]')].some((t) => t.innerText.includes(p)), problem);
      let h = await headlines();
      const p1 = await panel();
      ok(
        "made again, but git can't reach it yet: an error toast with the reason, and on the Changes tab a red card whose headline is the reason, in place of the push's “GitHub has no repository” card",
        JSON.stringify(before) === JSON.stringify(["GitHub has no repository at this address."]) && toastSaid && JSON.stringify(h) === JSON.stringify([problem]) && !p1.includes("GitHub has no repository at this address"),
        JSON.stringify({ before, toastSaid, h, panel: p1.slice(0, 500) })
      );
      ok(
        "  the earlier card's Create it again on GitHub… went with it (GitHub has the repository now), and nothing was pushed",
        !p1.includes(AGAIN) && !(await button(page, AGAIN)) && (await calls(page, "changes_push")).length === 1,
        JSON.stringify(await calls(page, "changes_push"))
      );
      await page.waitForFunction(() => !!document.activeElement?.closest?.('[role="tablist"][aria-label="Repository tabs"]'), { timeout: 2000 }).catch(() => null);
      const focusedTab = await page.evaluate(() => {
        const a = document.activeElement;
        return a?.matches('[role="tablist"][aria-label="Repository tabs"] [role="tab"][aria-selected="true"]') ? a.getAttribute("href") : (a?.outerHTML.slice(0, 120) ?? null);
      });
      ok(
        "  the button that opened the dialog went with the card: the focus is on the Changes tab, the Repository page's tab the person is on — not lost to the start of the window",
        focusedTab === "/repo/changes",
        String(focusedTab)
      );
      let reads = await statusReads();
      await page.evaluate(() => document.querySelector('button[title="Re-read this repository"]')?.click());
      await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status").length > n, { timeout: 4000 }, reads).catch(() => null);
      await sleep(300);
      h = await headlines();
      ok("  Refresh reads the folder again and leaves the card as it is", (await statusReads()) > reads && JSON.stringify(h) === JSON.stringify([problem]), JSON.stringify(h));
      // Coming back to the window: the page reads the folder again (at most every few seconds; asked until it does).
      reads = await statusReads();
      await page
        .waitForFunction(
          (n) => {
            window.dispatchEvent(new Event("focus"));
            return window.__CALLS__.filter((c) => c.cmd === "changes_repo_status").length > n;
          },
          { timeout: 7000, polling: 500 },
          reads
        )
        .catch(() => null);
      await sleep(300);
      h = await headlines();
      ok(
        "  coming back to the window reads it again too, and the card stays; still nothing pushed",
        (await statusReads()) > reads && JSON.stringify(h) === JSON.stringify([problem]) && (await calls(page, "changes_push")).length === 1,
        JSON.stringify(h)
      );
      await page.close();
    }
    {
      // The usual form, for comparison: a name taken there offers to publish to it instead.
      const taken = 'There\'s already a repository me/gitswitch on GitHub. Pick another name, or publish to that one with "Use an address" (only if it\'s empty).';
      const page = await open(SCENARIOS.noRemote, { createError: taken });
      await (await button(page, "Publish branch"))?.click();
      await createReady(page, 4000);
      await (await button(page, "Create and publish"))?.click();
      await page.waitForFunction(() => !!document.querySelector("[data-create-mode] p[role=alert]"), { timeout: 4000 }).catch(() => null);
      ok("the usual form, for comparison: a name taken there offers Publish to it", (await text(page)).includes(taken) && !!(await button(page, "Publish to it")));
      await page.close();
    }
    {
      // A push that found nothing, GitHub's form given but no repository named: GitSwitch can't tell what to make again.
      const page = await open({ ...SCENARIOS.clean, ahead: 1 }, { pushResult: { ...failed, advice: { ...failed.advice, repo: null } }, publishContext: reached });
      await (await button(page, "Push (1)")).click();
      await page.waitForFunction(() => document.body.innerText.includes("GitHub has no repository at this address"), { timeout: 4000 });
      const s = await text(page);
      ok("a push that found nothing, with no repository named: the button says it opens github.com", s.includes("Create it on github.com") && !s.includes(AGAIN));
      await (await button(page, "Create it on github.com"))?.click();
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url"), { timeout: 2000 }).catch(() => null);
      await sleep(200);
      ok(
        "  it opens exactly GitHub's form the advice gave, and no dialog",
        JSON.stringify((await calls(page, "plugin:opener|open_url")).map((a) => a.url)) === JSON.stringify(["https://github.com/new?owner=me&name=gitswitch&visibility=private"]) &&
          !(await page.$("[data-create-mode]")) &&
          (await calls(page, "github_publish_context")).length === 0,
        JSON.stringify(await calls(page, "plugin:opener|open_url"))
      );
      await page.close();
    }
  }

  // -----------------------------------------------------------------
  section("Submodules");
  {
    const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    const s = await text(page);
    ok("every gitlink is counted, not just the mapped ones", s.includes("30"));
    ok("a moved submodule states direction and size", s.includes("moved 10 commits ahead"));
    ok("  and where it sits on its own branch", s.includes("11 behind origin/main"));
    ok("a capped untracked count is shown as a floor", s.includes("2000+ untracked files"));
    ok("a clean submodule says it is up to date", s.includes("up to date with what this repo records"));
    ok("recorded and checked-out commits are both shown", s.includes("dceaf0b") && s.includes("d9b93c5"));
    ok("gitlinks with no address in .gitmodules are not called missing — no clone can download them", !s.includes("not downloaded yet") && s.includes("27 other submodule entries have no address in .gitmodules"));
    ok("  and it says git cannot fetch them", s.includes("fetch them"));
    await clickInRow(page, "trident", { text: "Show what changed" });
    await sleep(300);
    const s2 = await text(page);
    // Chrome's innerText applies CSS text-transform; that heading is uppercased.
    ok("expanding shows the commits it moved through", /commits it moved through/i.test(s2));
    ok("  with subjects and a tail count", s2.includes("Updated") && s2.includes("and 8 more"));
    await page.close();
  }
  {
    // A push refused for a submodule commit no remote has: one button pushes that submodule first and then this repository; another pushes anyway.
    const message = "trident records d9b93c5, a commit none of trident's remotes has yet — anyone fetching this push could not check it out. Push trident first, or push anyway.";
    const refusal = {
      ok: false,
      headline: message,
      detail: "",
      refusal: { code: "submodules-unpushed", message },
      unpushed_submodules: [{ path: "trident", recorded: "d9b93c5".padEnd(40, "0"), recorded_short: "d9b93c5", state: "not-on-remote", branch: "main" }],
    };
    const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER, pushResult: refusal });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    await (await button(page, "Push")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Push trident first"), { timeout: 4000 });
    const s = await text(page);
    ok("a push refused for a submodule commit no remote has names the submodule and offers to push it first", s.includes("none of trident's remotes has yet") && s.includes("Push trident first"));
    ok("  and offers to push anyway", s.includes("Push anyway"));
    await (await button(page, "Push trident first")).click();
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").length >= 3, { timeout: 4000 });
    const pushes = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").map((c) => c.args));
    ok("  Push trident first pushes the submodule, then this repository", pushes.length >= 3 && pushes[1].repoPath === "/repos/gitswitch/trident" && pushes[2].repoPath === "/repos/gitswitch" && pushes[2].allowUnpushedSubmodules === false, JSON.stringify(pushes));
    await page.waitForFunction(() => document.body.innerText.includes("Push anyway"), { timeout: 4000 });
    await (await button(page, "Push anyway")).click();
    await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "changes_push").length > n, { timeout: 4000 }, pushes.length);
    const last = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_push").at(-1).args);
    ok("  Push anyway sends the override, for this repository", last.repoPath === "/repos/gitswitch" && last.allowUnpushedSubmodules === true, JSON.stringify(last));
    await page.close();
  }
  {
    // The submodule's own refusal, chained from here, is shown as the submodule's: named, and without the repository's remedies.
    const message = "trident records d9b93c5, which none of trident's remote-tracking branches has — as far as this checkout knows. Anyone fetching this push could not check it out. Push trident first (or fetch it, if that commit was pushed from elsewhere), or push anyway.";
    const refusal = { ok: false, headline: message, detail: "", refusal: { code: "submodules-unpushed", message }, unpushed_submodules: [{ path: "trident", recorded: "d9b93c5".padEnd(40, "0"), recorded_short: "d9b93c5", state: "not-on-remote", branch: "fix" }] };
    const subRefusal = { ok: false, headline: "This branch tracks `origin/main`, which has another name. Publish it as `origin/fix` instead.", detail: "", refusal: { code: "upstream-name-differs", message: "This branch tracks `origin/main`, which has another name. Publish it as `origin/fix` instead." } };
    const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER, pushResult: refusal, subPushResult: subRefusal });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    await (await button(page, "Push")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Push trident first"), { timeout: 4000 }).catch(() => null);
    await (await button(page, "Push trident first"))?.click();
    await page.waitForFunction(() => document.body.innerText.includes("trident: This branch tracks"), { timeout: 4000 }).catch(() => null);
    const s = await text(page);
    ok("a chained submodule push that is refused is shown as the submodule's, by name", s.includes("trident: This branch tracks `origin/main`"));
    ok("  and the repository's own remedy for that code is not offered for it", (await button(page, "Publish as")) === null, JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.innerText.trim()).filter((t) => t.startsWith("Publish")))));
    await page.close();
  }
  {
    // A detached submodule cannot push: the refusal offers to start a branch in it instead, and the card opens that row's form.
    const message = "trident records d9b93c5, which none of trident's remote-tracking branches has — as far as this checkout knows. Anyone fetching this push could not check it out. Push trident first (it is detached — start a branch there first), or push anyway.";
    const refusal = { ok: false, headline: message, detail: "", refusal: { code: "submodules-unpushed", message }, unpushed_submodules: [{ path: "trident", recorded: "d9b93c5".padEnd(40, "0"), recorded_short: "d9b93c5", state: "not-on-remote", branch: null }] };
    const detached = sub({ path: "trident", name: "trident", own_branch: null, own_upstream: null, own_unpushed: 1, recorded_on_remote: false, summary: "up to date with what this repo records; detached" });
    const page = await open(SCENARIOS.submodules, { submodules: [detached], subInner: SUB_INNER, pushResult: refusal });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    await (await button(page, "Push")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Start a branch in trident first"), { timeout: 4000 }).catch(() => null);
    ok("for a detached submodule the refusal offers a branch there, not a push from it", (await button(page, "Start a branch in trident first")) !== null && (await button(page, "Push trident first")) === null);
    await (await button(page, "Start a branch in trident first"))?.click();
    await page.waitForSelector('input[aria-label="Branch name for trident"]', { timeout: 4000 }).catch(() => null);
    ok("  which opens that submodule's branch form on the card", (await page.$('input[aria-label="Branch name for trident"]')) !== null);
    await page.close();
  }
  {
    // A detached submodule offers a branch at its checkout, named by the person; a recorded commit no remote has is marked on the row.
    const detached = sub({ path: "trident", name: "trident", own_branch: null, own_upstream: null, own_unpushed: 2, recorded_on_remote: false, summary: "up to date with what this repo records; detached" });
    // The switch leaves a submodule nested in trident elsewhere: the result is trident's.
    const createBranchTree = { ...TREE_RESET_OUTCOME, op: "create-branch", dropped: [], dropped_total: 0, backup: null, stash: null, recovery: null, submodule_mismatch: ["inner"] };
    const page = await open(SCENARIOS.submodules, { submodules: [detached], subInner: SUB_INNER, createBranchTree });
    await page.waitForFunction(() => document.body.innerText.includes("Start a branch here"), { timeout: 4000 });
    const s = await text(page);
    ok("a detached submodule's row offers Start a branch here", s.includes("Start a branch here"));
    ok("  and a recorded commit no remote has is marked on the row", s.includes("recorded commit not pushed"));
    await (await button(page, "Start a branch here")).click();
    await page.waitForSelector('input[aria-label="Branch name for trident"]', { timeout: 4000 });
    await page.type('input[aria-label="Branch name for trident"]', "fix/pointer");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_branch"), { timeout: 4000 });
    const call = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_branch").args);
    ok("  Enter creates the branch at the submodule's checkout and switches to it", call.repoPath === "/repos/gitswitch/trident" && call.name === "fix/pointer" && call.from === null && call.switchTo === true, JSON.stringify(call));
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Align submodules"), { timeout: 4000 }).catch(() => null);
    await (await button(page, "Align submodules"))?.click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_submodule_align"), { timeout: 4000 }).catch(() => null);
    const al = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodule_align").at(-1)?.args ?? null);
    ok("  a submodule left elsewhere inside it is aligned there, not in the page's repository", al?.repoPath === "/repos/gitswitch/trident" && JSON.stringify(al?.paths) === '["inner"]', JSON.stringify(al));
    await page.close();
  }
  {
    // While submodules download, the strip shows git's progress: phase, share, which submodule, bytes and rate.
    // A submodule that is listed in .gitmodules and not downloaded: the one Download missing fetches.
    const missing = sub({ path: "libs/sub", name: "sub", initialised: false, actual: null, actual_short: null, own_branch: null, own_upstream: null, state: "not-initialised", summary: "not downloaded yet — Download fetches it (git submodule update --init)" });
    const page = await open(SCENARIOS.submodules, {
      submodules: [SUBMODULES[0], missing],
      subInner: SUB_INNER,
      hang: true,
      cloneProgress: { phase: "Submodules", percent: 37, done: 3, total: 8, bytes: "10.00 MiB", rate: "2.00 MiB/s", detail: "libs/sub", estimate_kb: 1258291, eta_secs: 603 },
    });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 8000 }).catch(() => null);
    await page.waitForFunction(() => document.body.innerText.includes("Download missing"), { timeout: 8000 }).catch(() => null);
    const dl = await button(page, "Download missing");
    const dlState = dl ? await dl.evaluate((e) => ({ disabled: e.disabled, text: e.innerText.trim() })) : null;
    const listed = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Submodules not downloaded yet"] li')].map((li) => li.innerText.replace(/\s+/g, " ").trim()));
    ok("the card names the submodule that is not downloaded yet", listed.length === 1 && listed[0].startsWith("libs/sub not downloaded"), JSON.stringify(listed));
    await dl?.click();
    await page.waitForFunction(() => document.body.innerText.includes("Submodules 37%"), { timeout: 8000 }).catch(() => null);
    const s = await text(page);
    ok("  (the Download button was there and enabled)", dlState !== null && dlState.disabled === false, JSON.stringify(dlState) + " | " + s.slice(s.indexOf("Submodules", s.indexOf("Submodules") + 1), s.indexOf("Submodules", s.indexOf("Submodules") + 1) + 500).replace(/\s+/g, " "));
    ok("while submodules download, the strip says which one and how far", s.includes("Downloading 1 submodule") && s.includes("Submodules 37%") && s.includes("3 of 8") && s.includes("libs/sub") && s.includes("2.00 MiB/s"), s.includes("Downloading") ? s.slice(s.indexOf("Downloading"), s.indexOf("Downloading") + 160) : "no 'Downloading' on the page: " + s.slice(0, 300).replace(/\s+/g, " "));
    ok("  with how much of the submodule's size has arrived, and how long is left at that rate", s.includes("10.00 MiB of about 1.2 GB") && s.includes("about 10 min left"), s.slice(s.indexOf("Submodules 37%"), s.indexOf("Submodules 37%") + 140));
    ok("  as a bar", await page.evaluate(() => !!document.querySelector('[aria-label="Download progress"]')));
    await page.close();
  }
  {
    // A download that was interrupted (a .git entry, nothing checked out) is not populated: it is offered for download again.
    const half = sub({ path: "half", name: "half", initialised: true, actual: null, actual_short: null, own_branch: null, own_upstream: null, state: "incomplete", summary: "its download was interrupted — nothing is checked out; Download finishes it (git submodule update --init)" });
    const page = await open(SCENARIOS.submodules, { submodules: [half, SUBMODULES[0]], subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    const s = await text(page);
    ok("an interrupted download is counted among the ones to download, not the populated", s.includes("Download missing (1)") && s.includes("1 not downloaded yet"), s.slice(s.indexOf("Submodules"), s.indexOf("Submodules") + 300).replace(/\s+/g, " "));
    ok("  and says what happened to it", s.includes("1 download interrupted — Download finishes it"), s.slice(s.indexOf("not downloaded"), s.indexOf("not downloaded") + 200).replace(/\s+/g, " "));
    const named = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Submodules not downloaded yet"] li')].map((li) => li.innerText.replace(/\s+/g, " ").trim()));
    ok("  and names it, with its own Download", named.length === 1 && named[0].startsWith("half download interrupted") && named[0].endsWith("Download"), JSON.stringify(named));
    const title = await page.evaluate(() => [...document.querySelectorAll("button[title]")].map((b) => b.title).find((t) => t.startsWith("git submodule update --init for half ")) ?? "");
    ok("  Download missing's tooltip names what it fetches", title.includes("half"), title);
    await page.close();
  }
  {
    // Inside a submodule, the Submodules tab is about THAT submodule's own submodules — the only place they can be downloaded from.
    const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    const tab = (name) =>
      page.evaluate((n) => {
        const t = [...document.querySelectorAll('[role="tab"]')].find((b) => b.innerText.trim().startsWith(n));
        if (!t) return false;
        t.click();
        return true;
      }, name);
    ok("the Submodules tab opens", await tab("Submodules"));
    await page.waitForFunction(() => document.body.innerText.includes("Work inside"), { timeout: 4000 }).catch(() => null);
    const before = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodules").map((c) => c.args.repoPath));
    ok("  at the repository it reads the repository's submodules", before.length > 0 && before.every((p) => p === "/repos/gitswitch"), JSON.stringify(before));
    const inside = await page.evaluate(() => {
      const row = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes("trident"));
      const b = row && [...row.querySelectorAll("button")].find((x) => x.innerText.trim() === "Work inside");
      if (!b) return false;
      b.click();
      return true;
    });
    ok("  Work inside scopes the page to the submodule", inside);
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 }).catch(() => null);
    ok("  and the Submodules tab opens again there", await tab("Submodules"));
    await page.waitForFunction(() => document.body.innerText.includes("Submodules of trident"), { timeout: 4000 }).catch(() => null);
    const scoped = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodules").map((c) => c.args.repoPath).at(-1));
    ok("  where it reads the submodule's own submodules and says whose they are", scoped === "/repos/gitswitch/trident", JSON.stringify(scoped));
    await page.close();
  }
  {
    // The card's rows: Record this pointer exactly where the checkout is ahead of the record.
    const lagging = sub({ path: "lagging", name: "lagging", ahead: 0, behind: 3, state: "moved", actual: "a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0", actual_short: "a0a0a0a", summary: "sits 3 commits behind what this repo records; on main" });
    const page = await open(SCENARIOS.submodules, { submodules: [...SUBMODULES, lagging], subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    const rowButtons = (path) =>
      page.evaluate((p) => {
        const row = [...document.querySelectorAll("li")].find((r) => r.innerText.includes(p));
        return row ? [...row.querySelectorAll("button")].map((b) => b.innerText.trim()) : null;
      }, path);
    ok("the card's row for a submodule ahead of the record offers Record this pointer", (await rowButtons("trident"))?.includes("Record this pointer") === true, JSON.stringify(await rowButtons("trident")));
    ok("  one behind it offers Update to, not Record", (await rowButtons("lagging"))?.includes("Update to dceaf0b") === true && !(await rowButtons("lagging"))?.includes("Record this pointer"), JSON.stringify(await rowButtons("lagging")));
    ok("  one at the record offers neither", !(await rowButtons("delivery"))?.some((b) => b.startsWith("Update to") || b === "Record this pointer"), JSON.stringify(await rowButtons("delivery")));
    const subReads = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodules").length);
    const readsBefore = await subReads();
    ok("Record this pointer on trident", await clickInRow(page, "trident", { text: "Record this pointer" }));
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_record_pointers"), { timeout: 4000 });
    const rec = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_record_pointers").at(-1).args);
    ok("  records that one path, in the repository", rec.repoPath === "/repos/gitswitch" && JSON.stringify(rec.paths) === '["trident"]', JSON.stringify(rec));
    await page.waitForFunction(() => document.body.innerText.includes("Recorded 1 submodule pointer(s)."), { timeout: 4000 });
    ok("  the result card shows the commit it made, by its message", (await text(page)).includes("Record submodule pointers: trident"));
    await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "changes_submodules").length > n, { timeout: 4000 }, readsBefore);
    ok("  and the card re-reads", (await subReads()) > readsBefore, `${readsBefore} → ${await subReads()}`);
    await page.close();
  }
  {
    // A submodule on a branch of its own with no upstream: its commits rebased onto its remote's latest.
    const own = sub({ path: "solo", name: "solo", own_branch: "mine", own_upstream: null, latest_ref: "origin/main", summary: "on mine" });
    const page = await open(SCENARIOS.submodules, { submodules: [...SUBMODULES, own], subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    ok("a submodule on a branch without that upstream offers Rebase onto <remote>/<branch>", await clickInRow(page, "solo", { text: "Rebase onto origin/main" }));
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_pull"), { timeout: 4000 }).catch(() => null);
    const pl = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_pull").at(-1)?.args ?? null);
    ok("  which rebases inside the submodule onto that branch", pl?.repoPath === "/repos/gitswitch/solo" && pl?.mode === "rebase" && pl?.source === "origin/main", JSON.stringify(pl));
    await page.close();
  }
  {
    // A checkout ahead of the record — a go-back left it there — can be put back on it.
    const lagging = sub({ path: "lagging", name: "lagging", ahead: 0, behind: 3, state: "moved", actual: "a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0", actual_short: "a0a0a0a", summary: "sits 3 commits behind what this repo records; on main" });
    const page = await open(SCENARIOS.submodules, { submodules: [...SUBMODULES, lagging], subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    const rowButtons = (path) =>
      page.evaluate((p) => {
        const row = [...document.querySelectorAll("li")].find((r) => r.innerText.includes(p));
        return row ? [...row.querySelectorAll("button")].map((b) => b.innerText.trim()) : null;
      }, path);
    ok("the card's row ahead of the record also offers Check out <recorded>", (await rowButtons("trident"))?.includes("Check out dceaf0b") === true, JSON.stringify(await rowButtons("trident")));
    ok("  one behind it offers Update to instead", !(await rowButtons("lagging"))?.some((b) => b.startsWith("Check out")), JSON.stringify(await rowButtons("lagging")));
    ok("  one at the record offers neither", !(await rowButtons("delivery"))?.some((b) => b.startsWith("Check out")), JSON.stringify(await rowButtons("delivery")));
    ok("Check out on trident", await clickInRow(page, "trident", { text: "Check out dceaf0b" }));
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_submodule_align"), { timeout: 4000 }).catch(() => null);
    const al = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodule_align").at(-1)?.args ?? null);
    ok("  checks out that one path, in the repository", al?.repoPath === "/repos/gitswitch" && JSON.stringify(al?.paths) === '["trident"]', JSON.stringify(al));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("2000+"), { timeout: 4000 });
    await clickInRow(page, "staging", { text: "Show what changed" });
    await page.waitForFunction(() => document.body.innerText.includes("Changed inside"), { timeout: 4000 });
    ok("a dirty submodule lists its own changed files", (await text(page)).includes("inside/changed.ts"));
    const readOnly = await page.evaluate(() => {
      const row = [...document.querySelectorAll("li")].find((r) => r.innerText.includes("inside/changed.ts"));
      if (!row) return "row missing";
      const titles = [...row.querySelectorAll("button")].map((b) => b.title);
      return titles.some((x) => /Stage|Discard|Unstage/.test(x)) ? "has actions" : "read-only";
    });
    ok("  and offers no staging there (that's another repository)", readOnly === "read-only", readOnly);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER });
    await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
    await clickInRow(page, "staging", { title: "Work in this submodule as its own repository" });
    await sleep(500);
    const picked = await page.evaluate(() => JSON.parse(localStorage.getItem("gitswitch:changes.repo") ?? '""'));
    ok("Open switches the page to that submodule", picked.endsWith("/staging"), picked);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Submodules tab: each row's own operations");
  {
    // One submodule whose checkout sits behind what the repository records.
    const lagging = sub({ path: "lagging", name: "lagging", ahead: 0, behind: 3, state: "moved", actual: "a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0", actual_short: "a0a0a0a", summary: "sits 3 commits behind what this repo records; on main" });
    const page = await open(SCENARIOS.submodules, { submodules: [...SUBMODULES, lagging], subInner: SUB_INNER });
    await page.waitForFunction(() => [...document.querySelectorAll('a[role="tab"]')].some((a) => a.innerText.trim().startsWith("Submodules")), { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("Submodules")).click());
    await page.waitForFunction(() => document.body.innerText.includes("populated"), { timeout: 4000 });
    const rowButtons = (path) =>
      page.evaluate((p) => {
        const row = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes(p));
        return row ? [...row.querySelectorAll("button")].map((b) => b.innerText.trim()) : null;
      }, path);
    const clickInTr = (path, label) =>
      page.evaluate(
        (p, t) => {
          const row = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes(p));
          const b = row && [...row.querySelectorAll("button")].find((x) => x.innerText.trim().startsWith(t));
          if (!b) return false;
          b.click();
          return true;
        },
        path,
        label
      );
    const scope = () => page.evaluate(() => JSON.parse(localStorage.getItem("gitswitch:repo.sub") ?? '""'));
    ok("every row shows the submodule's own branch and upstream", (await text(page)).includes("main → origin/main"));
    const trident = await rowButtons("trident");
    ok("a submodule behind its own upstream offers Pull inside with the count", trident?.includes("Pull inside (11)") === true, JSON.stringify(trident));
    ok("  but not Update to: its checkout is ahead of the record", !trident?.some((b) => b.startsWith("Update to")));
    ok("  nor Rebase onto: its branch already follows origin/main", !trident?.some((b) => b.startsWith("Rebase onto")), JSON.stringify(trident));
    ok("  so it offers Record this pointer instead", trident?.includes("Record this pointer") === true, JSON.stringify(trident));
    ok("  and Check out <recorded>, the way back to what the repository records", trident?.includes("Check out dceaf0b") === true, JSON.stringify(trident));
    const lag = await rowButtons("lagging");
    ok("a submodule behind the record offers Update to <recorded>", lag?.includes("Update to dceaf0b") === true, JSON.stringify(lag));
    ok("  and not Record this pointer: there is nothing ahead to record", !lag?.includes("Record this pointer"), JSON.stringify(lag));
    const delivery = await rowButtons("delivery");
    ok("a submodule at the recorded commit offers neither", !delivery?.some((b) => b.startsWith("Update to") || b === "Record this pointer"), JSON.stringify(delivery));
    const subReads = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodules").length);
    const readsBefore = await subReads();
    ok("Record this pointer on trident", await clickInTr("trident", "Record this pointer"));
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_record_pointers"), { timeout: 4000 });
    const rec = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_record_pointers").at(-1).args);
    ok("  records that one path, in the repository (never inside the submodule)", rec.repoPath === "/repos/gitswitch" && JSON.stringify(rec.paths) === '["trident"]', JSON.stringify(rec));
    await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "changes_submodules").length > n, { timeout: 4000 }, readsBefore);
    ok("  then the table re-reads", (await subReads()) > readsBefore, `${readsBefore} → ${await subReads()}`);
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("Changes")).click());
    await page.waitForFunction(() => document.body.innerText.includes("Recorded 1 submodule pointer(s)."), { timeout: 4000 });
    ok("  and the result card on Changes shows the commit it made, by its message", (await text(page)).includes("Record submodule pointers: trident"));
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("Submodules")).click());
    await page.waitForFunction(() => document.body.innerText.includes("populated"), { timeout: 4000 });
    ok("Pull inside on trident", await clickInTr("trident", "Pull inside"));
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_pull"), { timeout: 4000 });
    const pull = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_pull").at(-1).args);
    ok("  pulls inside the submodule, on its own branch", pull.repoPath === "/repos/gitswitch/trident", JSON.stringify(pull));
    ok("  with the page's LFS option — the parent's own use of LFS does not decide it", pull.withLfs === true, JSON.stringify(pull));
    ok("  and the scope stays the repository", (await scope()) === "");
    ok("Update to on lagging", await clickInTr("lagging", "Update to"));
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_submodule_update"), { timeout: 4000 });
    const upd = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodule_update").at(-1).args);
    ok("  asks for that one path only, in the repository", upd.repoPath === "/repos/gitswitch" && JSON.stringify(upd.paths) === '["lagging"]', JSON.stringify(upd));
    // The row's buttons are disabled while the update above settles.
    await page.waitForFunction(() => {
      const row = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes("trident"));
      const b = row && [...row.querySelectorAll("button")].find((x) => x.innerText.trim() === "Check out dceaf0b");
      return !!b && !b.disabled;
    }, { timeout: 4000 }).catch(() => null);
    ok("Check out on trident", await clickInTr("trident", "Check out dceaf0b"));
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_submodule_align"), { timeout: 4000 }).catch(() => null);
    const al = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodule_align").at(-1)?.args ?? null);
    ok("  checks out that one path, in the repository (never inside the submodule)", al?.repoPath === "/repos/gitswitch" && JSON.stringify(al?.paths) === '["trident"]', JSON.stringify(al));
    await page.waitForFunction(() => ![...document.querySelectorAll("button")].some((b) => b.disabled && b.innerText.trim() === "Work inside"), { timeout: 4000 }).catch(() => null);
    ok("Work inside on delivery", await clickInTr("delivery", "Work inside"));
    await sleep(400);
    ok("  makes it the scope and opens Changes", (await scope()) === "delivery" && (await page.evaluate(() => location.pathname)) === "/repo/changes", `${await scope()} ${await page.evaluate(() => location.pathname)}`);
    // With a submodule as the scope, the tab still previews the repository — and the drawer stays.
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("Submodules")).click());
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Preview update" && b.closest("span.ml-auto")), { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Preview update" && b.closest("span.ml-auto")).click());
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_sync_plan"), { timeout: 4000 });
    await sleep(500);
    const dlg = await page.$('[role="dialog"][aria-label="Update"]');
    const planned = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_sync_plan").map((c) => c.args.repoPath));
    ok("Preview update from the tab, with a submodule as the scope, opens the drawer and keeps it open", dlg !== null);
    ok("  for the repository itself, the scope dropped", (await scope()) === "" && planned.length === 1 && planned[0] === "/repos/gitswitch", JSON.stringify(planned));
    // The drawer belongs to that repository: another scope takes it down.
    await page.evaluate(() => {
      const row = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes("delivery"));
      [...row.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("Work inside")).click();
    });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("gitswitch:repo.sub") ?? '""') === "delivery", { timeout: 4000 });
    await sleep(300);
    ok("  and moving to another scope closes it", (await page.$('[role="dialog"][aria-label="Update"]')) === null);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Picking a repository from a long list");
  {
    const many = Array.from({ length: 30 }, (_, i) => ({
      path: `/repos/bulk-${i}`,
      name: i === 7 ? "atlas-staging" : `project-${i}`,
      profile_id: "p1",
      profile_name: "Kirmada",
      profile_email: "me@personal.test",
    }));
    const page = await open(SCENARIOS.clean, { repos: [...REPOS, ...many] });
    await page.waitForFunction(() => document.body.innerText.includes("Repository"), { timeout: 4000 });
    // Open the Repository picker: the second combobox in the header.
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll("label")];
      const repoLabel = labels.find((l) => l.innerText.trim() === "Repository");
      repoLabel.parentElement.querySelector("button").click();
    });
    await page.waitForFunction(() => !!document.querySelector('input[aria-label="Search repositories"]'), { timeout: 4000 });
    ok("the repository picker has a search box", true);
    const before = await page.evaluate(() =>
      [...document.querySelectorAll("button")].filter((b) => b.innerText.includes("project-")).length
    );
    ok("  and every repository is listed before typing", before > 20);

    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Search repositories"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(i, "staging");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sleep(200);
    const after = await page.evaluate(() => ({
      staging: [...document.querySelectorAll("button")].some((b) => b.innerText.includes("atlas-staging")),
      others: [...document.querySelectorAll("button")].filter((b) => b.innerText.includes("project-")).length,
      typed: document.querySelector('input[aria-label="Search repositories"]').value,
    }));
    ok("  typing keeps what it typed", after.typed === "staging");
    ok("  narrows the list to the match", after.staging && after.others === 0);

    // Enter picks the highlighted row, so the list works without the mouse.
    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Search repositories"]');
      i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await sleep(250);
    const chosen = await page.evaluate(() => document.body.innerText.includes("atlas-staging"));
    ok("  and Enter chooses it", chosen);
    ok("  the list closes behind it", !(await page.evaluate(() => !!document.querySelector('input[aria-label="Search repositories"]'))));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Repository"), { timeout: 4000 });
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll("label")];
      labels.find((l) => l.innerText.trim() === "Repository").parentElement.querySelector("button").click();
    });
    await page.waitForFunction(() => !!document.querySelector('input[aria-label="Search repositories"]'), { timeout: 4000 });
    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Search repositories"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(i, "zzz-nothing");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sleep(200);
    ok("a search with no match says so rather than looking empty",
      (await text(page)).includes("Nothing matches"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Account"), { timeout: 4000 });
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll("label")];
      labels.find((l) => l.innerText.trim() === "Account").parentElement.querySelector("button").click();
    });
    await sleep(200);
    // Any search box at all, not just the repositories one: a short list
    // should be read at a glance, never typed into.
    ok("a short list like Account keeps no search box",
      !(await page.evaluate(() =>
        [...document.querySelectorAll("input")].some((i) =>
          (i.getAttribute("aria-label") || "").startsWith("Search")
        )
      )));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Every long dropdown searches and loads as it scrolls");
  {
    // The Account picker never asks for a search box: it gets one once the
    // list is long enough to need one. The page derives accounts from the
    // repositories, so distinct profiles are what make that list long.
    const manyAccountRepos = Array.from({ length: 20 }, (_, i) => ({
      path: `/repos/team-${i}`,
      name: `team-repo-${i}`,
      profile_id: `acct-${i}`,
      profile_name: i === 12 ? "Acme" : `Team ${i}`,
      profile_email: `me${i}@x.test`,
    }));
    const page = await open(SCENARIOS.clean, { repos: [...REPOS, ...manyAccountRepos] });
    await page.waitForFunction(() => document.body.innerText.includes("Account"), { timeout: 4000 });
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll("label")];
      labels.find((l) => l.innerText.trim() === "Account").parentElement.querySelector("button").click();
    });
    await page.waitForFunction(() => !!document.querySelector('input[aria-label="Search"]'), { timeout: 4000 });
    ok("a long Account list gets a search box without being asked", true);
    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Search"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(i, "acme");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sleep(200);
    const narrowed = await page.evaluate(() => ({
      acme: [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Acme"),
      teams: [...document.querySelectorAll("button")].filter((b) => b.innerText.trim().startsWith("Team ")).length,
    }));
    ok("  and searching it works, ignoring case", narrowed.acme && narrowed.teams === 0);
    await page.close();
  }
  {
    const many = Array.from({ length: 300 }, (_, i) => ({
      path: `/repos/bulk-${i}`,
      name: `project-${String(i).padStart(3, "0")}`,
      profile_id: "p1",
      profile_name: "Kirmada",
      profile_email: "me@personal.test",
    }));
    const page = await open(SCENARIOS.clean, { repos: [...REPOS, ...many] });
    await page.waitForFunction(() => document.body.innerText.includes("Repository"), { timeout: 4000 });
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll("label")];
      labels.find((l) => l.innerText.trim() === "Repository").parentElement.querySelector("button").click();
    });
    await page.waitForFunction(() => !!document.querySelector('input[aria-label="Search repositories"]'), { timeout: 4000 });
    const first = await page.evaluate(() => ({
      rows: [...document.querySelectorAll("button")].filter((b) => b.innerText.includes("project-")).length,
      note: document.body.innerText.includes("Showing 50 of 302"),
    }));
    ok("302 repositories render as a first page, not all at once", first.rows < 60);
    ok("  and it says how many are still below", first.note);

    // Scrolling to the bottom brings the next page in.
    await page.evaluate(() => {
      const list = [...document.querySelectorAll("div.max-h-64")].pop();
      list.scrollTop = list.scrollHeight;
      list.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
    await sleep(250);
    const second = await page.evaluate(() =>
      [...document.querySelectorAll("button")].filter((b) => b.innerText.includes("project-")).length
    );
    ok("  scrolling to the end loads more", second > first.rows);

    // Searching still reaches a repository far past the rendered window.
    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Search repositories"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(i, "project-287");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sleep(250);
    const found = await page.evaluate(() => ({
      hit: [...document.querySelectorAll("button")].some((b) => b.innerText.includes("project-287")),
      rows: [...document.querySelectorAll("button")].filter((b) => b.innerText.includes("project-")).length,
      note: document.body.innerText.includes("Showing 50 of"),
    }));
    ok("  searching finds one far beyond what was rendered", found.hit && found.rows === 1);
    ok("  and the list stops saying there is more below", !found.note);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("The terminal drawer answers the console's first question");
  {
    // Windows' console (ConPTY) opens with "where is the cursor?" (ESC[6n) and
    // prints nothing — no banner, no prompt — until the terminal answers, which
    // xterm does through onData. When that question came before the session id,
    // the answer had nowhere to go and the drawer stayed blank.
    const page = await open(SCENARIOS.clean, { terminalAsksCursor: true, terminalOpenDelayMs: 400 });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal")?.click());
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    await sleep(1000);
    const writes = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "terminal_write").map((c) => c.args));
    ok(
      "a question that comes before the shell's id is still answered, to that shell",
      writes.some((w) => w.id === "test-session" && /^\x1b\[\d+;\d+R$/.test(w.data)),
      JSON.stringify(writes)
    );
    await page.close();
  }

  section("The terminal drawer never outgrows the window");
  {
    // A remembered 900 px drawer (dragged tall on a big screen) in a 600 px
    // window: its header, pickers and close button were pushed above the
    // window's top edge, so it could neither be closed nor shrunk.
    const geo = (pg) =>
      pg.evaluate(() => {
        const d = document.querySelector('[aria-label="Terminal"]');
        const r = d?.getBoundingClientRect();
        const close = d?.querySelector('[aria-label="Close the terminal"]')?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), height: Math.round(r.height), closeTop: Math.round(close?.top ?? -1), win: window.innerHeight } : null;
      });
    const page = await open(SCENARIOS.clean, { storage: { "console.height": 900 } });
    await page.setViewport({ width: 1280, height: 600 });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal")?.click());
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    await sleep(300);
    let g = await geo(page);
    ok("a remembered height taller than the window is brought back inside it", !!g && g.top >= 0 && g.height <= g.win, JSON.stringify(g));
    ok("  so the close button is on screen", !!g && g.closeTop >= 0 && g.closeTop < g.win, JSON.stringify(g));
    // Dragging the handle to the very top cannot take the drawer past the window either.
    const handle = await page.$('[aria-label="Resize the terminal"]');
    const hb = await handle.boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2, 0, { steps: 5 });
    await page.mouse.move(hb.x + hb.width / 2, -50, { steps: 2 });
    await page.mouse.up();
    await sleep(200);
    g = await geo(page);
    ok("  nor can a drag to the top edge", !!g && g.top >= 0 && g.closeTop >= 0, JSON.stringify(g));
    // The window shrinks under an open drawer: it follows.
    await page.setViewport({ width: 1280, height: 450 });
    await sleep(300);
    g = await geo(page);
    ok("  and a window that shrinks under the open drawer brings it along", !!g && g.top >= 0 && g.closeTop >= 0 && g.height <= g.win, JSON.stringify(g));
    // Half / Full in the header: sized to this window, header still on screen.
    const clickLabel = (l) => page.evaluate((l) => document.querySelector(`[aria-label="${l}"]`)?.click(), l);
    await clickLabel("Full window");
    await sleep(250);
    g = await geo(page);
    ok("Full fills the window but for the page's header, with the drawer's header on screen", !!g && g.height >= g.win - 60 && g.height < g.win && g.closeTop >= 0, JSON.stringify(g));
    await clickLabel("Half the window");
    await sleep(250);
    g = await geo(page);
    ok("  Half is half of it", !!g && Math.abs(g.height - Math.floor(g.win / 2)) <= 2, JSON.stringify(g));
    // The note has its own close; the drawer's Close stays what it says.
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("What it guards"))?.click());
    await sleep(150);
    ok("What it guards opens its note", (await text(page)).includes("not a barrier"));
    await clickLabel("Close this note");
    await sleep(150);
    const t = await text(page);
    ok("  the note's own × closes the note, not the terminal", !t.includes("not a barrier") && !!(await page.$('[aria-label="Terminal"]:not(.hidden)')) && t.includes("What it guards"));
    await page.close();
  }

  section("The terminal drawer");
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    ok("the drawer is not in the page until it is asked for",
      !(await page.evaluate(() => !!document.querySelector('[aria-label="Terminal"]'))));

    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    ok("the sidebar button opens it", true);
    // xterm is code-split, so the shell starts once that chunk has arrived.
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "terminal_open"), { timeout: 8000 });
    ok("  it opens a shell for the selected repository",
      await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "terminal_open" && c.args?.repoPath === "/repos/gitswitch")));
    ok("  and asks for a size, so the shell wraps correctly",
      await page.evaluate(() => {
        const c = window.__CALLS__.find((x) => x.cmd === "terminal_open");
        return c?.args?.cols > 0 && c?.args?.rows > 0;
      }));
    ok("  it carries its own repository picker", await page.evaluate(() =>
      !!document.querySelector('[aria-label="Terminal"]')?.querySelector("button")));

    // The honest note about what the guards do and do not cover.
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.includes("What it guards")).click();
    });
    await sleep(200);
    const note = await text(page);
    ok("it says the shell uses the same account as your own terminal", note.includes("same account"));
    ok("  that git here refuses a force push and --no-verify", note.includes("force push") && note.includes("--no-verify"));
    ok("  and is honest that the guards can be stepped around", note.includes("not a barrier"));
    await page.close();
  }
  // The rows the terminal draws, the box they are drawn in, and the rows the
  // shell was last told it has. When the shell believes in more rows than are
  // drawn, a full-screen program paints below the visible edge and the last
  // lines cannot be reached — until something resizes the drawer.
  const termShape = (page) => page.evaluate(() => {
    const drawer = document.querySelector('[aria-label="Terminal"]');
    const rowsEl = drawer?.querySelector(".xterm-rows");
    const xterm = drawer?.querySelector(".xterm");
    if (!rowsEl || !xterm) return null;
    const host = xterm.parentElement.getBoundingClientRect();
    const rows = rowsEl.children.length;
    const cell = rows ? rowsEl.children[0].getBoundingClientRect().height : 0;
    const lastBottom = rows ? rowsEl.lastElementChild.getBoundingClientRect().bottom : 0;
    const sized = window.__CALLS__.filter((c) => c.cmd === "terminal_open" || c.cmd === "terminal_resize");
    const last = sized[sized.length - 1];
    return {
      rows, cell: Math.round(cell * 100) / 100, boxHeight: Math.round(host.height), lastBottom: Math.round(lastBottom), boxBottom: Math.round(host.bottom),
      windowHeight: window.innerHeight, toldRows: last?.args?.rows ?? null, toldBy: last?.cmd ?? null,
      opened: window.__CALLS__.some((c) => c.cmd === "terminal_open"),
    };
  });
  const openTerminal = async (page) => {
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"] .xterm-rows'), { timeout: 8000 });
  };
  {
    const page = await open(SCENARIOS.clean);
    await openTerminal(page);
    await sleep(1500);
    const s = await termShape(page);
    ok("every row the terminal draws is inside the drawer: the last one ends above its bottom edge",
      !!s && s.rows > 0 && s.lastBottom <= s.boxBottom + 1 && s.lastBottom <= s.windowHeight, JSON.stringify(s));
    ok("  and the box is used: one more row would not fit",
      !!s && s.cell > 0 && s.boxHeight - s.rows * s.cell < s.cell, JSON.stringify(s));
    ok("  the shell was told the same number of rows it is drawn with", !!s && s.toldRows === s.rows, JSON.stringify(s));
    // The box shrinks without the window changing: the note opens above it.
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.includes("What it guards")).click();
    });
    await sleep(900);
    const n = await termShape(page);
    ok("when the note opens above it the rows are fitted again, still inside the drawer",
      !!n && n.rows < s.rows && n.lastBottom <= n.boxBottom + 1, JSON.stringify(n));
    ok("  and the shell is told the new number", !!n && n.toldRows === n.rows && n.toldBy === "terminal_resize", JSON.stringify(n));
    await page.close();
  }
  {
    // A shell that takes a while to start: the box changes shape before the
    // session exists, so the resize has nowhere to go at that moment.
    const page = await open(SCENARIOS.clean, { terminalOpenDelayMs: 1800 });
    await openTerminal(page);
    await sleep(300);
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.includes("What it guards")).click();
    });
    await sleep(2600);
    const s = await termShape(page);
    ok("a shell that starts late is still told the rows the terminal ended up with",
      !!s && s.rows > 0 && s.toldRows === s.rows, JSON.stringify(s));
    ok("  which fit the drawer", !!s && s.lastBottom <= s.boxBottom + 1 && s.boxHeight - s.rows * s.cell < s.cell, JSON.stringify(s));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.keyboard.down("Control");
    await page.keyboard.press("`");
    await page.keyboard.up("Control");
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    ok("Ctrl+` opens it, the way every editor does", true);
    // Hidden, not unmounted: a shell must survive being closed.
    await page.keyboard.down("Control");
    await page.keyboard.press("`");
    await page.keyboard.up("Control");
    await sleep(250);
    const state = await page.evaluate(() => {
      const el = document.querySelector('[aria-label="Terminal"]');
      return { present: !!el, hidden: el ? el.className.includes("hidden") : false };
    });
    ok("  closing it hides the drawer rather than killing the shell", state.present && state.hidden);
    ok("  and the shell was not closed behind your back",
      !(await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "terminal_close"))));
    await page.close();
  }
  {
    // The drawer filters by account, the same way the Changes page does.
    const mixed = [
      { path: "/repos/work-a", name: "work-a", profile_id: "p2", profile_name: "Acme", profile_email: "me@work.test" },
      { path: "/repos/work-b", name: "work-b", profile_id: "p2", profile_name: "Acme", profile_email: "me@work.test" },
      { path: "/repos/mine-a", name: "mine-a", profile_id: "p1", profile_name: "Kirmada", profile_email: "me@personal.test" },
    ];
    const page = await open(SCENARIOS.clean, { repos: mixed });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    await sleep(400);
    const drawerText = () => page.evaluate(() => document.querySelector('[aria-label="Terminal"]').innerText);
    ok("the drawer offers an account filter", (await drawerText()).includes("All accounts"));

    // Open the account picker (the first Select inside the drawer) and choose one.
    await page.evaluate(() => {
      const drawer = document.querySelector('[aria-label="Terminal"]');
      [...drawer.querySelectorAll("button")].find((b) => b.innerText.includes("All accounts")).click();
    });
    await sleep(200);
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Acme").click();
    });
    await sleep(400);
    ok("  choosing an account narrows the repositories to it", (await drawerText()).includes("work-"));
    ok("  and the shell follows the filter rather than staying somewhere hidden",
      await page.evaluate(() =>
        window.__CALLS__.filter((c) => c.cmd === "terminal_open").slice(-1)[0]?.args?.repoPath?.includes("/repos/work-")
      ));
    await page.close();
  }
  {
    // Two or three entries are a glance; a fourth is worth typing into.
    const four = [
      ...REPOS,
      { path: "/repos/c", name: "c", profile_id: "p3", profile_name: "Third", profile_email: "c@x.test" },
    ];
    const page = await open(SCENARIOS.clean, { repos: four });
    await page.waitForFunction(() => document.body.innerText.includes("Account"), { timeout: 4000 });
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll("label")];
      labels.find((l) => l.innerText.trim() === "Account").parentElement.querySelector("button").click();
    });
    await sleep(250);
    ok("a four-entry Account list gets a search box",
      await page.evaluate(() =>
        [...document.querySelectorAll("input")].some((i) => (i.getAttribute("aria-label") || "").startsWith("Search"))
      ));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("The identity guard is switched from the commit box, on any repository");
  {
    const guardCalls = (page) => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "install_commit_guard" || c.cmd === "uninstall_commit_guard").map((c) => ({ cmd: c.cmd, ...c.args })));
    const clickText = (page, label) =>
      page.evaluate((l) => {
        const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === l);
        if (!b) return false;
        b.click();
        return true;
      }, label);
    {
      const page = await open(SCENARIOS.clean);
      await page.waitForFunction(() => document.body.innerText.includes("Committing as"), { timeout: 4000 });
      ok("a repository with no wrong commits offers the guard", await clickText(page, "Turn on guard"));
      await sleep(400);
      ok("  which installs it with the folder profile's email", JSON.stringify(await guardCalls(page)) === JSON.stringify([{ cmd: "install_commit_guard", repoPath: "/repos/gitswitch", expectedEmail: "me@personal.test" }]), JSON.stringify(await guardCalls(page)));
      await page.close();
    }
    {
      const page = await open(SCENARIOS.guardOn);
      await page.waitForFunction(() => document.body.innerText.includes("Committing as"), { timeout: 4000 });
      ok("a guarded repository says so", (await text(page)).includes("guard on"));
      ok("  and turns it off again", await clickText(page, "Turn off guard"));
      await sleep(400);
      ok("  through the app's uninstall", JSON.stringify(await guardCalls(page)) === JSON.stringify([{ cmd: "uninstall_commit_guard", repoPath: "/repos/gitswitch" }]), JSON.stringify(await guardCalls(page)));
      await page.close();
    }
    {
      const page = await open(SCENARIOS.guardStale);
      await page.waitForFunction(() => document.body.innerText.includes("Committing as"), { timeout: 4000 });
      ok("a guard that expects another email says which", (await text(page)).includes("guard expects old@personal.test"));
      await page.evaluate(() => {
        const t = document.querySelector("textarea");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
        setter.call(t, "a message");
        t.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await sleep(250);
      const commit = await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("Commit"))?.disabled);
      ok("  the commit waits for it, though the identity is right", commit === true && (await text(page)).includes("identity guard still expects old@personal.test"));
      ok("  Update guard is offered", await clickText(page, "Update guard"));
      await sleep(400);
      ok("  and rewrites it with the profile's email", JSON.stringify(await guardCalls(page)) === JSON.stringify([{ cmd: "install_commit_guard", repoPath: "/repos/gitswitch", expectedEmail: "me@personal.test" }]), JSON.stringify(await guardCalls(page)));
      await page.close();
    }
  }

  // -----------------------------------------------------------------
  section("The terminal opens where the page is");
  {
    const opens = (page) => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "terminal_open").map((c) => c.args?.repoPath));
    const closes = (page) => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "terminal_close").length);
    const waitOpens = (page, n) =>
      page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "terminal_open").length >= n, { timeout: 8000 }, n).then(() => true).catch(() => false);
    const sidebarTerminal = (page) => page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click());
    const ctrlBacktick = async (page) => {
      await page.keyboard.down("Control");
      await page.keyboard.press("`");
      await page.keyboard.up("Control");
      await sleep(300);
    };
    const pickOnPage = async (page, name) => {
      await page.evaluate(() => {
        const labels = [...document.querySelectorAll("label")];
        labels.find((l) => l.innerText.trim() === "Repository").parentElement.querySelector("button").click();
      });
      await sleep(250);
      const picked = await page.evaluate((n) => {
        const b = [...document.querySelectorAll(".absolute.z-50 button")].find((x) => x.innerText.trim().startsWith(n));
        if (!b) return false;
        b.click();
        return true;
      }, name);
      await sleep(400);
      return picked;
    };
    // The drawer's repository picker: the second Select inside the drawer.
    const drawerPicker = (page) =>
      page.evaluate(() => {
        const drawer = document.querySelector('[aria-label="Terminal"]');
        const triggers = [...drawer.querySelectorAll(".relative > button")];
        return triggers[1]?.innerText.trim() ?? null;
      });
    const openDrawerPicker = (page) =>
      page.evaluate(() => {
        const drawer = document.querySelector('[aria-label="Terminal"]');
        [...drawer.querySelectorAll(".relative > button")][1].click();
      });
    {
      const page = await open(SCENARIOS.clean);
      await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
      ok("(the page picks atlas)", await pickOnPage(page, "atlas"));
      await sidebarTerminal(page);
      await waitOpens(page, 1);
      ok("a repository picked on the page is where the sidebar's Terminal opens the shell", (await opens(page)).at(-1) === "/repos/atlas", JSON.stringify(await opens(page)));
      await ctrlBacktick(page);
      ok("(the page picks gitswitch again)", await pickOnPage(page, "gitswitch"));
      await ctrlBacktick(page);
      await waitOpens(page, 2);
      ok("  Ctrl+` follows the page the same way", (await opens(page)).at(-1) === "/repos/gitswitch", JSON.stringify(await opens(page)));
      ok("  and the shell it leaves is closed, once", (await closes(page)) === 1, String(await closes(page)));
      await page.close();
    }
    {
      // The drawer's list was read before a clone was deleted: picking that
      // clone starts no shell there — the drawer goes back to the page's
      // folder and says why.
      const gone = { path: "/repos/gone-clone", name: "gone-clone", profile_id: "p2", profile_name: "Work", profile_email: "me@work.test" };
      const page = await open(SCENARIOS.clean, { repos: [...REPOS, gone], gonePaths: [gone.path] });
      await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
      await sidebarTerminal(page);
      await waitOpens(page, 1);
      await openDrawerPicker(page);
      await sleep(250);
      await page.evaluate(() => [...document.querySelectorAll(".absolute.z-50 button")].find((x) => x.innerText.trim().startsWith("gone-clone"))?.click());
      await sleep(1200);
      const s = await text(page);
      ok("a folder deleted since the drawer listed it gets no shell", !(await opens(page)).includes(gone.path), JSON.stringify(await opens(page)));
      ok("  the drawer goes back to the page's folder, and says why", (await opens(page)).at(-1) === "/repos/gitswitch" && s.includes("gone-clone is no longer on this computer"), JSON.stringify(await opens(page)));
      await page.evaluate(() => document.querySelector('[aria-label="Close this note"]')?.click());
      await sleep(150);
      ok("  and that note can be closed, leaving the terminal open", !(await text(page)).includes("gone-clone is no longer on this computer") && (await opens(page)).at(-1) === "/repos/gitswitch");
      ok("  and no error is left on screen", !s.includes("no longer exists on disk"));
      await page.close();
    }
    {
      // A shell that could not start says so on a line of its own, not over
      // the prompt, and the message goes once a shell starts elsewhere.
      const page = await open(SCENARIOS.clean, { terminalFails: ["/repos/atlas"] });
      await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
      ok("(the page picks atlas)", await pickOnPage(page, "atlas"));
      await sidebarTerminal(page);
      await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"] [role="alert"]'), { timeout: 8000 }).catch(() => null);
      const geo = await page.evaluate(() => {
        const d = document.querySelector('[aria-label="Terminal"]');
        const alert = d?.querySelector('[role="alert"]')?.getBoundingClientRect();
        const xterm = d?.querySelector(".xterm")?.getBoundingClientRect();
        return alert && xterm ? { alertBottom: Math.round(alert.bottom), xtermTop: Math.round(xterm.top) } : null;
      });
      ok("a shell that could not start says so above the terminal, not over its first line", !!geo && geo.alertBottom <= geo.xtermTop + 1, JSON.stringify(geo));
      await openDrawerPicker(page);
      await sleep(250);
      await page.evaluate(() => [...document.querySelectorAll(".absolute.z-50 button")].find((x) => x.innerText.trim().startsWith("gitswitch"))?.click());
      await waitOpens(page, 2);
      await sleep(500);
      ok("  and the message goes once a shell starts in another folder", !(await page.evaluate(() => !!document.querySelector('[aria-label="Terminal"] [role="alert"]'))));
      await page.close();
    }
    {
      // The page itself remembered the deleted clone: it moves to a
      // repository that is there, and so does the terminal.
      const page = await open(SCENARIOS.clean, { storage: { "repo.path": "/repos/gone-clone", "changes.repo": "/repos/gone-clone", "console.repo": "/repos/gone-clone" }, gonePaths: ["/repos/gone-clone"] });
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("gitswitch:repo.path") ?? '""') !== "/repos/gone-clone", { timeout: 6000 }).catch(() => null);
      const now = await page.evaluate(() => JSON.parse(localStorage.getItem("gitswitch:repo.path") ?? '""'));
      ok("a remembered repository deleted since gives way to one that is there", now === "/repos/gitswitch", now);
      await sidebarTerminal(page);
      await waitOpens(page, 1);
      await sleep(400);
      ok("  and the terminal opens there, never in the deleted folder", !(await opens(page)).includes("/repos/gone-clone") && (await opens(page)).at(-1) === "/repos/gitswitch", JSON.stringify(await opens(page)));
      await page.close();
    }
    {
      const page = await open(SCENARIOS.clean, { storage: { "console.repo": "/repos/atlas" } });
      await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
      await sidebarTerminal(page);
      await waitOpens(page, 1);
      ok("a repository the drawer remembers from an earlier run does not win over the page's", (await opens(page))[0] === "/repos/gitswitch", JSON.stringify(await opens(page)));
      await page.close();
    }
    {
      const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER });
      await page.waitForFunction(() => document.body.innerText.includes("Submodules"), { timeout: 4000 });
      await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].find((b) => b.innerText.trim().startsWith("Submodules")).click());
      await page.waitForFunction(() => [...document.querySelectorAll("tr button")].some((b) => b.innerText.trim().startsWith("Work inside")), { timeout: 4000 });
      await page.evaluate(() => {
        const row = [...document.querySelectorAll("tr")].find((r) => r.innerText.includes("delivery"));
        [...row.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("Work inside")).click();
      });
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("gitswitch:repo.sub") ?? '""') === "delivery", { timeout: 4000 });
      await sidebarTerminal(page);
      await waitOpens(page, 1);
      await sleep(600);
      ok("inside a submodule the shell opens in the submodule", (await opens(page)).at(-1) === "/repos/gitswitch/delivery", JSON.stringify(await opens(page)));
      ok("  is not swapped for another repository afterwards", (await opens(page)).length === 1, JSON.stringify(await opens(page)));
      const label = await drawerPicker(page);
      ok("  and the drawer's picker names it", (label ?? "").includes("delivery"), label);
      await page.close();
    }
    {
      const page = await open(SCENARIOS.submodules, {
        submodules: SUBMODULES,
        subInner: SUB_INNER,
        storage: { "repo.path": "/repos/gitswitch", "repo.sub": "delivery", "changes.repo": "/repos/gitswitch/delivery" },
      });
      await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
      await sidebarTerminal(page);
      await waitOpens(page, 1);
      await sleep(600);
      ok("  also when the page starts inside it", JSON.stringify(await opens(page)) === JSON.stringify(["/repos/gitswitch/delivery"]), JSON.stringify(await opens(page)));
      await page.close();
    }
    {
      const page = await open(SCENARIOS.clean);
      await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
      await ctrlBacktick(page);
      await waitOpens(page, 1);
      await ctrlBacktick(page);
      await page.evaluate((fresh) => { window.__REPOS__ = fresh; }, [
        ...REPOS,
        { path: "/repos/fresh", name: "fresh", profile_id: "p1", profile_name: "Kirmada", profile_email: "me@personal.test" },
      ]);
      await ctrlBacktick(page);
      await sleep(400);
      await openDrawerPicker(page);
      await sleep(250);
      const listed = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Terminal"] .absolute.z-50 button')].map((b) => b.innerText.trim()));
      ok("a repository cloned since the drawer was last open is in its picker", listed.some((l) => l.startsWith("fresh")), JSON.stringify(listed));
      // Pick atlas inside the drawer: the shell moves there.
      await page.evaluate(() => [...document.querySelectorAll('[aria-label="Terminal"] .absolute.z-50 button')].find((b) => b.innerText.trim().startsWith("atlas")).click());
      await waitOpens(page, 2);
      await sleep(300);
      const [o, c] = [(await opens(page)).length, await closes(page)];
      await ctrlBacktick(page);
      await ctrlBacktick(page);
      await sleep(500);
      ok("a repository picked inside the drawer survives closing and reopening it while the page stays put",
        (await opens(page)).length === o && (await closes(page)) === c && (await opens(page)).at(-1) === "/repos/atlas", JSON.stringify(await opens(page)));
      await page.close();
    }
    {
      const page = await open(SCENARIOS.clean);
      await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
      await sidebarTerminal(page);
      await waitOpens(page, 1);
      ok("(the page picks atlas with the drawer open)", await pickOnPage(page, "atlas"));
      const clicked = await page.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Terminal here");
        if (!b) return false;
        b.click();
        return true;
      });
      await waitOpens(page, 2);
      ok("the Repository page's Terminal here points an open drawer at the page's repository", clicked && (await opens(page)).at(-1) === "/repos/atlas", JSON.stringify(await opens(page)));
      await page.close();
    }
  }

  // -----------------------------------------------------------------
  section("The drawer says whether this repository can be pushed");
  {
    const page = await open(SCENARIOS.clean, {
      pushState: { blocked: true, repo_blocked: true, reason: "Blocked for this repository (guard-rail)." },
    });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    await page.waitForFunction(
      () => document.querySelector('[aria-label="Terminal"]').innerText.includes("Guard-rail"),
      { timeout: 4000 }
    );
    ok("a guard-railed repository is named as such before you type", true);
    ok("  and it is not called Locked, which means something stronger",
      !(await page.evaluate(() => document.querySelector('[aria-label="Terminal"]').innerText.includes("Locked"))));
    ok("  the reason is there to read", await page.evaluate(() =>
      !!document.querySelector('[aria-label="Terminal"] [title*="guard-rail"], [aria-label="Terminal"] [title*="Blocked"]')));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, {
      pushState: { blocked: true, repo_blocked: true, lock: { locked: true }, reason: "Locked for this repository. Unlocking needs the administrator password." },
    });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(
      () => document.querySelector('[aria-label="Terminal"]')?.innerText.includes("Locked"),
      { timeout: 6000 }
    );
    ok("a locked repository is told apart from a guard-railed one", true);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    await sleep(700);
    const t = await page.evaluate(() => document.querySelector('[aria-label="Terminal"]').innerText);
    ok("a repository you can push to gets no badge at all", !t.includes("Guard-rail") && !t.includes("Locked"));
    // Push access changed on the page while the drawer is open: the badge follows.
    await clickSegment(page, "Guard-rail");
    const followed = await page.waitForFunction(() => document.querySelector('[aria-label="Terminal"]').innerText.includes("Guard-rail"), { timeout: 4000 }).then(() => true).catch(() => false);
    ok("  turning the guard-rail on in Push access shows it on the open drawer's badge at once", followed);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("The Activity tab: what the app itself ran");
  {
    const page = await open(SCENARIOS.clean, { consoleEntries: [
      { id: 1, at: "2026-09-30T10:00:00Z", repo: "/repos/gitswitch", argv: ["git", "-C", "/repos/gitswitch", "status", "--porcelain=v2"], exit_code: 0, duration_ms: 42, stdout: "", stderr: "", is_read: true, truncated: false },
      { id: 2, at: "2026-09-30T10:00:01Z", repo: "/repos/gitswitch", argv: ["git", "fetch", "--all"], exit_code: 0, duration_ms: 1400, stdout: "Fetching origin", stderr: "", is_read: false, truncated: false },
      { id: 3, at: "2026-09-30T10:00:02Z", repo: "/repos/gitswitch", argv: ["git", "push", "origin", "main"], exit_code: 128, duration_ms: 900, stdout: "", stderr: "fatal: refusing to push", is_read: false, truncated: false },
    ] });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    await page.evaluate(() => document.querySelector('[aria-label="Activity tab"]').click());
    await page.waitForFunction(
      () => document.querySelector('[aria-label="Terminal"]').innerText.includes("git fetch --all"),
      { timeout: 4000 }
    );
    const drawer = () => page.evaluate(() => document.querySelector('[aria-label="Terminal"]').innerText);
    let d = await drawer();
    ok("it lists what the app ran", d.includes("git fetch --all"));
    ok("  with how long it took", d.includes("1.4s"));
    ok("  and names a command that failed by its exit code", d.includes("exit 128"));
    ok("  routine reads are hidden by default, because most of it is reads",
      !d.includes("--porcelain=v2"));

    await page.evaluate(() => document.querySelector('input[aria-label="Hide routine reads"]').click());
    await sleep(250);
    d = await drawer();
    ok("  and are shown when that is turned off", d.includes("--porcelain=v2"));

    // Output is behind a disclosure: a log that dumped everything is unreadable.
    ok("output is not dumped by default", !d.includes("refusing to push"));
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('[aria-label^="Toggle git push"]')][0];
      b.click();
    });
    await sleep(250);
    ok("  and is there when a row is opened", (await drawer()).includes("refusing to push"));
    await page.close();
  }
  {
    // The one mistake that would kill a live shell.
    const page = await open(SCENARIOS.clean, { consoleEntries: [
      { id: 1, at: "2026-09-30T10:00:00Z", repo: "/repos/gitswitch", argv: ["git", "-C", "/repos/gitswitch", "status", "--porcelain=v2"], exit_code: 0, duration_ms: 42, stdout: "", stderr: "", is_read: true, truncated: false },
      { id: 2, at: "2026-09-30T10:00:01Z", repo: "/repos/gitswitch", argv: ["git", "fetch", "--all"], exit_code: 0, duration_ms: 1400, stdout: "Fetching origin", stderr: "", is_read: false, truncated: false },
      { id: 3, at: "2026-09-30T10:00:02Z", repo: "/repos/gitswitch", argv: ["git", "push", "origin", "main"], exit_code: 128, duration_ms: 900, stdout: "", stderr: "fatal: refusing to push", is_read: false, truncated: false },
    ] });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "terminal_open"), { timeout: 8000 });
    await page.evaluate(() => document.querySelector('[aria-label="Activity tab"]').click());
    await sleep(300);
    await page.evaluate(() => document.querySelector('[aria-label="Shell tab"]').click());
    await sleep(300);
    ok("switching tabs does not close the shell",
      !(await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "terminal_close"))));
    ok("  and it is still the same session, not a second one",
      (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "terminal_open").length)) === 1);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, { consoleEntries: [
      { id: 1, at: "2026-09-30T10:00:00Z", repo: "/repos/gitswitch", argv: ["git", "-C", "/repos/gitswitch", "status", "--porcelain=v2"], exit_code: 0, duration_ms: 42, stdout: "", stderr: "", is_read: true, truncated: false },
      { id: 2, at: "2026-09-30T10:00:01Z", repo: "/repos/gitswitch", argv: ["git", "fetch", "--all"], exit_code: 0, duration_ms: 1400, stdout: "Fetching origin", stderr: "", is_read: false, truncated: false },
      { id: 3, at: "2026-09-30T10:00:02Z", repo: "/repos/gitswitch", argv: ["git", "push", "origin", "main"], exit_code: 128, duration_ms: 900, stdout: "", stderr: "fatal: refusing to push", is_read: false, truncated: false },
    ] });
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Terminal").click();
    });
    await page.waitForFunction(() => !!document.querySelector('[aria-label="Terminal"]'), { timeout: 4000 });
    await page.evaluate(() => document.querySelector('[aria-label="Activity tab"]').click());
    await page.waitForFunction(
      () => document.querySelector('[aria-label="Terminal"]').innerText.includes("git fetch --all"),
      { timeout: 4000 }
    );
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Clear").click();
    });
    await sleep(300);
    ok("Clear empties the list and says what the tab is for",
      (await page.evaluate(() => document.querySelector('[aria-label="Terminal"]').innerText)).includes("Nothing yet"));
    ok("  and tells the backend to forget it too",
      await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "console_clear")));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Who would push: the account is shown before anything is sent");
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Pushes as"), { timeout: 4000 });
    const s = await text(page);
    ok("the card says which account a push would use", s.includes("Pushes as @octo-work"));
    ok("  and through which key", s.includes("key id_work"));
    ok("  with no warning when the profile does not say otherwise", !s.includes("would go as"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, {
      pushIdentity: { remote: "origin", url: "git@github.com:octo-home/x.git", via: "ssh-key", login: "octo-work", key_path: "/Users/me/.ssh/id_work", host: "github.com", account: null, expected_login: "octo-home", detail: "" },
    });
    await page.waitForFunction(() => document.body.innerText.includes("would go as"), { timeout: 4000 });
    const s = await text(page);
    ok("a push that would go as another account than the profile's is called out", s.includes("profile is @octo-home") && s.includes("would go as @octo-work"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, {
      pushIdentity: { remote: "origin", url: "https://github.com/acme/x.git", via: "https-credential", login: null, key_path: null, host: "github.com", account: null, expected_login: null, detail: "No credential is stored for github.com." },
    });
    await page.waitForFunction(() => document.body.innerText.includes("Can't tell who would push"), { timeout: 4000 });
    ok("when the account can't be told, the reason is shown", (await text(page)).includes("No credential is stored"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Git LFS: browsing the files and downloading part of them");
  {
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    // The dialog opens before its listing arrives; wait for the listing.
    await page.waitForFunction(() => document.body.innerText.includes("in total"), { timeout: 4000 });
    const s = await text(page);
    ok("the browser opens with the totals in words", s.includes("5 files · 3.0 GB in total"));
    ok("  and says how much is still to come", s.includes("4 still to download (3.0 GB)"));
    ok("  folders are listed with what they would cost", s.includes("3 of 3 to download"));
    ok("  a file shows its own size", s.includes("1.0 MB"));
    ok("  and whether it is already here", s.includes("to download"));
    ok("  a downloaded-but-unwritten file is named as such", s.includes("downloaded, not written out"));
    ok("  Download selected starts disabled", await (await button(page, "Download selected")).evaluate((b) => b.disabled));

    // Pick one folder: the payload must be the folder, not its files.
    await page.evaluate(() => {
      const cb = document.querySelector('input[aria-label="Select folder media/video"]');
      cb.click();
    });
    await sleep(150);
    ok("selecting a folder counts its files and their weight",
      (await text(page)).includes("2 selected · 2 to download (3.0 GB)"));
    await (await button(page, "Download selected")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_lfs_pull_paths"), { timeout: 4000 });
    const call = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_lfs_pull_paths"));
    ok("  a fully chosen folder travels as the folder", JSON.stringify(call?.args?.paths) === JSON.stringify(["media/video"]));
    ok("  for the repository on screen", call?.args?.repoPath === "/repos/gitswitch");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 4000 });
    await page.evaluate(() => {
      document.querySelector('input[aria-label="Select file media/video/clip.bin"]').click();
    });
    await sleep(150);
    await (await button(page, "Download selected")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_lfs_pull_paths"), { timeout: 4000 });
    const call = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_lfs_pull_paths"));
    ok("one file out of a folder travels as that file", JSON.stringify(call?.args?.paths) === JSON.stringify(["media/video/clip.bin"]));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 4000 });
    ok("files already here are hidden by default", !(await text(page)).includes("model.bin"));
    await page.evaluate(() => {
      document.querySelector('input[aria-label="Only the ones still to download"]').click();
    });
    await sleep(200);
    ok("  and shown when that is turned off", (await text(page)).includes("model.bin"));
    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Search large files"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(i, "tone");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sleep(250);
    const s = await text(page);
    ok("searching narrows the list to what matches", s.includes("tone.bin") && !s.includes("clip.bin"));
    ok("  and the folder holding it is still shown", s.includes("audio"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS, hang: true });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 4000 });
    await (await button(page, "Download everything")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Downloading LFS files"), { timeout: 4000 });
    ok("Download everything runs the whole-repository pull",
      await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "changes_lfs_pull")));
    ok("  and the browser closes behind it", !(await text(page)).includes("Only the ones still to download"));
    await page.close();
  }
  {
    // A long download must look like progress, not like a hung app.
    const page = await open(SCENARIOS.lfsRepo, {
      lfs: LFS_POINTERS,
      hang: true,
      lfsProgress: { file: "media/video/clip.bin", done: 2, total: 4, bytes: 1073741824, total_bytes: 3221225472 },
    });
    await page.waitForFunction(() => document.body.innerText.includes("Pull LFS files (5)"), { timeout: 4000 });
    await (await button(page, "Pull LFS files")).click();
    await page.waitForFunction(() => document.body.innerText.includes("2 of 4 files"), { timeout: 5000 });
    const s = await text(page);
    ok("the banner says how far the download has got", s.includes("2 of 4 files"));
    ok("  in bytes a person can read", s.includes("1.0 GB of 3.0 GB"));
    ok("  and names the file being transferred", s.includes("media/video/clip.bin"));
    // Coming back to the window while it downloads does not re-read the whole
    // folder (that competed with the download and made the app lag).
    const reads = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status").length);
    const before = await reads();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await sleep(400);
    ok("  coming back to the window during the download does not re-read the folder", (await reads()) === before);
    await page.close();
  }
  {
    // Control: with nothing running, coming back does re-read it.
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS });
    await page.waitForFunction(() => document.body.innerText.includes("Pull LFS files (5)"), { timeout: 4000 });
    await sleep(4200); // past the focus refresh's minimum interval
    const before = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status").length);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await sleep(400);
    ok("(control: with nothing running, coming back to the window re-reads the folder)", (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status").length)) > before);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_NOT_INSTALLED });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    ok("without git-lfs there is nothing to browse",
      await (await button(page, "Browse files…")).evaluate((b) => b.disabled));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 4000 });
    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Search large files"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(i, "nothing-matches-this");
      i.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sleep(250);
    const s = await text(page);
    ok("a search with no match says so, naming what was searched for",
      s.includes('Nothing here matches "nothing-matches-this"'));
    ok("  and never claims everything is already downloaded",
      !s.includes("Every large file here is already downloaded"));
    await page.close();
  }
  {
    // An older git-lfs has no --json, so no sizes. Printing "0 B" would be a
    // measurement the app never made.
    const noSizes = {
      ...LFS_LISTING,
      sizes_known: false,
      total_bytes: 0,
      missing_bytes: 0,
      files: LFS_LISTING.files.map((f) => ({ ...f, size: 0 })),
      folders: LFS_LISTING.folders.map((f) => ({ ...f, bytes: 0, missing_bytes: 0 })),
    };
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS, lfsListing: noSizes });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 4000 });
    const s = await text(page);
    ok("unknown sizes are said to be unknown", s.includes("size unknown"));
    ok("  rather than printed as 0 B", !s.includes("0 B"));
    await page.close();
  }
  {
    // With the list capped, a folder still has to be downloadable whole —
    // otherwise its unlisted files can never be asked for at all.
    const capped = { ...LFS_LISTING, truncated: 3, total: 8 };
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS, lfsListing: capped });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 4000 });
    ok("the cap is stated", (await text(page)).includes("3 more files aren't listed here"));
    await page.evaluate(() => document.querySelector('input[aria-label="Select folder media"]').click());
    await sleep(150);
    await (await button(page, "Download selected")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_lfs_pull_paths"), { timeout: 4000 });
    const call = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_lfs_pull_paths"));
    ok("  and choosing the folder sends the folder, not just the rows on screen",
      JSON.stringify(call?.args?.paths) === JSON.stringify(["media"]));
    await page.close();
  }
  {
    // Progress belongs to downloads. During a push it would be the numbers a
    // previous download left behind.
    const page = await open(SCENARIOS.lfsRepo, {
      lfs: LFS_POINTERS,
      hang: true,
      lfsProgress: { file: "media/video/clip.bin", done: 2, total: 4, bytes: 1073741824, total_bytes: 3221225472 },
    });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Push")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Pushing"), { timeout: 4000 });
    await sleep(1400);
    ok("a push shows no large-file progress", !(await text(page)).includes("2 of 4 files"));
    await page.close();
  }
  {
    // Thousands of un-virtualised rows is the lag this feature exists to
    // avoid: the list is capped and says so.
    const many = Array.from({ length: 400 }, (_, i) => ({
      path: `bulk/file-${String(i).padStart(4, "0")}.bin`,
      dir: "bulk",
      size: 1024,
      present: false,
      downloaded: false,
    }));
    const big = {
      ...LFS_LISTING,
      files: many,
      folders: [{ path: "bulk", depth: 0, files: 400, missing: 400, bytes: 409600, missing_bytes: 409600 }],
      total: 400,
      present: 0,
      missing: 400,
      total_bytes: 409600,
      missing_bytes: 409600,
    };
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS, lfsListing: big });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 6000 });
    const s = await text(page);
    ok("a huge folder renders a capped list, and says so", s.includes("Showing the first 300 of 401 rows"));
    ok("  and the folder can still be chosen whole without opening it",
      s.includes("400 of 400 to download"));
    await page.evaluate(() => document.querySelector('input[aria-label="Select folder bulk"]').click());
    await sleep(200);
    await (await button(page, "Download selected")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_lfs_pull_paths"), { timeout: 4000 });
    const call = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_lfs_pull_paths"));
    ok("  choosing it sends one folder, not four hundred paths",
      JSON.stringify(call?.args?.paths) === JSON.stringify(["bulk"]));
    await page.close();
  }
  {
    // The browser is a wide table of paths and sizes: it has to survive a
    // narrow window like every other surface.
    const page = await open(SCENARIOS.lfsRepo, { lfs: LFS_POINTERS, width: 700 });
    await page.waitForFunction(() => document.body.innerText.includes("Git LFS"), { timeout: 4000 });
    await (await button(page, "Browse files…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Large files"), { timeout: 4000 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    ok("the browser doesn't overflow a 700px window", !over);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Repositories page: first repositories at once, the rest in the background; an account switch clears the list");
  {
    // The rest of the listing takes a while on purpose, so the "loading more" state is observable.
    const page = await openReposPage(browser, server, { restDelay: 1500 });
    await page.waitForFunction(() => document.body.innerText.includes("alice / a-1"), { timeout: 5000 });
    let s = await text(page);
    ok("the first page paints as soon as the first 10 arrive", s.includes("alice / a-1") && s.includes("alice / a-10"));
    ok("  and says more are loading", s.includes("loading more…") && s.includes("signed in as alice"));
    const calls0 = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "list_remote_repos_page").map((c) => [c.args.page, c.args.perPage]));
    ok("  the first request asked for 10, the next for 100", JSON.stringify(calls0[0]) === "[1,10]" && JSON.stringify(calls0[1]) === "[1,100]");
    await page.waitForFunction(() => !document.body.innerText.includes("loading more…"), { timeout: 5000 });
    s = await text(page);
    ok("once the rest arrived the count is complete", s.includes("of 30") && s.includes("alice / a-1"));
    ok("  with no duplicates from the overlapping first page", (s.match(/alice \/ a-3\b/g) || []).length === 1);
    // Switch to bob, whose first page takes a moment: alice's list must not linger.
    await (await button(page, "alice")).click();
    await sleep(100);
    await (await button(page, "bob")).click();
    await sleep(150);
    s = await text(page);
    ok("switching accounts clears the other account's list at once", !s.includes("alice / a-1") && !s.includes("signed in as alice"));
    ok("  and shows the loading placeholder in the list area", s.includes("Loading every repository this account can reach"));
    await page.waitForFunction(() => document.body.innerText.includes("bob / b-1"), { timeout: 5000 });
    s = await text(page);
    ok("  then bob's repositories appear, signed in as bob", s.includes("bob / b-1") && s.includes("signed in as bob") && !s.includes("alice / a-1"));
    await page.close();
  }
  {
    // Leaving the page and coming back while the rest is still loading: the
    // visit joins the load already running and paints what has arrived.
    const page = await openReposPage(browser, server, { restDelay: 3000 });
    await page.waitForFunction(() => document.body.innerText.includes("alice / a-1"), { timeout: 5000 });
    const nav = (name) => page.evaluate((n) => [...document.querySelectorAll("a")].find((a) => a.textContent.trim() === n).click(), name);
    await nav("Profiles");
    await sleep(200);
    await nav("Repositories");
    await sleep(300);
    let s = await text(page);
    ok("coming back while the rest still loads shows the first repositories at once", s.includes("alice / a-1") && s.includes("alice / a-10"), s.slice(0, 300));
    ok("  and says more are loading, not the empty-list spinner", s.includes("loading more…") && !s.includes("Loading every repository this account can reach"));
    ok("  without asking GitHub again", (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "list_remote_repos_page" && c.args.perPage === 10).length)) === 1);
    await page.waitForFunction(() => !document.body.innerText.includes("loading more…"), { timeout: 6000 });
    s = await text(page);
    ok("  then the rest arrives on this visit too", s.includes("of 30"));
    await page.close();
  }
  {
    // No GitHub account signed in: the page says where to sign in, by the name the sidebar gives that page.
    const page = await open(SCENARIOS.clean, { find: { profiles: [] } });
    await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.textContent.trim() === "Repositories")?.click());
    await page.waitForFunction(() => document.body.innerText.includes("No GitHub accounts signed in"), { timeout: 5000 }).catch(() => null);
    const s = await text(page);
    ok(
      "no GitHub account signed in: the Repositories page says to sign in on the GitHub Auth page, as the sidebar names it (not “the GitHub page”), with Go to GitHub Auth",
      s.includes("No GitHub accounts signed in") &&
        s.includes("Sign in on the GitHub Auth page — with GitHub itself, or the GitHub CLI's gh auth login — then Refresh") &&
        !s.includes("the GitHub page") &&
        !!(await button(page, "Go to GitHub Auth")) &&
        (await page.evaluate(() => [...document.querySelectorAll("nav a")].some((a) => a.textContent.trim() === "GitHub Auth"))),
      s.slice(0, 700)
    );
    await page.close();
  }

  section("Repositories page: each row's ⋯ menu — make it private or public, open its settings, delete it on GitHub; a step this account can't take is greyed, with the reason");
  {
    const F = (full_name, id, extra = {}) => ({
      id, full_name, owner: full_name.split("/")[0], name: full_name.split("/")[1], owner_kind: "user", private: false, visibility: "public", fork: false, parent: null, archived: false,
      admin: true, stars: 0, watchers: 0, forks: 0, has_pages: false, html_url: `https://github.com/${full_name}`, can_delete: true, missing_here: [], ...extra,
    });
    const EXTRA = [
      { full_name: "alice/site", private: false },
      { full_name: "alice/doomed", private: true },
      { full_name: "alice/stale", private: true },
      { full_name: "alice/old", private: true, archived: true },
      { full_name: "alice/forked", private: true, fork: true },
      // A public fork: GitHub doesn't let it be made private on its own either.
      { full_name: "alice/pubfork", private: false, fork: true },
      { full_name: "acme/shared", private: false, permission: "write", owner_is_org: true },
      // Listed as public; made private on github.com since.
      { full_name: "alice/moved", private: false },
      // Internal: a listing has no word for it, and says private.
      { full_name: "acme/inner", private: true, owner_is_org: true },
    ];
    const FACTS = {
      "alice/site": F("alice/site", 11, { forks: 2, has_pages: true }),
      "alice/doomed": F("alice/doomed", 12, { private: true, visibility: "private", stars: 1 }),
      // The listing said admin; GitHub says otherwise now.
      "alice/stale": F("alice/stale", 13, { private: true, visibility: "private", admin: false }),
      "alice/moved": F("alice/moved", 14, { private: true, visibility: "private" }),
      "acme/inner": F("acme/inner", 15, { owner_kind: "org", private: true, visibility: "internal" }),
      "alice/pubfork": F("alice/pubfork", 16, { fork: true, parent: "upstream/pubfork", forks: 1 }),
    };
    const PULL_REPO = (repo, isPrivate) => ({ repo, private: isPrivate, archived: false, fork: false, pushed_at: "2026-11-01T00:00:00Z", permission: "admin", open: 1, to_review: 0, mine: 0, affiliated: true });
    const pullRepos = { login: "alice", truncated: false, notes: [], repos: [PULL_REPO("alice/site", false), PULL_REPO("alice/doomed", true)] };
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const nav = (page, name) => page.evaluate((n) => [...document.querySelectorAll("nav a")].find((a) => a.textContent.trim() === n)?.click(), name);
    const trigger = (full) => `button[aria-label="More actions for ${full}"]`;
    const openMenu = async (page, full) => {
      await page.evaluate((sel) => document.querySelector(sel)?.click(), trigger(full));
      await page.waitForSelector('[role="menu"] [data-repo-action]', { timeout: 3000 }).catch(() => null);
    };
    const items = (page) =>
      page.evaluate(() =>
        [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => ({ key: b.dataset.repoAction, text: b.innerText.trim(), disabled: b.getAttribute("aria-disabled") === "true", title: b.title }))
      );
    const item = async (page, key) => (await items(page)).find((i) => i.key === key) ?? null;
    const pick = (page, key) => page.evaluate((key) => document.querySelector(`[role="menu"] [data-repo-action="${key}"]`)?.click(), key);
    const shut = async (page) => {
      await page.keyboard.press("Escape");
      await sleep(100);
    };
    const visibilityOf = (page, full) => page.evaluate((full) => document.querySelector(`[data-repo-row="${full}"] [data-visibility]`)?.getAttribute("data-visibility") ?? null, full);
    const dialog = (page, which) => page.evaluate((which) => document.querySelector(`[data-${which}-dialog]`)?.parentElement?.innerText ?? "", which);
    const stateIs = (page, which, want) => page.waitForFunction((which, want) => document.querySelector(`[data-${which}-dialog]`)?.getAttribute(`data-${which}-dialog`) === want, { timeout: 4000 }, which, want).catch(() => null);
    const inDialog = (page, which, label) =>
      page.evaluate(
        (which, label) => {
          const d = document.querySelector(`[data-${which}-dialog]`)?.parentElement;
          const b = d && [...d.querySelectorAll("button")].find((x) => x.innerText.trim() === label);
          if (b && !b.disabled) b.click();
          return b ? (b.disabled ? "disabled" : "clicked") : "missing";
        },
        which,
        label
      );

    const page = await openReposPage(browser, server, { restDelay: 50, extraRepos: EXTRA, facts: FACTS, pullRepos });
    await page.waitForFunction(() => !document.body.innerText.includes("loading more…") && document.body.innerText.includes("alice / site"), { timeout: 5000 }).catch(() => null);
    // Archived ones are hidden by default: show them, to see what their menu offers.
    await page.evaluate(() => [...document.querySelectorAll("label")].find((l) => l.innerText.trim() === "Hide archived")?.querySelector("input")?.click());
    await sleep(150);
    // The Pull requests page lists alice's repositories once, and keeps them.
    await nav(page, "Pull requests");
    await page.waitForSelector('[data-pull-repo="alice/doomed"]', { timeout: 5000 }).catch(() => null);
    await nav(page, "Repositories");
    await page.waitForFunction(() => document.body.innerText.includes("alice / site"), { timeout: 5000 }).catch(() => null);
    ok("every row has a ⋯ button, named for its repository, beside Copy link", (await page.$(trigger("alice/site"))) !== null && (await page.$(trigger("acme/shared"))) !== null && (await page.$(trigger("alice/a-1"))) !== null);
    ok(
      "  and its Private / Public icon is an image named for it, so a screen reader says which",
      (await page.$eval('[data-repo-row="alice/site"] [data-visibility]', (e) => `${e.getAttribute("role")}:${e.getAttribute("aria-label")}`).catch(() => null)) === "img:Public" &&
        (await page.$eval('[data-repo-row="alice/doomed"] [data-visibility]', (e) => `${e.getAttribute("role")}:${e.getAttribute("aria-label")}`).catch(() => null)) === "img:Private"
    );

    await openMenu(page, "alice/site");
    let it = await items(page);
    ok("an admin's public repository: Make private…, Open settings on GitHub, a line, then Delete on GitHub… in red", JSON.stringify(it.map((i) => [i.key, i.text, i.disabled])) === JSON.stringify([["visibility", "Make private…", false], ["settings", "Open settings on GitHub", false], ["delete", "Delete on GitHub…", false]]) && !!(await page.$('[role="menu"] [role="separator"]')) && (await page.$eval('[data-repo-action="delete"] span span', (s) => s.className.includes("text-red"))), JSON.stringify(it));
    ok("  opening the menu asks GitHub nothing", (await calls(page, "github_repo_facts")).length === 0);
    await shut(page);
    ok("  Escape closes it", !(await page.$('[role="menu"]')));

    await openMenu(page, "acme/shared");
    const sharedVis = await item(page, "visibility");
    const sharedDel = await item(page, "delete");
    ok("a repository this account can only write to: both greyed, each with the reason", sharedVis?.disabled && sharedVis.title === "Only an admin can change who can see it, and @alice isn't one." && sharedVis.text.includes("Only an admin can change who can see it") && sharedDel?.disabled && sharedDel.title === "Only an admin can delete it, and @alice isn't one.", JSON.stringify({ sharedVis, sharedDel }));
    const sharedOpen = await item(page, "open");
    ok("  its settings, which GitHub shows to admins only, are not offered: Open on GitHub is, in their place", sharedOpen?.text === "Open on GitHub" && sharedOpen.disabled === false && !(await item(page, "settings")), JSON.stringify(await items(page)));
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/repos-row-menu-greyed.png` });
    await pick(page, "visibility");
    await sleep(150);
    ok("  a greyed item does nothing when clicked", !(await page.$("[data-visibility-dialog]")) && (await calls(page, "github_repo_facts")).length === 0);
    await pick(page, "open");
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url"), { timeout: 2000 }).catch(() => null);
    ok("  Open on GitHub opens the repository's own page", JSON.stringify((await calls(page, "plugin:opener|open_url")).map((a) => a.url)) === JSON.stringify(["https://github.com/acme/shared"]), JSON.stringify(await calls(page, "plugin:opener|open_url")));
    await shut(page);

    await openMenu(page, "alice/old");
    const old = await item(page, "visibility");
    ok("an archived repository: Make public… is greyed (unarchive it first); Delete is not", old?.text.startsWith("Make public…") && old.disabled && old.title === "It is archived on GitHub: unarchive it there first." && (await item(page, "delete"))?.disabled === false, JSON.stringify(old));
    await shut(page);
    await openMenu(page, "alice/forked");
    const forked = await item(page, "visibility");
    // The listing doesn't name a fork's parent; nor is the fork said to follow it (GitHub leaves forks as they are when a parent changes).
    ok("a private fork: Make public… is greyed, as GitHub doesn't let a fork's visibility change", forked?.disabled && forked.title === "It is a fork, and GitHub doesn't let a fork's visibility change." && !forked.text.includes("follows"), JSON.stringify(forked));
    await shut(page);
    await openMenu(page, "alice/pubfork");
    const pubfork = await item(page, "visibility");
    ok(
      "a public fork: Make private… is greyed too, for the same reason — GitHub doesn't let a fork change either way",
      pubfork?.text.startsWith("Make private…") && pubfork.disabled && pubfork.title === "It is a fork, and GitHub doesn't let a fork's visibility change." && (await item(page, "delete"))?.disabled === false,
      JSON.stringify(pubfork)
    );
    await pick(page, "visibility");
    await sleep(150);
    ok("  and does nothing when clicked", !(await page.$("[data-visibility-dialog]")));
    await shut(page);

    // The keyboard: Enter opens it on the first item, the arrows move, Escape goes back to the button.
    await page.focus(trigger("alice/site"));
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "menuitem", { timeout: 2000 }).catch(() => null);
    const first = await page.evaluate(() => document.activeElement?.dataset?.repoAction ?? null);
    await page.keyboard.press("ArrowDown");
    const second = await page.evaluate(() => document.activeElement?.dataset?.repoAction ?? null);
    await page.keyboard.press("Escape");
    await sleep(100);
    const after = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? null);
    ok("the menu works from the keyboard: Enter opens it on its first item, ↓ moves, Escape returns to the ⋯ button", first === "visibility" && second === "settings" && after === "More actions for alice/site" && !(await page.$('[role="menu"]')), JSON.stringify({ first, second, after }));

    await openMenu(page, "alice/site");
    await pick(page, "settings");
    await sleep(150);
    ok("Open settings on GitHub opens the repository's settings page", (await calls(page, "plugin:opener|open_url")).some((a) => a.url === "https://github.com/alice/site/settings"), JSON.stringify(await calls(page, "plugin:opener|open_url")));

    // Make private, from the row.
    await openMenu(page, "alice/site");
    await pick(page, "visibility");
    await stateIs(page, "visibility", "private");
    let d = await dialog(page, "visibility");
    ok(
      "Make private… reads it as the account that listed it and says only what applies: its forks, its Pages site; no stars to lose, so no tick",
      JSON.stringify((await calls(page, "github_repo_facts"))[0]) === JSON.stringify({ account: "gh:alice", owner: "alice", name: "site", repoPath: null }) &&
        d.includes("Only you and the people you invite will be able to see it.") &&
        d.includes("Its 2 forks stay public and are split off from it.") &&
        d.includes("Its GitHub Pages site stops being published unless the account has a paid plan.") &&
        !d.includes("I understand") &&
        !(await page.$('[data-visibility-dialog] input[type="checkbox"]')),
      d
    );
    ok("  nothing is lost for good, so Make private is the usual green, not red", (await page.$eval('[data-confirm="make-private"]', (b) => b.className.includes("bg-emerald") && !b.className.includes("bg-red")).catch(() => false)) === true);
    ok("  the dialog is named by its title, its ✕ is Close dialog, the page behind is hidden from screen readers", modalOk(await modalA11y(page), "Make this repository private?"), JSON.stringify(await modalA11y(page)));
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/repos-make-private.png` });
    ok("  Make private is ready at once", (await inDialog(page, "visibility", "Make private")) === "clicked");
    await page.waitForFunction(() => !document.querySelector("[data-visibility-dialog]"), { timeout: 4000 }).catch(() => null);
    ok("  done: the row's lock shows at once, without listing again", (await visibilityOf(page, "alice/site")) === "private" && (await text(page)).includes("alice/site is now private") && JSON.stringify((await calls(page, "github_set_visibility"))[0]) === JSON.stringify({ account: "gh:alice", owner: "alice", name: "site", private: true, expectId: 11 }), String(await visibilityOf(page, "alice/site")));
    ok("  and the menu now offers Make public…", (await openMenu(page, "alice/site"), (await item(page, "visibility"))?.text) === "Make public…");
    // Private now, with 2 forks: deleting it deletes them too.
    await pick(page, "delete");
    await stateIs(page, "delete", "confirm");
    d = await dialog(page, "delete");
    ok("  its Delete says, with the number, that its 2 forks are deleted too", d.includes("Its 2 forks are deleted too.") && !!(await page.$("[data-forks-line]")), d);
    await inDialog(page, "delete", "Cancel");
    await page.waitForFunction(() => !document.querySelector("[data-delete-dialog]"), { timeout: 2000 }).catch(() => null);
    // A public fork with one fork of its own: that fork stays.
    await openMenu(page, "alice/pubfork");
    await pick(page, "delete");
    await stateIs(page, "delete", "confirm");
    d = await dialog(page, "delete");
    ok("a public repository's Delete says its one fork stays on GitHub", d.includes("Its 1 fork stays on GitHub.") && !d.includes("deleted too"), d);
    await inDialog(page, "delete", "Cancel");
    await page.waitForFunction(() => !document.querySelector("[data-delete-dialog]"), { timeout: 2000 }).catch(() => null);

    // The listing is behind: GitHub has it private already. The dialog never turns Make private… into Make public.
    await openMenu(page, "alice/moved");
    ok("a row the listing has as public offers Make private…", (await item(page, "visibility"))?.text === "Make private…");
    await pick(page, "visibility");
    await stateIs(page, "visibility", "already");
    d = await dialog(page, "visibility");
    ok(
      "  GitHub has it private already: the dialog says so, offers neither Make public nor Make private, only Close",
      d.includes("alice/moved is private now: only you and the people you invite can see it.") &&
        d.includes("It is already private on GitHub, so there is nothing to change.") &&
        (await inDialog(page, "visibility", "Make public")) === "missing" &&
        (await inDialog(page, "visibility", "Make private")) === "missing" &&
        !(await page.$("[data-visibility-dialog] input")) &&
        d.includes("Close"),
      d
    );
    ok("  the row corrects itself at once: its lock", (await visibilityOf(page, "alice/moved")) === "private", String(await visibilityOf(page, "alice/moved")));
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/repos-visibility-already.png` });
    await inDialog(page, "visibility", "Close");
    await page.waitForFunction(() => !document.querySelector("[data-visibility-dialog]"), { timeout: 2000 }).catch(() => null);
    ok("  closed, nothing sent; its menu now offers Make public…", (await calls(page, "github_set_visibility")).length === 1 && (await openMenu(page, "alice/moved"), (await item(page, "visibility"))?.text) === "Make public…");
    await shut(page);

    // Internal, listed as private: Make public… opens the reason, not the private form.
    await openMenu(page, "acme/inner");
    ok("an internal repository is listed as private, so its menu offers Make public…", (await item(page, "visibility"))?.text === "Make public…");
    await pick(page, "visibility");
    await stateIs(page, "visibility", "internal");
    d = await dialog(page, "visibility");
    ok(
      "  GitHub has it internal: the dialog says GitSwitch can only make it private and points to its settings; no button to make it either",
      d.includes("acme/inner is internal now: everyone in acme's enterprise can see it.") &&
        d.includes("GitSwitch can make an internal repository private, not public. To make it public, use its settings on GitHub.") &&
        (await inDialog(page, "visibility", "Make public")) === "missing" &&
        (await inDialog(page, "visibility", "Make private")) === "missing",
      d
    );
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/repos-visibility-internal.png` });
    ok("  Open its settings on GitHub opens them", (await inDialog(page, "visibility", "Open its settings on GitHub")) === "clicked" && (await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url" && c.args?.url === "https://github.com/acme/inner/settings"), { timeout: 2000 }).then(() => true, () => false)));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-visibility-dialog]"), { timeout: 2000 }).catch(() => null);
    ok("  closed, nothing sent; the row stays as listed", (await calls(page, "github_set_visibility")).length === 1 && (await visibilityOf(page, "acme/inner")) === "private");

    // The listing said admin; GitHub doesn't any more.
    await openMenu(page, "alice/stale");
    await pick(page, "visibility");
    await stateIs(page, "visibility", "blocked");
    d = await dialog(page, "visibility");
    ok("an admin no more: the dialog gives the reason and no button to press", d.includes("Only an admin can change who can see it, and @alice isn't one.") && (await inDialog(page, "visibility", "Make public")) === "missing" && (await inDialog(page, "visibility", "Make private")) === "missing" && d.includes("Close"), d);
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/repos-visibility-not-admin.png` });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("[data-visibility-dialog]"), { timeout: 2000 }).catch(() => null);
    ok("  Escape closes the dialog", !(await page.$("[data-visibility-dialog]")) && (await calls(page, "github_set_visibility")).length === 1);

    // The same row's Delete: offered (the listing says admin), and GitHub's answer gives the reason instead of the form.
    await openMenu(page, "alice/stale");
    ok("  its Delete on GitHub… is offered, as the listing says admin", (await item(page, "delete"))?.disabled === false);
    await pick(page, "delete");
    await stateIs(page, "delete", "confirm");
    d = await dialog(page, "delete");
    ok(
      "  Delete as an admin no more: the reason, no name box, no Delete button, nothing about forks or restoring it; only Close — no github.com link, as GitHub shows the settings page to admins only",
      d.includes("Only an admin can delete it, and @alice isn't one.") &&
        d.includes("This deletes alice/stale on GitHub") &&
        !d.includes("Its forks are deleted too.") &&
        !d.includes("restore") &&
        !d.includes("No folder on this computer was checked") &&
        !!(await page.$("[data-delete-block]")) &&
        !(await page.$('input[aria-label="Type alice/stale to confirm"]')) &&
        (await inDialog(page, "delete", "Delete this repository")) === "missing" &&
        d.includes("Close") &&
        !d.includes("Cancel") &&
        !d.includes("github.com"),
      d
    );
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/repos-delete-not-admin.png` });
    ok("  Close closes it", (await inDialog(page, "delete", "Close")) === "clicked");
    await page.waitForFunction(() => !document.querySelector("[data-delete-dialog]"), { timeout: 2000 }).catch(() => null);
    ok("  nothing was deleted; the row is still there", !(await page.$("[data-delete-dialog]")) && (await calls(page, "github_delete_repo")).length === 0 && !!(await page.$('[data-repo-row="alice/stale"]')));

    // One star: said in the singular. Cancel changes nothing.
    await openMenu(page, "alice/doomed");
    await pick(page, "visibility");
    await stateIs(page, "visibility", "public");
    d = await dialog(page, "visibility");
    ok("one star is said in the singular", d.includes("Its 1 star is removed for good.") && !d.includes("watcher"), d);
    await inDialog(page, "visibility", "Cancel");
    await page.waitForFunction(() => !document.querySelector("[data-visibility-dialog]"), { timeout: 2000 }).catch(() => null);
    ok("  Cancel closes it and changes nothing", !(await page.$("[data-visibility-dialog]")) && (await calls(page, "github_set_visibility")).length === 1 && (await visibilityOf(page, "alice/doomed")) === "private");

    // GitHub won't show it: the reason in words, Try again, and github.com instead.
    await openMenu(page, "alice/old");
    await pick(page, "delete");
    await stateIs(page, "delete", "error");
    d = await dialog(page, "delete");
    ok("a repository GitHub won't show: the dialog says why in words, offers Try again and github.com instead", d.includes("GitHub has no repository alice/old that @alice can see.") && !d.includes("Command execution error") && d.includes("Delete it on github.com instead") && (await inDialog(page, "delete", "Try again")) === "clicked", d);
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "github_repo_facts" && c.args.name === "old").length === 2, { timeout: 2000 }).catch(() => null);
    await stateIs(page, "delete", "error");
    ok("  Try again asks GitHub again", (await calls(page, "github_repo_facts")).filter((a) => a.name === "old").length === 2);
    await inDialog(page, "delete", "Cancel");
    await page.waitForFunction(() => !document.querySelector("[data-delete-dialog]"), { timeout: 2000 }).catch(() => null);
    ok("  Cancel closes it; nothing was deleted", !(await page.$("[data-delete-dialog]")) && (await calls(page, "github_delete_repo")).length === 0 && !!(await page.$('[data-repo-row="alice/old"]')));

    // Delete, from the row of a repository not cloned here.
    await openMenu(page, "alice/doomed");
    await pick(page, "delete");
    await stateIs(page, "delete", "confirm");
    d = await dialog(page, "delete");
    ok(
      "Delete on GitHub…: not cloned, so no folder to compare — said; restorable for 90 days; no forks, so no word of them; Delete waits for the name",
      (await calls(page, "github_repo_facts")).at(-1)?.repoPath === null &&
        d.includes("No folder on this computer was checked for its commits.") &&
        d.includes("GitHub keeps it for 90 days") &&
        !(await page.$("[data-forks-line]")) &&
        !d.includes("fork") &&
        (await inDialog(page, "delete", "Delete this repository")) === "disabled",
      d
    );
    await page.type('input[aria-label="Type alice/doomed to confirm"]', "alice/doomed");
    if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/repos-delete.png` });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector("[data-delete-dialog]"), { timeout: 4000 }).catch(() => null);
    const deletedSaid = "Deleted alice/doomed on GitHub. Changed your mind? GitHub keeps it for 90 days: restore it from @alice's settings on GitHub › Repositories › Deleted repositories (it can take up to an hour to show there).";
    const toastAt = Date.now();
    await sleep(150);
    ok(
      "  Enter in the name box deletes it: the row is gone, and GitHub's answer is said as the backend words it — 90 days, from @alice's settings",
      JSON.stringify((await calls(page, "github_delete_repo"))[0]) === JSON.stringify({ account: "gh:alice", owner: "alice", name: "doomed", confirm: "alice/doomed", expectId: 12 }) &&
        !(await page.$('[data-repo-row="alice/doomed"]')) &&
        (await text(page)).includes(deletedSaid)
    );
    await page.waitForFunction(() => (document.activeElement?.getAttribute("aria-label") ?? "").startsWith("More actions for"), { timeout: 2000 }).catch(() => null);
    const focusAfter = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName ?? null);
    ok("  its row went with it, so the focus is on another row's ⋯ button, not lost", !!focusAfter && focusAfter.startsWith("More actions for") && focusAfter !== "More actions for alice/doomed", String(focusAfter));

    // Leave and come back: the kept listing has both changes, and GitHub isn't asked again.
    const listed = (await calls(page, "list_remote_repos_page")).length;
    await nav(page, "Profiles");
    await sleep(200);
    await nav(page, "Repositories");
    await page.waitForFunction(() => document.body.innerText.includes("alice / site"), { timeout: 5000 }).catch(() => null);
    ok("coming back to the page: the deleted row stays gone and the changed one stays private, from the kept listing", !(await page.$('[data-repo-row="alice/doomed"]')) && (await visibilityOf(page, "alice/site")) === "private" && (await calls(page, "list_remote_repos_page")).length === listed);
    await nav(page, "Pull requests");
    await page.waitForSelector('[data-pull-repo="alice/site"]', { timeout: 5000 }).catch(() => null);
    await sleep(200);
    ok("the Pull requests page's kept list follows too: the deleted one gone, the other marked private, without asking again", !(await page.$('[data-pull-repo="alice/doomed"]')) && !!(await page.$('[data-pull-repo="alice/site"] [aria-label="private"]')) && (await calls(page, "github_pull_repos")).length === 1, JSON.stringify(await calls(page, "github_pull_repos")));
    // The only place that says how to undo it: it stays long enough to read (35 words), not the 3.2 s of a short one.
    await sleep(Math.max(0, toastAt + 4500 - Date.now()));
    const toasts = await page.evaluate(() => [...document.querySelectorAll("[data-toast]")].map((t) => t.innerText).join(" | "));
    ok("  4.5 s on, GitHub's answer is still on screen to be read", toasts.includes(deletedSaid), toasts);
    await page.close();
  }
  {
    // A row changed while the rest of the listing is still arriving: a visit that joins that load is painted with the change.
    const page = await openReposPage(browser, server, {
      restDelay: 6000,
      extraRepos: [{ full_name: "alice/site", private: false }],
      facts: {
        "alice/site": {
          id: 11, full_name: "alice/site", owner: "alice", name: "site", owner_kind: "user", private: false, visibility: "public", fork: false, parent: null, archived: false,
          admin: true, stars: 0, watchers: 0, forks: 0, has_pages: false, html_url: "https://github.com/alice/site", can_delete: true, missing_here: [],
        },
      },
    });
    const nav = (name) => page.evaluate((n) => [...document.querySelectorAll("nav a")].find((a) => a.textContent.trim() === n)?.click(), name);
    const rowVisibility = () => page.evaluate(() => document.querySelector('[data-repo-row="alice/site"] [data-visibility]')?.getAttribute("data-visibility") ?? null);
    await page.waitForFunction(() => document.body.innerText.includes("alice / site") && document.body.innerText.includes("loading more…"), { timeout: 5000 }).catch(() => null);
    await page.evaluate(() => document.querySelector('button[aria-label="More actions for alice/site"]')?.click());
    await page.waitForSelector('[role="menu"] [data-repo-action="visibility"]', { timeout: 3000 }).catch(() => null);
    await page.evaluate(() => document.querySelector('[role="menu"] [data-repo-action="visibility"]')?.click());
    await page.waitForFunction(() => document.querySelector("[data-visibility-dialog]")?.getAttribute("data-visibility-dialog") === "private", { timeout: 4000 }).catch(() => null);
    await page.evaluate(() => document.querySelector('[data-confirm="make-private"]')?.click());
    await page.waitForFunction(() => !document.querySelector("[data-visibility-dialog]"), { timeout: 4000 }).catch(() => null);
    const here = await rowVisibility();
    await nav("Profiles");
    await sleep(150);
    await nav("Repositories");
    await page.waitForFunction(() => document.body.innerText.includes("alice / site"), { timeout: 3000 }).catch(() => null);
    const back = await rowVisibility();
    const still = await page.evaluate(() => document.body.innerText.includes("loading more…"));
    const firsts = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "list_remote_repos_page" && c.args.perPage === 10).length);
    ok(
      "made private while the rest of the listing was still arriving, then away and back: the row is private at once, from the load it joined",
      here === "private" && back === "private" && still && firsts === 1,
      JSON.stringify({ here, back, still, firsts })
    );
    await page.waitForFunction(() => !document.body.innerText.includes("loading more…"), { timeout: 9000 }).catch(() => null);
    ok("  and still private once the rest has arrived", (await rowVisibility()) === "private");
    await page.close();
  }

  section("Clone page: progress after the main download");
  {
    const page = await openClonePage(browser, server, {
      cloneHang: true,
      cloneProgress: { phase: "Submodules", percent: 37, done: 3, total: 8, bytes: null, rate: null, detail: "libs/sub" },
    });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Clone").click());
    await page.waitForFunction(() => document.body.innerText.includes("Submodules 37%"), { timeout: 4000 });
    const s = await text(page);
    ok("while submodules download, the line says which one it is on", s.includes("Submodules 37%") && s.includes("3 of 8") && s.includes("libs/sub"), s.slice(s.indexOf("Submodules"), s.indexOf("Submodules") + 60));
    ok("  with no size and no time left claimed while nothing says either", !s.includes("of about") && !s.includes("left"));
    await page.close();
  }
  {
    // A submodule in flight: what its host says it weighs, what has arrived, and the time left.
    const page = await openClonePage(browser, server, {
      cloneHang: true,
      cloneProgress: { phase: "Submodules", percent: 40, done: 3, total: 8, bytes: "10.00 MiB", rate: "2.00 MiB/s", detail: "libs/sub", estimate_kb: 1258291, eta_secs: 603 },
    });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Clone").click());
    await page.waitForFunction(() => document.body.innerText.includes("Submodules 40%"), { timeout: 4000 });
    const s = await text(page);
    ok("a submodule's download shows how much has arrived of its own size, the rate, and how long is left",
      s.includes("libs/sub") && s.includes("10.00 MiB of about 1.2 GB") && s.includes("2.00 MiB/s") && s.includes("about 10 min left"),
      s.slice(s.indexOf("Submodules 40%"), s.indexOf("Submodules 40%") + 160));
    await page.close();
  }
  {
    // A host that does not say how big the repository is: the time left still shows, the size does not.
    const page = await openClonePage(browser, server, {
      cloneHang: true,
      cloneProgress: { phase: "Submodules", percent: 40, done: 3, total: 8, bytes: "10.00 MiB", rate: "2.00 MiB/s", detail: "libs/sub", eta_secs: 4200 },
    });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Clone").click());
    await page.waitForFunction(() => document.body.innerText.includes("Submodules 40%"), { timeout: 4000 });
    const s = await text(page);
    ok("on a host that does not say the size, the time left still shows and no size is invented",
      s.includes("about 1 h 10 min left") && !s.includes("of about"), s.slice(s.indexOf("Submodules 40%"), s.indexOf("Submodules 40%") + 160));
    await page.close();
  }
  {
    const page = await openClonePage(browser, server, {
      cloneHang: true,
      cloneProgress: { phase: "Large files", percent: 40, done: 2, total: 5, bytes: "1.0 MiB of 4.0 MiB", rate: null, detail: "media/video/intro.mp4" },
    });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Clone").click());
    await page.waitForFunction(() => document.body.innerText.includes("Large files 40%"), { timeout: 4000 });
    const s = await text(page);
    ok("while large files download, the line counts them, with the bytes git-lfs reported and the file it is on", s.includes("2 of 5") && s.includes("1.0 MiB of 4.0 MiB") && s.includes("media/video/intro.mp4") && !s.includes("of about"), s.slice(s.indexOf("Large files"), s.indexOf("Large files") + 90));
    await page.close();
  }

  section("Edit Profile shows the profile's own GitHub account");
  {
    const home = { id: "p1", name: "Home", git_name: "Some Display Name", git_email: "me@home.test", ssh_key_path: null, github_login: "octo-home", is_default: true, allow_push: true, signing_enabled: false, directories: [], remote_patterns: [], created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
    const picked = (page) => page.evaluate(() => {
      const card = [...document.querySelectorAll("div")].find((d) => d.innerText.toLowerCase().startsWith("autofill from github"));
      return (card?.querySelector("button")?.innerText ?? "").trim();
    });
    for (const [label, profile, keyAccount] of [
      ["Edit Profile shows the account the profile records, though its git username is a display name", home, null],
      ["  even when its key cannot be probed", { ...home, ssh_key_path: "/k/id_home" }, null],
      ["  however the stored login is spelled", { ...home, github_login: "@Octo-Home" }, null],
    ]) {
      const page = await openProfilePage(browser, server, { path: "/profile/p1/edit", profiles: [profile], ghAccounts: ["octo-work", "octo-home"], keyAccount });
      await page.waitForFunction(() => document.body.innerText.toLowerCase().includes("autofill from github"), { timeout: 5000 }).catch(() => null);
      await page.waitForFunction(() => {
        const card = [...document.querySelectorAll("div")].find((d) => d.innerText.toLowerCase().startsWith("autofill from github"));
        return (card?.querySelector("button")?.innerText ?? "").includes("octo-home");
      }, { timeout: 4000 }).catch(() => null);
      ok(label, (await picked(page)).includes("octo-home"), await picked(page));
      if (profile === home) {
        ok("  the identity fields are left as saved", await page.evaluate(() => document.querySelector('input[placeholder="Your git user.name"]')?.value) === "Some Display Name");
      }
      await page.close();
    }
  }

  section("Profiles: HTTPS clones push over SSH with the profile's key");
  {
    const work = { id: "p2", name: "Work", git_name: "octo-work", git_email: "me@work.test", ssh_key_path: "/k/id_work", github_login: "octo-work", is_default: false, allow_push: true, signing_enabled: false, directories: ["/w"], remote_patterns: [], created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
    const box = (pg) =>
      pg.evaluate(() => {
        const i = [...document.querySelectorAll("label")].find((x) => x.innerText.includes("Push HTTPS clones over SSH"))?.querySelector('input[type="checkbox"]');
        return i ? JSON.stringify({ checked: i.checked, disabled: i.disabled }) : "missing";
      });
    const page = await openProfilePage(browser, server, { path: "/profile/p2/edit", profiles: [work] });
    await page.waitForFunction(() => document.body.innerText.includes("Push HTTPS clones over SSH"), { timeout: 5000 }).catch(() => null);
    ok("a profile with a key offers to push its HTTPS clones over SSH, off until turned on", (await box(page)) === JSON.stringify({ checked: false, disabled: false }), await box(page));
    await page.evaluate(() => [...document.querySelectorAll("label")].find((x) => x.innerText.includes("Push HTTPS clones over SSH"))?.querySelector('input[type="checkbox"]')?.click());
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Update Profile")?.click());
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "update_profile"), { timeout: 4000 }).catch(() => null);
    const sent = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "update_profile")?.args ?? null);
    ok("  turning it on is saved as on", sent?.pushOverSsh === true, JSON.stringify(sent));
    await page.close();
    const nokey = await openProfilePage(browser, server, { path: "/profile/p2/edit", profiles: [{ ...work, ssh_key_path: null }] });
    await nokey.waitForFunction(() => document.body.innerText.includes("Push HTTPS clones over SSH"), { timeout: 5000 }).catch(() => null);
    ok("  without a key it cannot be on", (await box(nokey)) === JSON.stringify({ checked: false, disabled: true }), await box(nokey));
    await nokey.close();
  }

  // -----------------------------------------------------------------
  section("A profile folder that holds no repository is on the Repository page, with the way to make it one");
  {
    const folderRepos = [
      ...REPOS,
      { path: "/work/SubtitleMaker", name: "SubtitleMaker", profile_id: "p2", profile_name: "Work", profile_email: "me@work.test", kind: "folder" },
      { path: "/repos/gitswitch/docs", name: "docs", profile_id: "p2", profile_name: "Work", profile_email: "me@work.test", kind: "folder", inside: "/repos/gitswitch" },
    ];
    const page = await open(SCENARIOS.clean, { repos: folderRepos, storage: { "repo.path": "/work/SubtitleMaker" } });
    await page.waitForFunction(() => !!document.querySelector("[data-not-a-repository]"), { timeout: 5000 }).catch(() => null);
    ok(
      "selected, it gets a card saying why it is listed, not tabs that would fail",
      (await page.evaluate(() => document.querySelector('[data-not-a-repository="folder"]')?.innerText ?? "")).includes("SubtitleMaker isn’t a git repository yet") &&
        !(await page.$('[aria-label="Repository tabs"]')) &&
        !(await text(page)).includes("is not a git repository"),
      await page.evaluate(() => document.querySelector("[data-not-a-repository]")?.innerText ?? "no card")
    );
    ok("  naming whose folder it is and the identity it will commit with", (await text(page)).includes("Work’s folders") && (await text(page)).includes("me@work.test"));
    await page.evaluate(() => [...document.querySelectorAll("label")].find((l) => l.innerText.trim() === "Repository").parentElement.querySelector("button").click());
    await page.waitForFunction(() => !!document.querySelector('input[aria-label="Search repositories"]'), { timeout: 4000 }).catch(() => null);
    const notes = await page.evaluate(() =>
      [...document.querySelectorAll("button")].filter((b) => b.querySelector("[data-option-note]")).map((b) => b.innerText.replace(/\s+/g, " ").trim())
    );
    ok("  in the picker it says what it is", notes.some((n) => n.includes("SubtitleMaker") && n.includes("not a repository yet")) && notes.some((n) => n.includes("docs") && n.includes("inside a repository")), JSON.stringify(notes));
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.querySelector("[data-make-repository]")?.click());
    await page.waitForFunction(() => !document.querySelector("[data-not-a-repository]") && !!document.querySelector('[aria-label="Repository tabs"]'), { timeout: 5000 }).catch(() => null);
    const made = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "repo_init").map((c) => c.args));
    ok("Make it a repository asks for exactly that folder, and the page shows it as one", JSON.stringify(made) === JSON.stringify([{ path: "/work/SubtitleMaker" }]) && !!(await page.$('[aria-label="Repository tabs"]')), JSON.stringify(made));
    const said = await page.evaluate(() => [...document.querySelectorAll("[data-toast]")].map((t) => t.innerText).join(" | "));
    ok("  and says what it made", said.includes("SubtitleMaker is now a git repository") && said.includes("Branch main") && said.includes("Work's identity (me@work.test)"), said);
    await page.close();

    const inner = await open(SCENARIOS.clean, { repos: folderRepos, storage: { "repo.path": "/repos/gitswitch/docs" } });
    await inner.waitForFunction(() => !!document.querySelector('[data-not-a-repository="inside"]'), { timeout: 5000 }).catch(() => null);
    ok("a profile folder inside a repository says so, and offers that repository", (await text(inner)).includes("inside the repository /repos/gitswitch") && !!(await inner.$("[data-open-enclosing]")) && !(await inner.$("[data-make-repository]")));
    await inner.evaluate(() => document.querySelector("[data-open-enclosing]")?.click());
    await inner.waitForFunction(() => !document.querySelector("[data-not-a-repository]"), { timeout: 5000 }).catch(() => null);
    ok("  which opens it, tabs and all", !!(await inner.$('[aria-label="Repository tabs"]')) && (await inner.evaluate(() => JSON.parse(localStorage.getItem("gitswitch:repo.path") ?? '""'))) === "/repos/gitswitch");
    await inner.close();
  }

  // -----------------------------------------------------------------
  section("Saving says what it changed");
  {
    const stamp = { created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
    const work = { id: "p2", name: "Work", git_name: "Work Person", git_email: "old@work.test", ssh_key_path: null, github_login: null, is_default: false, allow_push: true, signing_enabled: false, directories: ["/w/apps"], remote_patterns: [], ...stamp };
    const home = { id: "p1", name: "Home", git_name: "Me", git_email: "me@home.test", ssh_key_path: null, github_login: null, is_default: true, allow_push: true, signing_enabled: false, directories: ["/w/shared"], remote_patterns: [], ...stamp };
    const toasts = (pg) => pg.evaluate(() => [...document.querySelectorAll("[data-toast]")].map((t) => t.innerText).join("\n---\n"));
    const states = { "/w/SubtitleMaker": { kind: "no-repo" }, "/w/shared": { kind: "contains-repos", count: 3 } };

    const page = await openProfilePage(browser, server, { path: "/profile/p2/edit", profiles: [work, home], folderStates: states });
    await page.waitForFunction(() => document.querySelector('input[placeholder="your@email.com"]')?.value === "old@work.test", { timeout: 5000 }).catch(() => null);
    const email = await page.$('input[placeholder="your@email.com"]');
    await email.click({ clickCount: 3 });
    await email.type("new@work.test");
    for (const d of ["/w/SubtitleMaker", "/w/shared"]) {
      await page.type('input[placeholder="…or type a path, e.g. ~/projects/work"]', d);
      await page.keyboard.press("Enter");
    }
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Update Profile")?.click());
    await page.waitForFunction(() => [...document.querySelectorAll("[data-toast]")].some((t) => t.innerText.includes("updated")), { timeout: 5000 }).catch(() => null);
    let t = await toasts(page);
    ok("the profile's confirmation lists what the save changed", t.includes("Profile “Work” updated") && t.includes("Commit email: old@work.test → new@work.test") && t.includes("Folder added: /w/SubtitleMaker"), t);
    ok("  a folder taken from another profile says which", t.includes("Folder added: /w/shared (moved here from “Home”)"), t);
    ok("  a folder with no repository says where it will be", t.includes("SubtitleMaker holds no git repository yet") && !t.includes("shared holds"), t);
    ok("  and nothing that stayed the same is listed", !t.includes("Name:") && !t.includes("SSH key") && !t.includes("Pushes"), t);
    await sleep(3700);
    ok("  a confirmation with lines to read stays past the usual 3.2 seconds", (await toasts(page)).includes("Profile “Work” updated"));
    await page.close();

    const same = await openProfilePage(browser, server, { path: "/profile/p2/edit", profiles: [work, home] });
    await same.waitForFunction(() => document.querySelector('input[placeholder="your@email.com"]')?.value === "old@work.test", { timeout: 5000 }).catch(() => null);
    await same.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Update Profile")?.click());
    await same.waitForFunction(() => [...document.querySelectorAll("[data-toast]")].some((x) => x.innerText.includes("Profile “Work”")), { timeout: 5000 }).catch(() => null);
    t = await toasts(same);
    ok("saving with no change says so", t.includes("Profile “Work” saved. Nothing changed."), t);
    await same.close();

    const created = await openProfilePage(browser, server, { path: "/profile/new", profiles: [home], folderStates: states });
    await created.waitForFunction(() => !!document.querySelector('input[placeholder="your@email.com"]'), { timeout: 5000 }).catch(() => null);
    await created.type('input[placeholder="e.g., Work, Personal, Open Source"]', "Side");
    await created.type('input[placeholder="Your git user.name"]', "Side Person");
    await created.type('input[placeholder="your@email.com"]', "side@example.test");
    await created.type('input[placeholder="…or type a path, e.g. ~/projects/work"]', "/w/SubtitleMaker");
    await created.keyboard.press("Enter");
    await created.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Create Profile")?.click());
    await created.waitForFunction(() => [...document.querySelectorAll("[data-toast]")].some((x) => x.innerText.includes("created")), { timeout: 5000 }).catch(() => null);
    t = await toasts(created);
    ok("a new profile's confirmation says what it was made with", t.includes("Profile “Side” created") && t.includes("Commits as Side Person <side@example.test>") && t.includes("Folder: /w/SubtitleMaker") && t.includes("SubtitleMaker holds no git repository yet"), t);
    await created.close();

    const dash = await openProfilePage(browser, server, { path: "/", profiles: [work, home] });
    await dash.waitForFunction(() => document.body.innerText.includes("Work"), { timeout: 5000 }).catch(() => null);
    await dash.evaluate(() => document.querySelector('button[title="Set as default"]')?.click());
    await dash.waitForFunction(() => [...document.querySelectorAll("[data-toast]")].some((x) => x.innerText.includes("default profile")), { timeout: 5000 }).catch(() => null);
    t = await toasts(dash);
    ok("making a profile the default says so, and what it means", t.includes("“Work” is now the default profile") && t.includes("Was “Home”") && t.includes("commit as Work Person <old@work.test>"), t);
    await dash.evaluate(() => [...document.querySelectorAll('button[title="Delete"]')][0]?.click());
    await dash.waitForFunction(() => document.body.innerText.includes("Delete Profile"), { timeout: 4000 }).catch(() => null);
    await dash.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Delete").pop()?.click());
    await dash.waitForFunction(() => [...document.querySelectorAll("[data-toast]")].some((x) => x.innerText.includes("deleted")), { timeout: 5000 }).catch(() => null);
    t = await toasts(dash);
    const goneId = await dash.evaluate(() => window.__CALLS__.find((c) => c.cmd === "delete_profile")?.args?.id);
    const gone = goneId === "p2" ? { name: "Work", dir: "/w/apps" } : { name: "Home", dir: "/w/shared" };
    ok("deleting a profile says which folders have no profile now", t.includes(`Profile “${gone.name}” deleted`) && t.includes(`${gone.dir} no longer has a profile`), t);
    await dash.close();
  }

  // -----------------------------------------------------------------
  section("GitHub CLI accounts: removing one");
  {
    const clickText = (page, label) =>
      page.evaluate((l) => {
        const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === l);
        if (!b) return false;
        b.click();
        return true;
      }, label);
    const openRemove = (page) => page.evaluate(() => document.querySelector('button[title="Remove this account from the GitHub CLI"]')?.click());
    {
      const page = await openAuthPage(browser, server, { ghAccounts: ["alice", "bob"], logoutError: "Command execution error: gh logout failed for alice: no accounts matched that criteria" });
      await page.waitForFunction(() => document.body.innerText.includes("alice"), { timeout: 4000 });
      await openRemove(page);
      await sleep(200);
      await clickText(page, "Remove Account");
      await sleep(400);
      const s = await text(page);
      ok("a failed removal says why, inside the dialog", s.includes("Remove GitHub Account?") && s.includes("no accounts matched that criteria"), s.slice(0, 300));
      ok("  and Remove Account can be pressed again", await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Remove Account")?.disabled === false));
      await clickText(page, "Cancel");
      await sleep(200);
      await openRemove(page);
      await sleep(200);
      ok("  reopening the dialog starts clean", !(await text(page)).includes("no accounts matched"));
      await page.close();
    }
    {
      const page = await openAuthPage(browser, server, { ghAccounts: ["alice", "bob"] });
      await page.waitForFunction(() => document.body.innerText.includes("alice"), { timeout: 4000 });
      await openRemove(page);
      await sleep(200);
      await clickText(page, "Remove Account");
      await sleep(500);
      const s = await text(page);
      ok("a successful removal closes the dialog", !s.includes("Remove GitHub Account?"));
      ok("  and the list is read again, without the account", (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "gh_list_accounts").length)) >= 2 && !s.includes("alice") && s.includes("bob"));
      await page.close();
    }
  }

  section("GitHub CLI accounts: making another one active");
  {
    // The row of one login: the box holding its login and its buttons.
    const rowOf = (page, login) =>
      page.evaluate((l) => {
        const span = [...document.querySelectorAll("span.font-mono")].find((s) => s.textContent.trim().startsWith(l) && s.closest('[class*="rounded-lg"]')?.innerText.includes("Use this account"));
        return span ? span.closest('[class*="rounded-lg"]').innerText.replace(/\s+/g, " ") : "";
      }, login);
    const makeActive = (page, login) => page.evaluate((l) => document.querySelector(`button[title^="gh auth switch --hostname github.com --user ${l}"]`)?.click(), login);
    {
      const page = await openAuthPage(browser, server, { ghAccounts: ["alice", "bob"], ghActive: "alice" });
      await page.waitForFunction(() => document.body.innerText.includes("Make active"), { timeout: 4000 });
      ok("the login gh uses carries the Active badge and no switch", (await rowOf(page, "alice")).includes("Active") && !(await rowOf(page, "alice")).includes("Make active"), await rowOf(page, "alice"));
      ok("  the other login offers Make active", (await rowOf(page, "bob")).includes("Make active") && !(await rowOf(page, "bob")).includes("Active "), await rowOf(page, "bob"));
      ok("  and the card says what the active account is for", (await text(page)).includes("GitSwitch always says which account it is using"));
      await makeActive(page, "bob");
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "gh_auth_switch"), { timeout: 4000 });
      const asked = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "gh_auth_switch")?.args ?? null);
      ok("clicking it asks gh for that login on its host", JSON.stringify(asked) === JSON.stringify({ host: "github.com", login: "bob" }), JSON.stringify(asked));
      await page.waitForFunction(() => document.body.innerText.includes("is now the GitHub CLI's active account"), { timeout: 4000 }).catch(() => null);
      await sleep(300);
      ok("  the badge moves to it", (await rowOf(page, "bob")).includes("Active") && !(await rowOf(page, "alice")).includes("Active"), `${await rowOf(page, "alice")} | ${await rowOf(page, "bob")}`);
      ok("  and gh's own sentence is shown", (await text(page)).includes("bob is now the GitHub CLI's active account on github.com"));
      await page.close();
    }
    {
      const page = await openAuthPage(browser, server, { ghAccounts: ["alice", "bob"], ghActive: "alice", switchError: "Command execution error: gh could not make bob active on github.com: boom" });
      await page.waitForFunction(() => document.body.innerText.includes("Make active"), { timeout: 4000 });
      await makeActive(page, "bob");
      await page.waitForFunction(() => document.body.innerText.includes("gh could not make bob active"), { timeout: 4000 }).catch(() => null);
      const s = await text(page);
      ok("a switch gh refuses says why under the card", s.includes("gh could not make bob active on github.com: boom") && !s.includes("Command execution error"), s.slice(0, 200));
      ok("  and the badge stays where it was", (await rowOf(page, "alice")).includes("Active") && (await rowOf(page, "bob")).includes("Make active"));
      await page.close();
    }
    {
      const page = await openAuthPage(browser, server, { ghAccounts: ["alice", "bob"] });
      await page.waitForFunction(() => document.body.innerText.includes("Use this account"), { timeout: 4000 });
      const s = await text(page);
      ok("a gh that does not say which account is active shows neither badge nor switch", !s.includes("Make active") && !s.includes("Active") && s.includes("alice") && s.includes("bob"));
      await page.close();
    }
  }

  section("GitHub CLI accounts: signing in to gh from the app");
  {
    const press = (page, label) => page.evaluate((l) => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === l)?.click(), label);
    const called = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args ?? null), cmd);
    {
      const page = await openAuthPage(browser, server);
      await page.waitForFunction(() => document.body.innerText.includes("No gh accounts found"), { timeout: 4000 });
      const s = await text(page);
      ok("with no gh login, the card offers to sign in to gh here", s.includes("Sign in to GitHub CLI") && s.includes("Click Sign in to GitHub CLI"), s.slice(0, 300));
      await press(page, "Sign in to GitHub CLI");
      await page.waitForFunction(() => document.body.innerText.includes("C027-AF8F"), { timeout: 4000 }).catch(() => null);
      const t = await text(page);
      ok("  clicking it shows gh's one-time code", t.includes("C027-AF8F") && t.includes("Waiting for GitHub"), t.slice(0, 300));
      ok("  with Open GitHub and where to enter it", t.includes("Open GitHub") && t.includes("https://github.com/login/device"));
      ok("  gh was asked for the default host", JSON.stringify(await called(page, "gh_auth_login_start")) === JSON.stringify([{ host: null }]), JSON.stringify(await called(page, "gh_auth_login_start")));
      ok("  and the page waits on it", (await called(page, "gh_auth_login_wait")).length === 1);
      ok("  while it waits, a second sign-in cannot be started", await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Sign in to GitHub CLI")?.disabled === true));
      await press(page, "Cancel");
      await sleep(200);
      ok("Cancel ends gh's sign-in", (await called(page, "gh_auth_login_cancel")).length === 1);
      ok("  and takes the code off the page", !(await text(page)).includes("C027-AF8F"));
      // gh's answer arriving after Cancel changes nothing.
      await page.evaluate(() => window.__HELD__.gh_auth_login_wait?.res({ host: "github.com", login: "late" }));
      await sleep(200);
      ok("  a sign-in that finishes after Cancel says nothing", !(await text(page)).includes("Signed in to the GitHub CLI"));
      await page.close();
    }
    {
      const page = await openAuthPage(browser, server, { ghAccounts: ["alice"], ghActive: "alice", loginWait: { resolve: { host: "github.com", login: "newuser" } } });
      await page.waitForFunction(() => document.body.innerText.includes("Use this account"), { timeout: 4000 });
      await press(page, "Sign in to GitHub CLI");
      await page.waitForFunction(() => document.body.innerText.includes("Signed in to the GitHub CLI as newuser"), { timeout: 4000 }).catch(() => null);
      await sleep(200);
      const s = await text(page);
      ok("a finished sign-in names the account and that gh now uses it", s.includes("Signed in to the GitHub CLI as newuser. gh now uses it as its active account on github.com."), s.slice(0, 400));
      ok("  the list is read again and shows it, active", s.includes("newuser") && (await called(page, "gh_auth_accounts")).length >= 2);
      ok("  and the code is gone", !s.includes("C027-AF8F"));
      await page.close();
    }
    {
      const page = await openAuthPage(browser, server, { loginWait: { reject: "The code expired before it was entered on GitHub. Start the sign-in again for a new code." } });
      await page.waitForFunction(() => document.body.innerText.includes("No gh accounts found"), { timeout: 4000 });
      await press(page, "Sign in to GitHub CLI");
      await page.waitForFunction(() => document.body.innerText.includes("code expired"), { timeout: 4000 }).catch(() => null);
      const s = await text(page);
      ok("a code that expired says so in words, and the button is back", s.includes("The code expired before it was entered on GitHub") && !s.includes("Command execution error") && !s.includes("C027-AF8F"), s.slice(0, 300));
      await page.close();
    }
    {
      const page = await openAuthPage(browser, server, { loginStart: { reject: "The GitHub CLI (gh) isn't installed on this computer. Install it from https://cli.github.com, sign in with `gh auth login`, then try again." } });
      await page.waitForFunction(() => document.body.innerText.includes("No gh accounts found"), { timeout: 4000 });
      await press(page, "Sign in to GitHub CLI");
      await page.waitForFunction(() => document.body.innerText.includes("isn't installed"), { timeout: 4000 }).catch(() => null);
      const s = await text(page);
      ok("without gh on the computer, the click says so instead of waiting", s.includes("The GitHub CLI (gh) isn't installed") && !s.includes("Waiting for GitHub") && (await called(page, "gh_auth_login_wait")).length === 0, s.slice(0, 300));
      await page.close();
    }
  }

  section("GitHub sign-in: a way out of every wait");
  {
    const signIn = (page) => page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Sign in with GitHub")?.click());
    const polls = (page) => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "github_poll_token").length);
    {
      const page = await openAuthPage(browser, server, { codeHold: true });
      await signIn(page);
      await page.waitForFunction(() => document.body.innerText.includes("Requesting a sign-in code"), { timeout: 4000 });
      ok("while a sign-in code is requested, the page offers Cancel", await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Cancel")));
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Cancel")?.click());
      await sleep(300);
      const s = await text(page);
      ok("  Cancel there returns to both sign-in choices", s.includes("GitHub Device Authorization") && s.includes("Use GitHub CLI"));
      await page.evaluate(() => window.__HELD__.code?.res());
      await sleep(2500);
      ok("  a code that arrives after Cancel is neither shown nor polled for", !(await text(page)).includes("ABCD-1234") && (await polls(page)) === 0);
      await page.close();
    }
    {
      const page = await openAuthPage(browser, server, { codeHold: true });
      await signIn(page);
      await page.waitForFunction(() => document.body.innerText.includes("Requesting a sign-in code"), { timeout: 4000 });
      await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim().startsWith("Profiles"))?.click());
      await sleep(300);
      await page.evaluate(() => window.__HELD__.code?.res());
      await sleep(2500);
      ok("a code that arrives after the page is left starts no polling", (await polls(page)) === 0);
      await page.close();
    }
  }

  section("GitHub sign-in reaches Connected! through failures that are not GitHub's answer");
  {
    const user = { id: 4242, login: "octo-signin", name: "Octo Signin", email: null, avatar_url: "" };
    const page = await openAuthPage(browser, server, {
      polls: [
        { reject: "authorization_pending" },
        { reject: "Failed to poll for token: error sending request for url (https://github.com/login/oauth/access_token): operation timed out" },
        { reject: "GitHub returned 502 Bad Gateway: " },
        { reject: "slow_down" },
        { resolve: { access_token: "gho_test", token_type: "bearer", scope: "read:user" } },
      ],
      verifies: [{ reject: "HTTP request failed: connection reset" }, { resolve: user }],
    });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Sign in with GitHub")?.click());
    const stillTrying = await page.waitForFunction(() => document.body.innerText.includes("still trying"), { timeout: 8000 }).then(() => true).catch(() => false);
    ok("a check GitHub did not answer keeps the code on screen, and the page says it is still trying", stillTrying && (await text(page)).includes("ABCD-1234"));
    const connected = await page.waitForFunction(() => document.body.innerText.includes("Connected!"), { timeout: 30000 }).then(() => true).catch(() => false);
    const calls = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "github_poll_token" || c.cmd === "verify_github_token").map((c) => ({ cmd: c.cmd, at: c.at, token: c.args?.token })));
    const pollsAt = calls.filter((c) => c.cmd === "github_poll_token").map((c) => c.at);
    const verifies = calls.filter((c) => c.cmd === "verify_github_token");
    ok("the device-flow sign-in reaches Connected! with the account's login", connected && (await text(page)).includes("@octo-signin"));
    ok("  a timed-out check or a 502 while waiting does not end the sign-in", pollsAt.length === 5, String(pollsAt.length));
    ok("  after slow_down the next check waits at least 5 s longer", pollsAt.length === 5 && pollsAt[4] - pollsAt[3] >= 5500, String(pollsAt[4] - pollsAt[3]));
    ok("  a token GitHub granted is checked again, not polled for again", verifies.length === 2 && verifies.every((v) => v.token === "gho_test") && pollsAt.length === 5);
    await page.close();
  }

  section("A GitHub sign-in fills a profile later, as a gh login does");
  {
    const user = { id: 4242, login: "octo-signin", name: "Octo Signin", email: null, avatar_url: "" };
    const page = await openAuthPage(browser, server, {
      keepStorage: true,
      kept: ["octo-signin"],
      polls: [{ resolve: { access_token: "gho_test", token_type: "bearer", scope: "read:user" } }],
      verifies: [{ resolve: user }],
    });
    const field = (label) =>
      page.evaluate((l) => [...document.querySelectorAll("label")].find((x) => x.innerText.trim() === l)?.parentElement.querySelector("input")?.value ?? null, label);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Sign in with GitHub")?.click());
    await page.waitForFunction(() => document.body.innerText.includes("Connected!"), { timeout: 8000 });
    ok("the sign-in itself is kept — through the backend, with the token GitHub granted", await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "github_signin_keep" && c.args?.token === "gho_test")));
    ok("  and the Connected screen says what that gives", (await text(page)).includes("keeps the sign-in in this computer's keychain"));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Create Profile from GitHub")?.click());
    await page.waitForFunction(() => [...document.querySelectorAll("label")].some((l) => l.innerText.trim() === "Git Email"), { timeout: 4000 });
    await sleep(300);
    ok("Create Profile from GitHub fills the login and the no-reply email, as the form's autofill does",
      (await field("Git Username")) === "octo-signin" && (await field("Git Email")) === "4242+octo-signin@users.noreply.github.com",
      `${await field("Git Username")} / ${await field("Git Email")}`);
    ok("  the account is preselected in Autofill from GitHub", (await text(page)).includes("octo-signin · signed in with GitHub"));
    await page.goto(`${server.url}/profile/new`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => document.body.innerText.toLowerCase().includes("autofill from github"), { timeout: 4000 }).catch(() => null);
    ok("with no gh login, the profile form offers Autofill from the account signed in with GitHub", (await text(page)).toLowerCase().includes("autofill from github"));
    await page.evaluate(() => {
      const card = [...document.querySelectorAll("div")].find((d) => d.innerText.toLowerCase().startsWith("autofill from github"));
      card?.querySelector("button")?.click();
    });
    await sleep(250);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("octo-signin · signed in with GitHub") && b.closest(".absolute"))?.click());
    await sleep(500);
    ok("  picking it fills the same login and email", (await field("Git Username")) === "octo-signin" && (await field("Git Email")) === "4242+octo-signin@users.noreply.github.com");
    ok("  without asking gh for a token", !(await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "gh_get_token"))));
    await page.goto(`${server.url}/github`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => document.body.innerText.includes("Signed in with GitHub on this computer"), { timeout: 4000 }).catch(() => null);
    ok("the sign-in is listed on the GitHub page after a reload", (await text(page)).includes("Signed in with GitHub on this computer") && (await text(page)).includes("octo-signin"));
    ok("  as kept in the keychain", (await text(page)).includes("Sign-in kept in the keychain"));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Forget")?.click());
    await sleep(300);
    ok("  Forget forgets the kept sign-in as well", await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "github_signin_forget" && c.args?.login === "octo-signin")));
    await page.goto(`${server.url}/profile/new`, { waitUntil: "networkidle0" });
    await sleep(400);
    ok("  and once forgotten, the form no longer offers it", !(await text(page)).toLowerCase().includes("autofill from github"));
    await page.close();
  }

  {
    // A credential store that refuses: the sign-in still connects, and says
    // what is missing without it.
    const user = { id: 4242, login: "octo-signin", name: "Octo Signin", email: null, avatar_url: "" };
    const page = await openAuthPage(browser, server, {
      keepError: "Command execution error: The system's credential store refused it: no keychain",
      polls: [{ resolve: { access_token: "gho_test", token_type: "bearer", scope: "read:user" } }],
      verifies: [{ resolve: user }],
    });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Sign in with GitHub")?.click());
    await page.waitForFunction(() => document.body.innerText.includes("Connected!"), { timeout: 8000 }).catch(() => null);
    const s = await text(page);
    ok("a sign-in the keychain refused still connects, and says repositories and keys need gh for it", s.includes("Connected!") && s.includes("could not be kept on this computer") && s.includes("no keychain"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Autofill fills the account's own git identity");
  {
    const scoped = { id: 42, login: "octo-home", name: "Octo Home", email: null, avatar_url: "", emails: ["me@home.test", "alt@home.test"], primary_email: "me@home.test", email_scope_missing: false };
    const unscoped = { ...scoped, emails: [], primary_email: null, email_scope_missing: true };
    const pick = async (page, login) => {
      await page.waitForFunction(() => document.body.innerText.toLowerCase().includes("autofill from github"), { timeout: 5000 }).catch(() => null);
      await page.evaluate(() => {
        const card = [...document.querySelectorAll("div")].find((d) => d.innerText.toLowerCase().startsWith("autofill from github"));
        card?.querySelector("button")?.click();
      });
      await sleep(250);
      await page.evaluate((l) => [...document.querySelectorAll(".absolute button")].find((b) => b.innerText.trim() === l)?.click(), login);
      await sleep(600);
    };
    const value = (page, placeholder) => page.evaluate((ph) => document.querySelector(`input[placeholder="${ph}"]`)?.value ?? null, placeholder);
    {
      const page = await openProfilePage(browser, server, { path: "/profile/new", ghAccounts: ["octo-home"], user: scoped });
      await pick(page, "octo-home");
      ok("the git username is the login, not the display name", (await value(page, "Your git user.name")) === "octo-home");
      ok("the git email is the account's primary address, not the no-reply one", (await value(page, "your@email.com")) === "me@home.test", await value(page, "your@email.com"));
      const t = await text(page);
      ok("  the no-reply and the other verified address are one click away", t.includes("42+octo-home@users.noreply.github.com") && t.includes("alt@home.test"));
      await page.close();
    }
    {
      const page = await openProfilePage(browser, server, { path: "/profile/new", ghAccounts: ["octo-home"], user: unscoped });
      await pick(page, "octo-home");
      ok("without user:email the page says how to share the private addresses", (await text(page)).includes("gh auth refresh -h github.com -s user:email"));
      await page.close();
    }
    {
      const stored = { id: "p1", name: "Home", git_name: "octo-home", git_email: "me@home.test", ssh_key_path: null, is_default: true, allow_push: true, signing_enabled: false, directories: [], remote_patterns: [], github_login: "octo-home", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
      const page = await openProfilePage(browser, server, { path: "/profile/p1/edit", profiles: [stored], ghAccounts: ["octo-home"], user: unscoped });
      await page.waitForFunction(() => document.querySelector('input[placeholder="your@email.com"]')?.value === "me@home.test", { timeout: 5000 }).catch(() => null);
      await pick(page, "octo-home");
      ok("re-picking a profile's own account keeps its stored address when the token cannot read the account's", (await value(page, "your@email.com")) === "me@home.test", await value(page, "your@email.com"));
      await page.close();
    }
  }

  // -----------------------------------------------------------------
  section("SSH Keys: a key made on an earlier visit can be registered from its row");
  {
    const clickText = (page, label) =>
      page.evaluate((l) => {
        const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === l);
        if (!b) return false;
        b.click();
        return true;
      }, label);
    const registerFromRow = async (page) => {
      await clickText(page, "Register");
      await sleep(250);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Select an account…"))?.click());
      await sleep(250);
      await page.evaluate(() => [...document.querySelectorAll(".absolute button")].find((b) => b.innerText.trim() === "alice")?.click());
      await sleep(200);
      // The panel's automatic route for a gh login.
      await page.evaluate(() => {
        const buttons = [...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Register with GitHub CLI" && !b.disabled);
        buttons[buttons.length - 1]?.click();
      });
      await sleep(600);
    };
    {
      const page = await openSshPage(browser, server);
      await registerFromRow(page);
      const call = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "gh_register_ssh_key")?.args ?? null);
      ok("a key from an earlier visit is registered from its row", call?.keyPath === "/home/me/.ssh/id_ed25519_gitswitch_work" && call?.account === "alice", JSON.stringify(call));
      ok("  and the row says which account it authenticates as", (await text(page)).includes("authenticates as") && (await text(page)).includes("alice"));
      await page.close();
    }
    {
      // A sign-in kept here never uploads a key: GitHub would mark it as
      // GitSwitch's, and organizations that restrict third-party apps hide
      // their private repositories from such keys. Add to GitHub instead.
      const page = await openSshPage(browser, server, { kept: ["octo-kept"] });
      await clickText(page, "Register");
      await sleep(250);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Select an account…"))?.click());
      await sleep(250);
      const offered = await page.evaluate(() => [...document.querySelectorAll(".absolute button")].map((b) => b.innerText.trim()));
      ok("a sign-in kept here is offered beside the gh logins", offered.includes("octo-kept (signed in here)") && offered.includes("alice"), JSON.stringify(offered));
      await page.evaluate(() => [...document.querySelectorAll(".absolute button")].find((b) => b.innerText.trim() === "octo-kept (signed in here)")?.click());
      await sleep(200);
      const labels = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.innerText.trim()));
      ok("  with it there is no automatic register, only Add to GitHub", labels.includes("Add to GitHub") && !labels.includes("Register with GitHub CLI"), JSON.stringify(labels.filter((l) => /Register|Add to GitHub/.test(l))));
      await clickText(page, "Add to GitHub");
      await sleep(400);
      const calls = await page.evaluate(() => window.__CALLS__.map((c) => c.cmd));
      ok("  Add to GitHub copies the key and opens GitHub, uploading nothing", calls.includes("get_public_key") && calls.includes("plugin:opener|open_url") && !calls.includes("gh_register_ssh_key"), JSON.stringify(calls.slice(-6)));
      const opened = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "plugin:opener|open_url")?.args ?? null);
      ok("  at GitHub's New SSH key page", JSON.stringify(opened ?? {}).includes("https://github.com/settings/ssh/new"), JSON.stringify(opened));
      await clickText(page, "Check");
      await sleep(400);
      ok("  Check names the account the key signs in as when it is not the one picked", (await text(page)).includes("This key signs in as alice, not octo-kept"));
      await page.close();
    }
    {
      // A gh login: Add to GitHub is still the main route, and Check
      // confirms the account.
      const page = await openSshPage(browser, server);
      await clickText(page, "Register");
      await sleep(250);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Select an account…"))?.click());
      await sleep(250);
      await page.evaluate(() => [...document.querySelectorAll(".absolute button")].find((b) => b.innerText.trim() === "alice")?.click());
      await sleep(200);
      await clickText(page, "Add to GitHub");
      await sleep(300);
      await clickText(page, "Check");
      await sleep(400);
      ok("a key added on GitHub by hand is confirmed by Check", (await text(page)).includes("Done: this key signs in as alice."));
      await page.close();
    }
    {
      const page = await openSshPage(browser, server, { register: { reject: "This gh login can't add SSH keys to alice. Grant it once with: gh auth refresh -h github.com -s admin:public_key, then press Register again." } });
      await registerFromRow(page);
      ok("a login without the key scope is told the command that fixes it", (await text(page)).includes("gh auth refresh"));
      await page.close();
    }
    {
      const page = await openSshPage(browser, server, { noClipboard: true });
      await clickText(page, "Copy public key");
      await sleep(400);
      ok("a copy that fails says so", (await text(page)).includes("Couldn't copy"));
      await page.close();
    }
    {
      const page = await openSshPage(browser, server);
      await page.type('input[placeholder="e.g., work, personal"]', "new");
      await page.type('input[placeholder="your@email.com"]', "me@example.test");
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("Generate Key"))?.click());
      await page.waitForFunction(() => document.body.innerText.includes("Next: Test Connection"), { timeout: 4000 }).catch(() => null);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Next: Test Connection"))?.click());
      await page.waitForFunction(() => document.body.innerText.includes("Test SSH Connection"), { timeout: 4000 }).catch(() => null);
      ok("the Test step has a way back", await clickText(page, "Back"));
      await sleep(250);
      ok("  to the key", (await text(page)).includes("Your Public Key"));
      await page.close();
    }
  }

  section("Auto Assign: a profile without a usable key is matched by its saved account");
  {
    const page = await openAutoAssignPage(browser, server, { width: 900 });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Scan")?.click());
    await page.waitForFunction(() => !!document.querySelector('[data-autoassign-found="2"]'), { timeout: 8000 }).catch(() => null);
    await sleep(300);
    const t = await text(page);
    ok("a profile without an SSH key is proposed through its saved GitHub account", t.includes("Bot (acme-bot · saved account)"), t.slice(t.indexOf("repos found"), t.indexOf("repos found") + 300));
    ok("  and the reason shows at 900 px", await page.evaluate(() => [...document.querySelectorAll("main span, main div")].some((el) => el.innerText.trim().startsWith("push · acme-bot") && el.getBoundingClientRect().width > 0)));
    ok("a repository no account can see says why", t.includes("no account has access"));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("Apply 1 assignment"))?.click());
    await sleep(500);
    const upd = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "update_profile").map((c) => c.args));
    ok("Apply assigns it to that profile", upd.some((a) => a.id === "pk" && (a.directories ?? []).includes("/w/widgets")), JSON.stringify(upd));
    await page.close();
  }

  section("Auto Assign: where it searches, each repository's path, and the ones already added labelled with their profile and account");
  {
    const page = await openAutoAssignPage(browser, server, { width: 1100, hold: true });
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Scan")?.click());
    await page.waitForFunction(() => (document.querySelector("[data-autoassign-progress]")?.innerText ?? "").includes("1,234 folders"), { timeout: 4000 }).catch(() => null);
    const prog = await page.evaluate(() => document.querySelector("[data-autoassign-progress]")?.innerText ?? "");
    ok("while it walks it says where: the folder, how many folders, how many found", prog.includes("Searching /w · 1,234 folders · 1 found"), prog);
    ok("  and the folder it is in now, below the one searched", (await page.evaluate(() => document.querySelector("[data-autoassign-place]")?.innerText ?? "")) === "in client/deep/folder");
    const scanArgs = (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "scan_repos_tracked").map((c) => c.args)))[0] ?? {};
    ok("  the scan is asked for that folder, under an id progress is polled with", scanArgs.root === "/w" && !!scanArgs.scanId && (await page.evaluate((id) => window.__CALLS__.some((c) => c.cmd === "find_repos_progress" && c.args.scanId === id), scanArgs.scanId)), JSON.stringify(scanArgs));
    await (await button(page, "Stop"))?.click();
    await sleep(200);
    ok("Stop cancels that scan, and says nothing was changed", (await page.evaluate((id) => window.__CALLS__.some((c) => c.cmd === "find_repos_cancel" && c.args.scanId === id), scanArgs.scanId)) && (await text(page)).includes("Stopped. Nothing was changed"));
    await page.evaluate(() => window.__RELEASE_SCAN__?.());
    await sleep(400);
    ok("  what the stopped scan answers later is dropped", !(await page.$("[data-autoassign-found]")) && (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "get_profiles").length)) === 0);
    await page.close();

    const REPOS = [
      { path: "/w/widgets", remote_url: "git@github.com:acme/widgets.git", owner: "acme", name: "widgets" },
      { path: "/w/secret", remote_url: "git@github.com:acme/secret.git", owner: "acme", name: "secret" },
      { path: "/w/team/tool", remote_url: "git@github.com:acme/tool.git", owner: "acme", name: "tool" },
      { path: "/w/moved", remote_url: "git@github.com:acme/moved.git", owner: "acme", name: "moved" },
      { path: "/w/local", remote_url: "", owner: "", name: "" },
    ];
    const full = await openAutoAssignPage(browser, server, {
      width: 1100,
      repos: REPOS,
      dirs: { p1: ["/w/secret"], pk: ["/w/widgets", "/w/moved"] },
      push: { "acme/widgets": ["acme-bot"], "acme/tool": ["me-personal"], "acme/moved": ["me-personal"] },
    });
    await full.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Scan")?.click());
    await full.waitForFunction(() => !!document.querySelector('[data-autoassign-found="5"]'), { timeout: 8000 }).catch(() => null);
    const head = await full.evaluate(() => document.querySelector("[data-autoassign-found]")?.innerText ?? "");
    ok("the results say how many and in which folder", head.endsWith("in /w") && /5 repos found/i.test(head), head);
    ok("  and what the search passed over", (await text(full)).includes("Searched 42 folders, up to five levels deep."));
    const row = (p) => full.evaluate((p) => document.querySelector(`[data-autoassign-row="${p}"]`)?.innerText.replace(/\s+/g, " ") ?? "", p);
    const path = (p) => full.evaluate((p) => document.querySelector(`[data-autoassign-row="${p}"] [data-autoassign-path]`)?.innerText ?? "", p);
    ok("each repository shows its whole path, the folder searched dimmed", (await path("/w/team/tool")) === "/w/team/tool" && (await path("/w/widgets")) === "/w/widgets" && (await full.evaluate(() => document.querySelector('[data-autoassign-row="/w/team/tool"] [data-autoassign-path] .text-zinc-400')?.innerText)) === "team/tool");
    ok("  with the whole path on hover", (await full.evaluate(() => document.querySelector('[data-autoassign-row="/w/team/tool"] [data-autoassign-path]')?.getAttribute("title"))) === "/w/team/tool");
    ok("one already in the right profile: 'Already in Bot (acme-bot)', and the check", (await row("/w/widgets")).includes("Already in Bot (acme-bot)") && !!(await full.$('[data-autoassign-row="/w/widgets"] [aria-label="already assigned correctly"]')), await row("/w/widgets"));
    ok("one in a profile that nothing can be checked for: 'In Personal (me-personal)'", (await row("/w/secret")).includes("In Personal (me-personal)") && !(await row("/w/secret")).includes("Already in"), await row("/w/secret"));
    ok("one in a profile whose account cannot push to it: says where it is and where Apply moves it", (await row("/w/moved")).includes("In Bot (acme-bot) now → Apply moves it to Personal (me-personal)"), await row("/w/moved"));
    ok("  one in no profile has no such label", !(await row("/w/team/tool")).includes("Already in") && !(await row("/w/team/tool")).includes(" now →"));
    const chip = (k) => full.evaluate((k) => document.querySelector(`[data-autoassign-chip="${k}"]`)?.innerText ?? "", k);
    ok("the chips count: to assign, already assigned, not assignable", (await chip("all")) === "All 5" && (await chip("assign")) === "To assign 2" && (await chip("assigned")) === "Already assigned 2" && (await chip("none")) === "Not assignable 1", [await chip("all"), await chip("assign"), await chip("assigned"), await chip("none")].join(" | "));
    await full.evaluate(() => document.querySelector('[data-autoassign-chip="assigned"]')?.click());
    await sleep(150);
    ok("  a chip shows only its rows", JSON.stringify(await full.evaluate(() => [...document.querySelectorAll("[data-autoassign-row]")].map((r) => r.dataset.autoassignRow))) === JSON.stringify(["/w/widgets", "/w/secret"]));
    await full.evaluate(() => document.querySelector('[data-autoassign-chip="all"]')?.click());
    await sleep(150);
    await full.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("Apply 2 assignments"))?.click());
    await sleep(500);
    const upd = await full.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "update_profile").map((c) => c.args));
    ok("Apply is as before: the two to assign go to the profile whose account can push", upd.length === 1 && upd[0].id === "p1" && JSON.stringify(upd[0].directories) === JSON.stringify(["/w/secret", "/w/team/tool", "/w/moved"]), JSON.stringify(upd));
    await full.close();
  }

  section("Leaving a page and coming back keeps where you were");
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Changes"), { timeout: 4000 });
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("History"))?.click());
    await sleep(400);
    await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim().startsWith("Doctor"))?.click());
    await sleep(400);
    await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim().startsWith("Repository"))?.click());
    await sleep(500);
    ok("coming back to Repository opens the tab you left, History — not Changes", (await page.evaluate(() => location.pathname)) === "/repo/history");
    await page.close();
  }
  {
    const WORK = { id: "p2", name: "Work", git_name: "Me At Work", git_email: "me@work.test", ssh_key_path: "/Users/me/.ssh/id_work", is_default: false, allow_push: true, signing_enabled: false, directories: ["/work"], remote_patterns: [], github_login: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
    const page = await openClonePage(browser, server, { profiles: [WORK] });
    await page.evaluate(() => {
      const label = [...document.querySelectorAll("label")].find((l) => l.innerText.trim() === "Clone as");
      label?.parentElement.querySelector("button")?.click();
    });
    await sleep(250);
    await page.evaluate(() => [...document.querySelectorAll(".absolute button")].find((b) => b.innerText.trim().startsWith("Work"))?.click());
    await sleep(200);
    await page.type('input[placeholder="Defaults to the repo name"]', "data-work");
    await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim().startsWith("Doctor"))?.click());
    await sleep(400);
    await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim().startsWith("Clone"))?.click());
    await sleep(500);
    const asLabel = await page.evaluate(() => [...document.querySelectorAll("label")].find((l) => l.innerText.trim() === "Clone as")?.parentElement.querySelector("button")?.innerText.trim() ?? "");
    const folder = await page.evaluate(() => document.querySelector('input[placeholder="Defaults to the repo name"]')?.value ?? "");
    ok("Clone as and the folder name are what you chose, after visiting another page", asLabel.startsWith("Work") && folder === "data-work", `${asLabel} / ${folder}`);
    await page.close();
  }

  section("Doctor: the GitHub access check");
  {
    const page = await open(SCENARIOS.clean);
    await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim().startsWith("Doctor"))?.click());
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Check now"), { timeout: 4000 }).catch(() => null);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Check now")?.click());
    await page.waitForFunction(() => document.body.innerText.includes("@octo cannot see acme/app"), { timeout: 4000 }).catch(() => null);
    ok("Doctor's access check lists what it found", (await text(page)).includes("@octo cannot see acme/app"));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Run checks")?.click());
    await sleep(700);
    ok("  a re-run of the other checks keeps it", (await text(page)).includes("@octo cannot see acme/app"));
    ok("  and the access check can be run again", (await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Check again"))) === true);
    await page.close();
  }

  section("Ports: a task manager for listening ports");
  // Helpers: a program's row by its shown name, its cells, and clicking inside it.
  const ptRow = (page, title) =>
    page.evaluate((title) => {
      const row = [...document.querySelectorAll("[data-program]")].find((r) => r.querySelector("span")?.innerText === title || r.innerText.split("\n")[0].trim() === title || r.innerText.startsWith(title));
      if (!row) return null;
      return {
        text: row.innerText,
        expanded: row.getAttribute("aria-expanded") === "true",
        buttons: [...row.querySelectorAll("button")].map((b) => ({ t: b.innerText.trim(), d: b.disabled, label: b.getAttribute("aria-label") })),
        locked: row.querySelector("[title] svg")?.parentElement?.getAttribute("title") ?? null,
      };
    }, title);
  const ptClick = (page, title, label) =>
    page.evaluate((title, label) => {
      const row = [...document.querySelectorAll("[data-program]")].find((r) => r.innerText.startsWith(title));
      const b = row && [...row.querySelectorAll("button")].find((x) => x.innerText.trim() === label || x.getAttribute("aria-label") === label);
      if (!b) return false;
      b.click();
      return true;
    }, title, label);
  const ptOpen = (page, title) =>
    page.evaluate((title) => {
      const row = [...document.querySelectorAll("[data-program]")].find((r) => r.innerText.startsWith(title));
      row?.click();
      return !!row;
    }, title);
  const ptTitles = (page) => page.evaluate(() => [...document.querySelectorAll("[data-program]")].map((r) => r.innerText.split("\n")[0].trim()));
  const ptGroups = (page) => page.evaluate(() => [...document.querySelectorAll("[data-nav^='s:']")].map((b) => ({ t: b.innerText.trim(), open: b.closest("[role=row]").getAttribute("aria-expanded") === "true" })));
  const ptDialog = (page) => page.evaluate(() => document.querySelector('[role="dialog"]')?.innerText ?? "");
  const ptDialogClick = (page, label) => page.evaluate((label) => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.innerText.trim() === label)?.click(), label);
  const ptCalls = (page, cmd) => page.evaluate((cmd) => window.__CALLS__.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
  {
    const page = await openPortsPage(browser, server);
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    let s = await text(page);
    ok("the page says how many programs use how many ports, and how many the person can end", s.includes("6 programs are using 7 ports on this Mac · you can end 3"), s.slice(0, 200));
    ok("  my repositories' programs only, at first, when any row has one — and the switch says so", JSON.stringify(await ptTitles(page)) === JSON.stringify(["Node.js"]) && s.includes("1 of 6 programs") && (await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Only my repositories")?.getAttribute("aria-pressed"))) === "true", JSON.stringify(await ptTitles(page)));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Only my repositories")?.click());
    await sleep(200);
    const heads = await ptGroups(page);
    ok("switched off: four groups in Task Manager's order — apps, containers, services, the system", heads.map((h) => h.t.split(" (")[0]).join(" | ") === "Apps | Docker containers | Services and other users' programs | macOS", JSON.stringify(heads));
    ok("  the system's own group starts folded, the rest open", heads.map((h) => h.open).join() === "true,true,true,false", JSON.stringify(heads));
    ok("  one row per program: node's two ports are one row, named the way people know it", (await ptTitles(page)).filter((t) => t === "Node.js").length === 1 && (await ptRow(page, "Node.js"))?.text.includes("18789") && (await ptRow(page, "Node.js"))?.text.includes("18791"), JSON.stringify(await ptTitles(page)));
    ok("  with its memory, CPU and start", (await ptRow(page, "Node.js"))?.text.includes("120 MB") && (await ptRow(page, "Node.js"))?.text.includes("1.5%"), (await ptRow(page, "Node.js"))?.text);
    ok("  a database is named for what it is, its file name beside it", (await ptRow(page, "MongoDB database"))?.text.includes("mongod"), JSON.stringify(await ptTitles(page)));
    ok("  launchd is in the folded macOS group, not on screen", !(await ptTitles(page)).includes("macOS service launcher") && heads.at(-1)?.t.startsWith("macOS (1)"));
    // Sorting.
    const appsOrder = async () => (await ptTitles(page)).filter((t) => ["Node.js", "MongoDB database", "Python"].includes(t));
    ok("by name at first", JSON.stringify(await appsOrder()) === JSON.stringify(["MongoDB database", "Node.js", "Python"]), JSON.stringify(await appsOrder()));
    await page.evaluate(() => [...document.querySelectorAll("[role=columnheader] button")].find((b) => b.innerText.startsWith("Memory"))?.click());
    await sleep(150);
    ok("Memory sorts the biggest first, within each group", JSON.stringify(await appsOrder()) === JSON.stringify(["Node.js", "MongoDB database", "Python"]) && (await page.evaluate(() => [...document.querySelectorAll("[role=columnheader]")].find((h) => h.innerText.startsWith("Memory"))?.getAttribute("aria-sort"))) === "descending", JSON.stringify(await appsOrder()));
    await page.evaluate(() => [...document.querySelectorAll("[role=columnheader] button")].find((b) => b.innerText.startsWith("Memory"))?.click());
    await sleep(150);
    ok("  and again the smallest first", JSON.stringify(await appsOrder()) === JSON.stringify(["Python", "MongoDB database", "Node.js"]), JSON.stringify(await appsOrder()));
    ok("  remembered for the next visit", (await page.evaluate(() => localStorage.getItem("gitswitch:ports.sort"))) === JSON.stringify({ key: "memory", dir: "asc" }));
    await page.evaluate(() => [...document.querySelectorAll("[role=columnheader] button")].find((b) => b.innerText.startsWith("Name"))?.click());
    // Searching.
    await page.type('[aria-label="Search ports"]', "27017");
    await sleep(250);
    s = await text(page);
    ok("search finds a port's program", JSON.stringify(await ptTitles(page)) === JSON.stringify(["MongoDB database"]) && s.includes("1 of 6 programs"), JSON.stringify(await ptTitles(page)));
    await page.click('[aria-label="Search ports"]', { clickCount: 3 });
    await page.keyboard.type("8021");
    await sleep(250);
    ok("  even inside a folded group, which opens to show it", JSON.stringify(await ptTitles(page)) === JSON.stringify(["macOS service launcher"]), JSON.stringify(await ptTitles(page)));
    await page.keyboard.press("Escape");
    await sleep(200);
    ok("  Escape clears it", (await page.evaluate(() => document.querySelector('[aria-label="Search ports"]').value)) === "" && (await ptTitles(page)).length === 5, JSON.stringify(await ptTitles(page)));
    // Opening a row.
    await ptOpen(page, "Node.js");
    await sleep(200);
    s = await text(page);
    ok("a click opens the row: each port and who can reach it, its program, folder and repository", (await ptRow(page, "Node.js"))?.expanded && s.toLowerCase().includes("2 ports") && s.includes("This computer only") && s.includes("/opt/homebrew/bin/node") && s.includes("gitswitch · Kirmada") && s.includes("Open in GitSwitch"), s.slice(s.toLowerCase().indexOf("2 ports"), s.toLowerCase().indexOf("2 ports") + 300));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Open http://localhost:18789 in your browser")?.click());
    await sleep(150);
    ok("  Open sends localhost and the port to the browser", (await ptCalls(page, "plugin:opener|open_url")).some((a) => a?.url === "http://localhost:18789"), JSON.stringify(await ptCalls(page, "plugin:opener|open_url")));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Copy localhost:18791")?.click());
    await sleep(150);
    ok("  Copy puts the address on the clipboard", (await page.evaluate(() => window.__CLIPBOARD__)) === "localhost:18791");
    // End task asks first.
    ok("(End task on the Node.js row)", await ptClick(page, "Node.js", "End task"));
    await sleep(200);
    s = await ptDialog(page);
    ok("End task asks first, naming the program, its PID, its ports and where it came from", s.includes("End Node.js?") && s.includes("PID 725") && s.includes("18789, 18791") && s.includes("It was started from gitswitch."), s);
    ok("  and nothing has run yet", (await ptCalls(page, "ports_kill")).length === 0);
    const listsBefore = (await ptCalls(page, "ports_list")).length;
    await ptDialogClick(page, "End task");
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "ports_kill"), { timeout: 4000 }).catch(() => null);
    await sleep(300);
    const kill = (await ptCalls(page, "ports_kill"))[0];
    ok("  confirming ends it by PID and the process's own name, and the list is read again", kill?.pid === 725 && kill?.force === false && kill?.name === "node" && (await ptCalls(page, "ports_list")).length > listsBefore, JSON.stringify(kill));
    // Docker: through Docker, never a process kill.
    const docker = await ptRow(page, "webshop-proxy-1");
    ok("a container's row offers Stop, never End task", !!docker && docker.buttons.some((b) => b.t === "Stop" && !b.d) && !docker.buttons.some((b) => b.t === "End task"), JSON.stringify(docker));
    await ptClick(page, "webshop-proxy-1", "Stop");
    await sleep(200);
    ok("  which asks first", (await ptDialog(page)).includes("Stop container webshop-proxy-1 (project webshop)? Its published port 8080 will close."), await ptDialog(page));
    await ptDialogClick(page, "Stop container");
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "ports_container_stop"), { timeout: 4000 }).catch(() => null);
    const cs = (await ptCalls(page, "ports_container_stop"))[0];
    ok("  and stops that container by its id", cs?.id === "f50b929f94ba" && cs?.project === null, JSON.stringify(cs));
    // What can't be ended here says why and what to run.
    const pg = await ptRow(page, "PostgreSQL database");
    ok("another user's program has no End task: a lock and the reason", !!pg && !pg.buttons.some((b) => b.t === "End task") && pg.text.includes("Admin") && (pg.locked ?? "").startsWith("Owned by postgres"), JSON.stringify(pg));
    await ptOpen(page, "PostgreSQL database");
    await sleep(200);
    s = await text(page);
    ok("  opened, it says how to end it anyway, with the command to copy", s.includes("Owned by postgres — needs an administrator") && s.includes("To end it anyway, run this in Terminal:") && s.includes("sudo kill 1234"));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Copy the command")?.click());
    await sleep(150);
    ok("  and Copy takes the command", (await page.evaluate(() => window.__CLIPBOARD__)) === "sudo kill 1234");
    await page.close();
  }
  {
    // The right-click menu and the keyboard.
    const page = await openPortsPage(browser, server, { storage: { "ports.onlyMine": false } });
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    const at = await page.evaluate(() => {
      const r = [...document.querySelectorAll("[data-program]")].find((x) => x.innerText.startsWith("Node.js")).getBoundingClientRect();
      return { x: r.left + 120, y: r.top + r.height / 2 };
    });
    await page.mouse.click(at.x, at.y, { button: "right" });
    await sleep(200);
    const items = await page.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].map((b) => b.innerText.trim()));
    ok("a right-click opens the program's menu: end it, open or copy its address, its PID, its folder, its repository, a web search", ["End task…", "Open localhost:18789 in browser", "Open localhost:18791 in browser", "Copy localhost:18789", "Copy PID 725", "Show program file", "Show its folder", "Open gitswitch in GitSwitch", "Search online"].every((x) => items.includes(x)), JSON.stringify(items));
    ok("  the first item has the keyboard", (await page.evaluate(() => document.activeElement?.innerText.trim())) === "End task…");
    await page.keyboard.press("ArrowDown");
    ok("  arrows move through it", (await page.evaluate(() => document.activeElement?.innerText.trim())) === "Open localhost:18789 in browser");
    await page.keyboard.press("Escape");
    await sleep(150);
    ok("  Escape closes it and gives the keyboard back to the row", (await page.evaluate(() => document.querySelectorAll("[role=menu]").length)) === 0 && (await page.evaluate(() => document.activeElement?.getAttribute("data-program"))) === "p:725");
    // A row that can't be ended: the menu says why, greyed.
    await page.evaluate(() => [...document.querySelectorAll("[data-program]")].find((x) => x.innerText.startsWith("PostgreSQL"))?.querySelector("[data-more]")?.click());
    await sleep(200);
    const locked = await page.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].map((b) => ({ t: b.innerText.trim(), d: b.getAttribute("aria-disabled"), title: b.title })));
    ok("  ⋯ on a program GitSwitch may not end: End task greyed with the reason, the command to copy offered", locked.some((i) => i.t === "End task…" && i.d === "true" && i.title.startsWith("Owned by postgres")) && locked.some((i) => i.t === "Copy the administrator command"), JSON.stringify(locked));
    await page.keyboard.press("Escape");
    await sleep(100);
    // Keyboard: arrows walk rows and groups; Delete asks to end; Enter opens.
    await page.evaluate(() => [...document.querySelectorAll("[data-program]")].find((x) => x.innerText.startsWith("MongoDB"))?.focus());
    await page.keyboard.press("ArrowDown");
    ok("the arrows walk the rows", (await page.evaluate(() => document.activeElement?.innerText.split("\n")[0].trim())) === "Node.js");
    await page.keyboard.press("Enter");
    await sleep(150);
    ok("  Enter opens the row", (await ptRow(page, "Node.js"))?.expanded === true);
    await page.keyboard.press("ArrowLeft");
    await sleep(100);
    ok("  Left closes it", (await ptRow(page, "Node.js"))?.expanded === false);
    await page.keyboard.press("Delete");
    await sleep(200);
    ok("  Delete asks to end it, as in Task Manager", (await ptDialog(page)).includes("End Node.js?"));
    await page.keyboard.press("Escape");
    await ptDialogClick(page, "Cancel");
    await sleep(150);
    ok("  (and Cancel runs nothing)", (await ptCalls(page, "ports_kill")).length === 0);
    // Folding a group is remembered.
    await page.evaluate(() => [...document.querySelectorAll("[data-nav^='s:']")].find((b) => b.innerText.startsWith("Apps"))?.click());
    await sleep(150);
    ok("a group folds on a click", !(await ptTitles(page)).includes("Node.js"));
    const kept = JSON.parse((await page.evaluate(() => localStorage.getItem("gitswitch:ports.collapsed"))) ?? "{}");
    await page.close();
    const again = await openPortsPage(browser, server, { storage: { "ports.onlyMine": false, "ports.collapsed": kept } });
    await again.waitForFunction(() => document.querySelector("[data-nav^='s:']"), { timeout: 4000 }).catch(() => null);
    ok("  and stays folded next time", kept.app === true && !(await ptTitles(again)).includes("Node.js") && (await ptTitles(again)).includes("webshop-proxy-1"), JSON.stringify(kept));
    await again.close();
  }
  {
    // Pause holds the list still; Resume reads it at once.
    const page = await openPortsPage(browser, server, { storage: { "ports.onlyMine": false } });
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Pause")?.click());
    const before = (await ptCalls(page, "ports_list")).length;
    await sleep(5600);
    ok("Pause stops the 5-second updates", (await ptCalls(page, "ports_list")).length === before && (await text(page)).includes("paused"), String((await ptCalls(page, "ports_list")).length - before));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Resume")?.click());
    await sleep(300);
    ok("  Resume reads the list at once", (await ptCalls(page, "ports_list")).length === before + 1);
    await page.close();
  }
  {
    // End task the program ignored: Force end appears, says what it does, and sends force.
    const page = await openPortsPage(browser, server, { killResult: { pid: 725, ended: false, how: "term", group: true, message: "node (pid 725) ignored the stop request for 3 s — Force stop sends SIGKILL." } });
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    ok("(End task on the Node.js row)", await ptClick(page, "Node.js", "End task"));
    await sleep(200);
    await ptDialogClick(page, "End task");
    await page.waitForFunction(() => [...document.querySelectorAll("[data-program] button")].some((b) => b.innerText.trim() === "Force end"), { timeout: 4000 }).catch(() => null);
    ok("a program that ignored End task gets Force end on its row", await ptClick(page, "Node.js", "Force end"));
    await sleep(200);
    ok("  whose question says it ends it at once", (await ptDialog(page)).includes("SIGKILL") && (await ptDialog(page)).includes("Force end Node.js?"));
    await ptDialogClick(page, "Force end");
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "ports_kill").length >= 2, { timeout: 4000 }).catch(() => null);
    const forced = (await ptCalls(page, "ports_kill")).at(-1);
    ok("  and sends force", forced?.force === true && forced?.pid === 725, JSON.stringify(forced));
    await page.close();
  }
  {
    // Nothing from my folders: the empty state offers the rest of the machine.
    const page = await openPortsPage(browser, server, { rows: PORT_ROWS.filter((r) => !r.clone), storage: { "ports.onlyMine": true } });
    await page.waitForFunction(() => document.body.innerText.includes("Nothing is listening from your repositories' folders."), { timeout: 4000 }).catch(() => null);
    ok("with my folders holding nothing, the page says so and offers every program", (await text(page)).includes("Nothing is listening from your repositories' folders."));
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.startsWith("Show every program"))?.click());
    await sleep(200);
    ok("  and that link shows them", (await ptTitles(page)).includes("MongoDB database"));
    await page.close();
  }
  {
    // Windows: services by their names, Windows' own parts folded, and the administrator's command.
    const page = await openPortsPage(browser, server, { os: "windows", rows: WIN_PORT_ROWS, notes: ["Folders are not readable on Windows, so rows cannot be attributed to a repository yet."] });
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    let s = await text(page);
    const heads = await ptGroups(page);
    ok("on Windows: the PC, its apps, its services, and Windows itself folded", s.includes("5 programs are using 6 ports on this PC · you can end 1") && heads.map((h) => h.t.split(" (")[0]).join(" | ") === "Apps | Services | Windows" && heads.at(-1)?.open === false, JSON.stringify(heads));
    ok("  no 'Only my repositories' switch when nothing can be tied to a repository", !(await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Only my repositories"))));
    ok("  an app by its description, a service by its name", (await ptTitles(page)).join(" | ") === "Visual Studio Code | Apache | Challenge", JSON.stringify(await ptTitles(page)));
    ok("  Apache's two ports on one row, memory shown, CPU unknown", (await ptRow(page, "Apache"))?.text.includes("80") && (await ptRow(page, "Apache"))?.text.includes("443") && (await ptRow(page, "Apache"))?.text.includes("11 MB") && (await ptRow(page, "Apache"))?.text.includes("—"), (await ptRow(page, "Apache"))?.text);
    await ptOpen(page, "Apache");
    await sleep(200);
    s = await text(page);
    ok("  opened: its service, publisher and program file, and net stop to run as administrator", s.includes("Apache (Apache2.4)") && s.includes("Apache Software Foundation") && s.includes("C:\\Apache24\\bin\\httpd.exe") && s.includes('net stop "Apache2.4"') && s.includes("Run as administrator") && s.includes("starts again when Windows restarts"), s.slice(s.toLowerCase().indexOf("about"), s.toLowerCase().indexOf("about") + 500));
    await page.evaluate(() => [...document.querySelectorAll("[data-nav^='s:']")].find((b) => b.innerText.startsWith("Windows"))?.click());
    await sleep(150);
    ok("  Windows' group opened: a service host named by its service, the kernel named too", (await ptTitles(page)).includes("Service host: DNS Client") && (await ptTitles(page)).includes("Windows (kernel)"), JSON.stringify(await ptTitles(page)));
    await ptOpen(page, "Service host: DNS Client");
    await sleep(150);
    s = await text(page);
    ok("  a part of Windows says why it is left alone, and offers no command", s.includes("It belongs to Windows; ending it could make the system unstable.") && !s.includes("net stop \"Dnscache\""));
    await page.close();
  }
  {
    // Linux without root: a port whose program the system won't name.
    const page = await openPortsPage(browser, server, { os: "linux", rows: LINUX_PORT_ROWS, notes: [] });
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    ok("on Linux, a port with no program to name says what it usually is", (await ptTitles(page)).includes("Unknown program") && (await ptRow(page, "Unknown program"))?.text.includes("Hidden"), JSON.stringify(await ptTitles(page)));
    await ptOpen(page, "Unknown program");
    await sleep(150);
    const s = await text(page);
    ok("  opened: usually PostgreSQL, and the command that finds who holds it", s.includes("Port 5432 is usually PostgreSQL.") && s.includes("To see which program it is, run this in Terminal:") && s.includes("sudo ss -tulpn 'sport = :5432'"));
    ok("  a busy dev server's CPU in whole percent", (await ptRow(page, "Node.js"))?.text.includes("12%"));
    await page.close();
  }
  {
    // A narrow window: names keep their ports under them; nothing runs off the side.
    const page = await openPortsPage(browser, server, { width: 700, storage: { "ports.onlyMine": false } });
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    const over = await page.evaluate(() => { const m = document.querySelector("main"); return m.scrollWidth - m.clientWidth; });
    ok("at 700 px nothing runs off the side, and each name keeps its ports under it", over <= 0 && (await ptRow(page, "Node.js"))?.text.includes("18789, 18791"), String(over));
    await page.close();
  }
  {
    // A slow listing never stacks: one request in flight, ticks skipped meanwhile.
    const page = await openPortsPage(browser, server, { latency: 7000 });
    await sleep(11000);
    const n = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "ports_list").length);
    ok("a listing that takes 7 s is asked at most twice in 11 s — never stacked", n <= 2, String(n));
    await page.close();
  }

  section("Two copies of one repository");
  {
    const page = await open(SCENARIOS.clean, { workspace: WORKSPACE_TWO });
    await page.waitForFunction(() => document.body.innerText.includes("copies of"), { timeout: 4000 }).catch(() => null);
    const s = await text(page);
    const at = s.indexOf("copies of");
    ok("the strip names both copies — this one first — each with its branch and changes", s.includes("2 copies of acme/atlas among your repositories: Atlas_06-10-26_V1 (this one, main, 3 changed) · Atlas_08-10-26 (main, clean)"), s.slice(Math.max(0, at - 2), at + 140));
    ok("  no amber note while one copy is clean", !s.includes("Commits made in both will diverge"));
    const title = await page.evaluate(() => document.querySelector('[aria-label="Copies of this repository"]')?.getAttribute("title") ?? "");
    ok("  the row's title says what is left to the person", title.includes("never switches a branch, edits a port in your project, or renames containers"), title);
    const asked = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "workspace_info").map((c) => c.args.path));
    const before = (await asked()).length;
    ok("  it was read for the repository on screen", before >= 1 && (await asked()).every((p) => p === "/repos/gitswitch"), JSON.stringify(await asked()));
    await (await button(page, "Refresh")).click();
    await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "workspace_info").length > n, { timeout: 4000 }, before).catch(() => null);
    ok("  Refresh reads the copies again", (await asked()).length > before);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty, { workspace: WORKSPACE_TWO_DIRTY });
    await page.waitForFunction(() => document.body.innerText.includes("Both copies have"), { timeout: 4000 }).catch(() => null);
    const s = await text(page);
    ok("the same branch with changes in both → the amber note, verbatim from the backend", s.includes("Both copies have main checked out with uncommitted changes (Atlas_06-10-26_V1: 3 files, Atlas_08-10-26: 1 file). Commits made in both will diverge and the second push will be refused — work on a branch per copy."));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    const s = await text(page);
    ok("a repository cloned once has no copies row", !s.includes("among your repositories"));
    await page.close();
  }
  {
    // Inside a submodule scope the copies are the superproject's business: the row is hidden.
    const page = await open(SCENARIOS.submodules, { submodules: SUBMODULES, subInner: SUB_INNER, workspace: WORKSPACE_TWO, storage: { "repo.sub": "trident" } });
    await sleep(400);
    const s = await text(page);
    ok("inside a submodule scope the row is hidden", !s.includes("among your repositories"));
    await page.close();
  }
  {
    const page = await openReposPage(browser, server, { local: { clones: { "alice/a-1": "/w/a-1" }, owner_profiles: {}, org_ssh_users: {}, copies: { "alice/a-1": ["/w/a-1", "/w/other/a-1"] } } });
    await page.waitForFunction(() => document.body.innerText.includes("cloned ×2"), { timeout: 5000 }).catch(() => null);
    const s = await text(page);
    ok("the Repositories page marks a repository cloned twice", s.includes("cloned ×2"), s.slice(s.indexOf("a-1"), s.indexOf("a-1") + 80));
    const title = await page.evaluate(() => [...document.querySelectorAll("span[title]")].map((e) => e.title).find((t) => t.includes("/w/other/a-1")) ?? "");
    ok("  and names both folders", title.includes("/w/a-1") && title.includes("/w/other/a-1"), title);
    await page.close();
  }
  {
    const rows = [{ ...PORT_ROWS[0], copy: { rank: 2, of: 2, others: ["Atlas_06-10-26_V1"] } }];
    const page = await openPortsPage(browser, server, { rows });
    await page.waitForFunction(() => document.body.innerText.includes("copy 2 of 2"), { timeout: 4000 }).catch(() => null);
    const s = await text(page);
    ok("a Ports row from a copy says which copy it is", s.includes("copy 2 of 2"));
    const title = await page.evaluate(() => [...document.querySelectorAll("span[title]")].map((e) => e.title).find((t) => t.startsWith("The other copy")) ?? "");
    ok("  and names the other one", title.includes("Atlas_06-10-26_V1"), title);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("The workspace line");
  {
    const ports = { os: "macos", docker: "ok", took_ms: 1, notes: [], rows: [
      { ...PORT_ROWS[0], key: "tcp:3000:800", port: 3000, pid: 800, cwd: "/repos/gitswitch/apps/web", clone: { path: "/repos/gitswitch", name: "gitswitch", profile_name: "Kirmada" } },
      { ...PORT_ROWS[2], container: { ...PORT_ROWS[2].container, project: "atlas_08-10-26-2f9c1a7b" } },
      PORT_ROWS[1],
    ] };
    const page = await open(SCENARIOS.clean, { workspace: WORKSPACE_TWO_OFFSET, ports });
    await page.waitForFunction(() => document.body.innerText.includes("Workspace #"), { timeout: 4000 }).catch(() => null);
    let s = await text(page);
    const at = s.indexOf("Workspace #");
    ok("the line names the workspace, its Compose project and its offset", s.includes("Workspace #2f9c1a7b") && s.includes("Compose project atlas_08-10-26-2f9c1a7b") && s.includes("port offset 100"), s.slice(Math.max(0, at), at + 160));
    ok("  and counts the listeners from this checkout — a process in its folder and a container of its Compose project, not the rest", s.includes("2 listeners"), s.slice(Math.max(0, at), at + 160));
    const href = await page.evaluate(() => document.querySelector('a[title^="The Ports page"]')?.getAttribute("href") ?? "");
    ok("  (view) opens the Ports page filtered to this folder", href === "/ports?clone=%2Frepos%2Fgitswitch", href);
    const exportTitle = await page.evaluate(() => [...document.querySelectorAll("button[title]")].map((b) => b.title).find((t) => t.startsWith("export ")) ?? "");
    ok("  the export line carries the offset and the Compose project", exportTitle.startsWith("export GITSWITCH_PORT_OFFSET=100 COMPOSE_PROJECT_NAME=atlas_08-10-26-2f9c1a7b"), exportTitle);
    // Changing the offset.
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "change")?.click());
    await page.waitForSelector('[aria-label="Port offset"]', { timeout: 3000 }).catch(() => null);
    await page.click('[aria-label="Port offset"]', { clickCount: 3 });
    await page.type('[aria-label="Port offset"]', "300");
    await (await button(page, "Save")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "workspace_set_offset"), { timeout: 4000 }).catch(() => null);
    const call = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "workspace_set_offset").at(-1)?.args ?? null);
    ok("Save stores the chosen offset for this repository", JSON.stringify(call) === JSON.stringify({ path: "/repos/gitswitch", offset: 300 }), JSON.stringify(call));
    await page.waitForFunction(() => document.body.innerText.includes("port offset 300"), { timeout: 4000 }).catch(() => null);
    s = await text(page);
    ok("  and the line shows it, with what does not change by itself", s.includes("port offset 300") && s.includes("Servers already running keep their ports"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, { workspace: WORKSPACE_TWO_OFFSET, offsetRefusal: "Atlas_06-10-26_V1 already uses port offset 0. Pick another, or change it there first." });
    await page.waitForFunction(() => document.body.innerText.includes("Workspace #"), { timeout: 4000 }).catch(() => null);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "change")?.click());
    await page.waitForSelector('[aria-label="Port offset"]', { timeout: 3000 }).catch(() => null);
    await page.click('[aria-label="Port offset"]', { clickCount: 3 });
    await page.type('[aria-label="Port offset"]', "0");
    await (await button(page, "Save")).click();
    await page.waitForFunction(() => document.body.innerText.includes("already uses port offset"), { timeout: 4000 }).catch(() => null);
    const s = await text(page);
    ok("an offset another copy uses is refused in the backend's words, without the error prefix", s.includes("Atlas_06-10-26_V1 already uses port offset 0. Pick another, or change it there first.") && !s.includes("Configuration error:"));
    ok("  and the editor stays open for another try", (await page.$('[aria-label="Port offset"]')) !== null);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    await page.waitForFunction(() => document.body.innerText.includes("Workspace #"), { timeout: 4000 }).catch(() => null);
    const s = await text(page);
    ok("the first copy says it keeps Compose's own name and has no export line", s.includes("Compose project: Compose's own name") && !s.includes("copy export line"));
    ok("  with the listing unread, it says so rather than showing a zero", s.includes("listeners not read"));
    await page.close();
  }
  {
    const page = await openPortsPage(browser, server, { query: "?clone=%2FUsers%2Fme%2FDocuments%2FAcme%2Fgitswitch", storage: { "ports.onlyMine": false } });
    await page.waitForFunction(() => document.querySelector("[data-program]"), { timeout: 4000 }).catch(() => null);
    const value = await page.evaluate(() => document.querySelector('[aria-label="Search ports"]')?.value ?? "");
    const titles = await page.evaluate(() => [...document.querySelectorAll("[data-program]")].map((r) => r.innerText.split("\n")[0].trim()));
    ok("the Ports page opened from the line searches for the folder", value === "/Users/me/Documents/Acme/gitswitch" && JSON.stringify(titles) === JSON.stringify(["Node.js"]) && (await text(page)).includes("1 of 6 programs"), `${value} / ${JSON.stringify(titles)}`);
    ok("  and leaves the address clean", (await page.evaluate(() => location.search)) === "");
    await page.close();
  }

  // -----------------------------------------------------------------
  section("A gitswitch:// link that started the app");
  {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.evaluateOnNewDocument(() => {
      window.__CALLS__ = [];
      localStorage.clear();
      window.__TAURI_INTERNALS__ = {
        transformCallback: () => 1,
        invoke: async (cmd, args) => {
          window.__CALLS__.push({ cmd, args });
          if (cmd === "plugin:event|listen") return 1;
          // The link came before the page listened: the backend kept it.
          if (cmd === "deep_link_take") return "/doctor";
          if (cmd === "get_profiles" || cmd.startsWith("doctor_check")) return [];
          return null;
        },
      };
    });
    await page.goto(`${server.url}/`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => location.pathname === "/doctor", { timeout: 4000 }).catch(() => null);
    const where = await page.evaluate(() => location.pathname);
    ok("a link that started the app opens the page it names", where === "/doctor", where);
    const order = await page.evaluate(() => window.__CALLS__.map((c) => c.cmd).filter((c) => c === "plugin:event|listen" || c === "deep_link_take"));
    ok("  collected once the page listens, so a link after that is not missed either", order.join(",") === "plugin:event|listen,deep_link_take", order.join(","));
    await page.close();
  }

  section("Clone page: Git LFS option");
  const CLONED_LFS = {
    path: "/repos/big-data",
    profile_name: "Kirmada",
    mapped_to: null,
    submodules: null,
    lfs: { installed: true, requested: true, tracked: 5, fetched: 5, pointers_left: 0, configured_now: true, error: null, note: "Downloaded 5 large files (Git LFS)." },
  };
  const CLONED_STUBS = {
    ...CLONED_LFS,
    lfs: { installed: true, requested: false, tracked: 5, fetched: 0, pointers_left: 5, configured_now: false, error: null, note: "5 large files are pointer stubs — open the repository in Changes → Git LFS → Pull LFS files to download them." },
  };
  {
    const page = await openClonePage(browser, server, {
      cloneHang: true,
      cloneProgress: { phase: "Receiving objects", percent: 45, done: 556, total: 1234, bytes: "10.00 MiB", rate: "2.00 MiB/s", estimate_kb: 1258291, eta_secs: 603 },
    });
    await page.waitForFunction(() => document.body.innerText.includes("About 1.2 GB on GitHub"), { timeout: 4000 });
    ok("before cloning, the page says how big GitHub says the repository is", true);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Clone").click());
    await page.waitForFunction(() => document.body.innerText.includes("Receiving objects 45%"), { timeout: 4000 });
    const s = await text(page);
    ok("while it runs, the banner shows git's phase and percentage", s.includes("Receiving objects 45%"));
    ok("  with how many objects, how much has arrived of the estimate, and the rate", s.includes("556 of 1,234") && s.includes("10.00 MiB of about 1.2 GB") && s.includes("2.00 MiB/s"));
    ok("  and how long is left at that rate", s.includes("about 10 min left"), s.slice(s.indexOf("2.00 MiB/s"), s.indexOf("2.00 MiB/s") + 40));
    ok("  as a bar", await page.evaluate(() => !!document.querySelector('[aria-label="Clone progress"]')));
    await page.close();
  }
  {
    const page = await openClonePage(browser, server, { url: "git@gh-work:me/big-data.git" });
    const shown = await page
      .waitForFunction(() => document.body.innerText.includes("About 1.2 GB on GitHub"), { timeout: 4000 })
      .then(() => true)
      .catch(() => false);
    const asked = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "clone_size_estimate").map((c) => c.args?.url));
    ok("an address through an SSH alias shows GitHub's size before cloning", shown && asked.includes("git@gh-work:me/big-data.git"), JSON.stringify(asked));
    const line = await page.evaluate(() => document.querySelector('[aria-label="Repository size"]')?.innerText ?? "");
    ok("  and says the submodules download on top of it", line.includes("submodules download on top"), line);
    await page.close();
  }
  {
    const page = await openClonePage(browser, server, { submodules: false });
    await page.waitForFunction(() => document.body.innerText.includes("About 1.2 GB on GitHub"), { timeout: 4000 }).catch(() => null);
    const line = await page.evaluate(() => document.querySelector('[aria-label="Repository size"]')?.innerText ?? "");
    ok("  but not when submodules are left out", line.includes("About 1.2 GB") && !line.includes("submodules"), line);
    await page.close();
  }
  const lfsBox = (page) => page.$('input[aria-label="Also download Git LFS files"]');
  const clickClone = (page) =>
    page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Clone");
      if (!b) return false;
      b.click();
      return true;
    });
  {
    const page = await openClonePage(browser, server, { cloneResult: CLONED_LFS });
    const box = await lfsBox(page);
    ok("the LFS checkbox is offered", box !== null);
    ok("  and on by default", await box.evaluate((el) => el.checked));
    const s = await text(page);
    ok("  explaining what happens without it", s.includes("pointer stubs"));
    ok("  and that it can be done later from Changes", s.includes("Changes → Git LFS"));
    ok("the Clone button is there", await clickClone(page));
    await sleep(400);
    const s2 = await text(page);
    ok("the result says what arrived", s2.includes("Downloaded 5 large files"));
    ok("  and the clone was asked to fetch LFS", await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "full_clone" && c.args.withLfs === true)));
    await page.close();
  }
  {
    // Refresh does what leaving and re-opening the page does: the last clone's result card goes; the form stays.
    const page = await openClonePage(browser, server, { cloneResult: CLONED_LFS });
    await clickClone(page);
    await page.waitForFunction(() => document.body.innerText.includes("Cloned big-data"), { timeout: 4000 });
    const refresh = await button(page, "Refresh");
    ok("after the clone the result card is shown, and the page has Refresh", refresh !== null);
    await refresh.click();
    await page.waitForFunction(() => !document.body.innerText.includes("Cloned big-data"), { timeout: 4000 });
    const s = await text(page);
    ok("Refresh drops the result card, as leaving the page would", !s.includes("Cloned big-data") && !s.includes("Downloaded 5 large files"));
    ok("  and keeps the form", await page.evaluate(() => [...document.querySelectorAll("input")].some((i) => i.value.includes("big-data"))));
    await page.close();
  }
  {
    // A failed clone's red message goes with Refresh too.
    const page = await openClonePage(browser, server, { cloneError: "git clone failed: Repository not found." });
    await clickClone(page);
    await page.waitForFunction(() => document.body.innerText.includes("Repository not found"), { timeout: 4000 }).catch(() => null);
    ok("a failed clone shows its error", (await text(page)).includes("Repository not found"));
    await (await button(page, "Refresh"))?.click();
    await page.waitForFunction(() => !document.body.innerText.includes("Repository not found"), { timeout: 4000 }).catch(() => null);
    ok("  and Refresh drops it, as leaving the page would", !(await text(page)).includes("Repository not found"));
    await page.close();
  }
  {
    const page = await openClonePage(browser, server, { cloneResult: CLONED_STUBS });
    const box = await lfsBox(page);
    await box.evaluate((el) => el.click());
    await sleep(100);
    ok("the option can be turned off", !(await lfsBox(page).then((b) => b.evaluate((el) => el.checked))));
    await clickClone(page);
    await sleep(400);
    const s = await text(page);
    ok("a clone without it says the stubs remain", s.includes("5 large files are pointer stubs"));
    ok("  and points at the Changes page", s.includes("Changes → Git LFS"));
    ok("  with a button to go there", (await button(page, "Open in Changes")) !== null);
    ok("  the clone was asked NOT to fetch LFS", await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "full_clone" && c.args.withLfs === false)));
    await page.close();
  }
  {
    const page = await openClonePage(browser, server, { lfsTool: { installed: false, version: null, install_hint: "brew install git-lfs" }, cloneResult: CLONED_STUBS });
    const box = await lfsBox(page);
    ok("without git-lfs the checkbox is disabled", await box.evaluate((el) => el.disabled));
    const s = await text(page);
    ok("  and says how to install it", s.includes("git-lfs isn't installed") && s.includes("brew install git-lfs"));
    await page.close();
  }
  {
    const page = await openClonePage(browser, server, { mode: "sparse", cloneResult: CLONED_STUBS });
    const box = await lfsBox(page);
    ok("a sparse clone offers the option too", box !== null);
    ok("  saying it happens when folders are checked out", (await text(page)).includes("when you check folders out"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Branches");
  const openBranches = async (page) => {
    await (await button(page, "Branches")).click();
    await page.waitForFunction(() => document.body.innerText.includes("feature/login"), { timeout: 4000 });
  };
  const rowWith = (page, needle) =>
    page.evaluate((n) => {
      const row = [...document.querySelectorAll("li")].find((r) => r.innerText.includes(n));
      if (!row) return null;
      return {
        text: row.innerText,
        buttons: [...row.querySelectorAll("button")].map((b) => ({ text: b.innerText.trim(), title: b.title, disabled: b.disabled })),
      };
    }, needle);
  {
    const page = await open(SCENARIOS.clean);
    await openBranches(page);
    const s = await text(page);
    ok("Branches opens a dialog listing the local branches", s.includes("Branches") && s.includes("feature/login") && s.includes("old-experiment"));
    ok("  saying how far ahead each one is", s.includes("↑3"));
    ok("  remote-tracking refs are not rows", !(await rowWith(page, "origin/main"))?.text.startsWith("origin/main"));
    const head = await rowWith(page, "HEAD");
    ok("  the current branch carries a HEAD badge", head !== null && head.text.includes("main"));
    ok("  and has no Switch button", head !== null && !head.buttons.some((b) => b.title === "Switch to this branch"));
    const del = head?.buttons.find((b) => b.text === "Delete…");
    ok("  its Delete… is disabled and says why", del?.disabled === true && del.title.includes("branch you're on"));
    ok("Switch is offered on the other rows", await clickInRow(page, "feature/login", { title: "Switch to this branch" }));
    await sleep(300);
    const sw = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_switch_branch"));
    ok("  and sends the branch name", sw?.args?.repoPath === "/repos/gitswitch" && sw?.args?.name === "feature/login");
    ok("  success closes the dialog", !(await text(page)).includes("Create branch"));
    await page.close();
  }
  {
    // Remote branches: one the current branch tracks, one another local branch tracks, one with no
    // local copy, and one whose name a local branch that tracks nothing already has.
    const remote = (name) => ({ ...BRANCHES[4], name, full_ref: `refs/remotes/${name}`, remote_branch: name.slice("origin/".length), last_subject: `tip of ${name}` });
    const withRemotes = [
      ...BRANCHES.slice(0, 2),
      { ...BRANCHES[2], upstream: "origin/hotfix/typo" },
      BRANCHES[3],
      remote("origin/main"),
      remote("origin/hotfix/typo"),
      remote("origin/release/2.0"),
      remote("origin/feature/login"),
    ];
    const remoteTab = (page) => page.evaluate(() => [...document.querySelectorAll('[aria-label="Which branches"] button')].find((b) => b.innerText.startsWith("Remote")).click());
    const remoteRow = (page, n) =>
      page.evaluate((n) => {
        const row = document.querySelector(`[data-remote-branch="${n}"]`);
        return row ? { text: row.innerText, buttons: [...row.querySelectorAll("button")].map((b) => b.innerText.trim()) } : null;
      }, n);
    const clickRemote = (page, n, label) =>
      page.evaluate((n, label) => [...document.querySelector(`[data-remote-branch="${n}"]`).querySelectorAll("button")].find((b) => b.innerText.trim() === label).click(), n, label);
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);

    const page = await open(SCENARIOS.clean, { branches: withRemotes });
    await openBranches(page);
    ok("remote branches: the dialog opens on Local, with no remote rows", (await page.$$("[data-remote-branch]")).length === 0 && (await text(page)).includes("Remote (4)"));
    await remoteTab(page);
    await sleep(150);
    const names = await page.evaluate(() => [...document.querySelectorAll("[data-remote-branch]")].map((r) => r.getAttribute("data-remote-branch")));
    ok("  Remote lists them, as of the last fetch", JSON.stringify(names) === JSON.stringify(["origin/main", "origin/hotfix/typo", "origin/release/2.0", "origin/feature/login"]) && (await text(page)).includes("As of the last Fetch"), JSON.stringify(names));
    const om = await remoteRow(page, "origin/main");
    ok("  the one the current branch tracks: named as it, HEAD, nothing to click", om?.text.includes("as main") && om.text.includes("HEAD") && om.buttons.length === 0, JSON.stringify(om));
    const fl = await remoteRow(page, "origin/feature/login");
    ok("  one whose name a local branch already has: said, and no button — nothing is overwritten", fl?.text.includes("A local branch feature/login already exists") && fl.buttons.length === 0, JSON.stringify(fl));
    const ht = await remoteRow(page, "origin/hotfix/typo");
    ok("  one a local branch tracks offers Switch", ht?.text.includes("as hotfix/typo") && JSON.stringify(ht.buttons) === '["Switch"]', JSON.stringify(ht));
    await clickRemote(page, "origin/hotfix/typo", "Switch");
    await sleep(300);
    ok("  which switches to that local branch, and closes", JSON.stringify((await calls(page, "changes_switch_branch")).map((a) => a.name)) === '["hotfix/typo"]' && !(await text(page)).includes("Create branch"));
    await page.close();

    const co = await open(SCENARIOS.clean, { branches: withRemotes });
    await openBranches(co);
    await remoteTab(co);
    await sleep(150);
    ok("one with no local copy offers Check out", JSON.stringify((await remoteRow(co, "origin/release/2.0"))?.buttons) === '["Check out"]');
    await clickRemote(co, "origin/release/2.0", "Check out");
    await sleep(300);
    const made = await calls(co, "changes_create_branch");
    ok("  which makes a local branch of the same name tracking it, and switches", made.length === 1 && made[0].name === "release/2.0" && made[0].from === "refs/remotes/origin/release/2.0" && made[0].switchTo === true, JSON.stringify(made));
    ok("  and closes", !(await text(co)).includes("Create branch"));
    await co.close();

    const no = await open(SCENARIOS.clean, {
      branches: withRemotes,
      refuse: { changes_create_branch: { code: "detached-commits", message: "HEAD holds 2 commit(s) no branch has." } },
    });
    await openBranches(no);
    await remoteTab(no);
    await sleep(150);
    await clickRemote(no, "origin/release/2.0", "Check out");
    await sleep(300);
    ok("a refused check out keeps the dialog open, on Remote, with the reason", (await text(no)).includes("HEAD holds 2 commit(s) no branch has.") && !!(await no.$('[data-remote-branch="origin/release/2.0"]')));
    await no.close();
  }
  {
    // The strip's Branches is on every tab; the dialog used to open inside the hidden Changes panel, unseen.
    const page = await open(SCENARIOS.clean);
    await page.evaluate(() => [...document.querySelectorAll('a[role="tab"]')].find((a) => a.innerText.trim().startsWith("History")).click());
    await sleep(300);
    const onHistory = await page.evaluate(() => document.querySelector('[role="tabpanel"][aria-label="Changes"]')?.offsetParent === null);
    await (await button(page, "Branches")).click();
    await sleep(300);
    const seen = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "Create branch");
      return !!b && b.getBoundingClientRect().width > 0;
    });
    ok("on the History tab, Branches opens a dialog you can see", onHistory && seen, JSON.stringify({ onHistory, seen }));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    await openBranches(page);
    ok("Create branch waits for a name", (await buttonState(page, "Create branch"))?.disabled === true);
    await page.type('input[aria-label="New branch name"]', "feature/signup");
    ok("  the switch checkbox is on by default", await page.$eval('input[aria-label="Switch to the new branch"]', (el) => el.checked));
    await (await button(page, "Create branch")).click();
    await sleep(300);
    const cr = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_branch"));
    ok("  and sends the name, the start point and the switch choice", cr?.args?.name === "feature/signup" && cr?.args?.from === "main" && cr?.args?.switchTo === true);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, {
      refuse: { changes_delete_branch: { code: "unmerged-branch", message: "Deleting `feature/login` would drop 3 commit(s) that no other branch has." } },
    });
    await openBranches(page);
    ok("Delete… is offered", await clickInRow(page, "feature/login", { title: "Delete this branch" }));
    await page.waitForFunction(() => document.body.innerText.includes("Delete feature/login?"), { timeout: 4000 });
    const s = await text(page);
    ok("an unmerged branch asks again, naming the commits it would drop", s.includes("Delete feature/login?") && s.includes("3 commit"));
    ok("  and promises the undo command", s.includes("undo command is shown afterwards"));
    // The refusal is the question, not a failure: no red toast, no failed-operation card behind the dialog.
    ok("  asked once — no error toast and no result card for the question", s.split("would drop 3 commit(s)").length === 2 && (await button(page, "dismiss")) === null);
    const first = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_delete_branch"));
    ok("  the first attempt was not forced", first.length === 1 && first[0].args.force === false);
    await (await button(page, "Delete anyway")).click();
    await sleep(300);
    const calls = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_delete_branch"));
    ok("  Delete anyway re-sends with force", calls.length === 2 && calls[1].args.force === true && calls[1].args.name === "feature/login");
    ok("  and the result carries the undo command", (await text(page)).includes("undo: git -C /repos/gitswitch branch feature/login"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty, {
      refuse: { changes_switch_branch: { code: "dirty-tree", message: "Switching would overwrite your uncommitted changes.", guidance: "Commit or stash these files first: src/app.ts" } },
    });
    await openBranches(page);
    await clickInRow(page, "feature/login", { title: "Switch to this branch" });
    await page.waitForFunction(() => document.body.innerText.includes("src/app.ts"), { timeout: 4000 });
    const s = await text(page);
    ok("a refused switch keeps the dialog open", s.includes("Create branch"));
    ok("  with git's reason and the blocking files", s.includes("overwrite your uncommitted changes") && s.includes("src/app.ts"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.detached);
    const s = await text(page);
    ok("a detached HEAD is said in words, with the commit", s.includes("detached HEAD at 1a2b3c4") && s.includes("not on a branch"));
    ok("  and publishing is disabled (nothing to push from)", (await buttonState(page, "Publish branch"))?.disabled === true);
    const offers = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Choose a branch").length);
    ok("  the commit box offers to choose a branch", offers === 1);
    ok("  and Preview update says why it waits", await (await button(page, "Preview update")).evaluate((b) => b.disabled && b.title.includes("Check out a branch first")));
    await (await button(page, "Choose a branch")).click();
    await page.waitForFunction(() => document.body.innerText.includes("this commit (detached HEAD)"), { timeout: 4000 });
    ok("  which opens the dialog starting from this commit", true);
    await page.type('input[aria-label="New branch name"]', "rescue");
    await (await button(page, "Create branch")).click();
    await sleep(300);
    const cr = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_branch"));
    ok("  creating from there sends no start point (HEAD)", cr?.args?.name === "rescue" && cr?.args?.from === null);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    await openBranches(page);
    await clickInRow(page, "feature/login", { title: "Rename this branch" });
    await page.waitForSelector('input[aria-label="Rename to"]', { timeout: 4000 });
    await page.evaluate(() => {
      const i = document.querySelector('input[aria-label="Rename to"]');
      i.focus();
      i.select();
    });
    await page.keyboard.type("feature/signin");
    ok("Rename… turns the row into a field with Save", await clickInRow(page, "feature/login", { text: "Save" }));
    await sleep(300);
    const rn = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_rename_branch"));
    ok("  and Save sends the old and new names", rn?.args?.oldName === "feature/login" && rn?.args?.newName === "feature/signin");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.rebasing);
    const b = await buttonState(page, "Branches");
    ok("during a rebase Branches is disabled", b?.disabled === true);
    ok("  saying to finish or abort first", (b?.title ?? "").includes("Finish or abort the rebase first"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("States: save where you are, go back to it — four slots and “Before going back”");
  {
    const now = Math.floor(Date.now() / 1000);
    const st = (over) => ({
      slot: "1",
      oid: "5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a",
      name: "my first stage",
      branch: "main",
      head: "aaaa1111",
      head_short: "aaaa111",
      head_subject: "commit 1",
      saved: now - 120,
      changed: 3,
      staged: 1,
      new_files: 1,
      branch_gone: false,
      commits_since: 0,
      pushed_since: 0,
      upstream: "origin/main",
      before_of: null,
      subs: [],
      ...over,
    });
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const card = (page) => page.evaluate(() => document.querySelector("[data-states-card]")?.innerText ?? "");
    let page = await open(SCENARIOS.dirty);
    await page.waitForFunction(() => document.querySelector("[data-states-card]"), { timeout: 4000 }).catch(() => null);
    let c = await card(page);
    ok("the States card is on the Changes tab: 0 of 4, one row to save a new state", c.includes("States") && c.includes("0 of 4") && c.includes("No state saved yet") && !!(await page.$('[data-state-new] [data-state-save="1"]')));
    ok("  it says what a state holds", c.includes("the commit, the branch and every changed file"));
    await page.evaluate(() => document.querySelector('[data-state-save="1"]').click());
    await sleep(150);
    const m = await page.evaluate(() => document.querySelector('[data-state-modal="save"]')?.innerText ?? "");
    ok("Save state here says what is saved: the branch, the commit, the changes", m.includes("main") && m.includes("changed file"));
    await page.type('input[aria-label="State name"]', "before the refactor");
    await page.evaluate(() => document.querySelector('[data-state-modal="save"] [data-state-confirm]').click());
    await sleep(300);
    let sv = await calls(page, "states_save");
    ok("  Save sends the slot and the name (nothing to replace)", sv.length === 1 && sv[0].slot === "1" && sv[0].name === "before the refactor" && sv[0].replace === null, JSON.stringify(sv));
    const maxField = () => page.$eval('input[aria-label="How many states to keep"]', (el) => el.value);
    ok("Keep up to N states: the repository's own number, 4 to begin with", (await maxField()) === "4" && c.includes("states in this repository"));
    await page.click('input[aria-label="How many states to keep"]', { clickCount: 3 });
    await page.type('input[aria-label="How many states to keep"]', "12");
    await page.keyboard.press("Enter");
    await sleep(300);
    const mx = await calls(page, "states_set_max");
    ok("  a new number is sent for this repository", mx.length === 1 && mx[0].max === 12, JSON.stringify(mx));
    ok("  and the card counts against it", (await card(page)).includes("0 of 12") && (await maxField()) === "12");
    await page.close();

    page = await open(SCENARIOS.dirty, { states: { states: [st({}), st({ slot: "2", oid: "6b6b6b6b6b6b6b6b6b6b6b6b6b6b6b6b6b6b6b6b", name: "second" })], before: null, max: 2, next_free: null, limit: 99 } });
    await page.waitForFunction(() => document.querySelector('[data-state-slot="2"]'), { timeout: 4000 }).catch(() => null);
    ok("every slot in use: no save row, and it says how to make room", !(await page.$("[data-state-new]")) && (await card(page)).includes("All 2 are in use") && (await card(page)).includes("2 of 2"));
    await page.close();

    page = await open(SCENARIOS.dirty, {
      states: { states: [st({ slot: "6", oid: "7c7c7c7c7c7c7c7c7c7c7c7c7c7c7c7c7c7c7c7c" })], before: null, max: 6, next_free: "1", limit: 99 },
      statesMaxError: "Command execution error: State 6 is saved above 4. Delete it first, or keep at least 6.",
    });
    await page.waitForFunction(() => document.querySelector('[data-state-slot="6"]'), { timeout: 4000 }).catch(() => null);
    await page.click('input[aria-label="How many states to keep"]', { clickCount: 3 });
    await page.type('input[aria-label="How many states to keep"]', "4");
    await page.keyboard.press("Enter");
    await sleep(300);
    ok("lowering below a saved state is refused in words, the number kept", (await page.evaluate(() => document.querySelector("[data-state-max-error]")?.innerText ?? "")).startsWith("State 6 is saved above 4") && (await maxField()) === "6");
    await page.close();

    page = await open(SCENARIOS.dirty, {
      states: { states: [st({})], before: st({ slot: "before", oid: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", name: "Before going back", before_of: "my first stage", head_short: "cccc333", changed: 2, staged: 0, new_files: 1 }), max: 4, next_free: "2", limit: 99 },
    });
    await page.waitForFunction(() => document.querySelector('[data-state-slot="1"]'), { timeout: 4000 }).catch(() => null);
    c = await card(page);
    ok("a saved state shows its name, branch, commit and files", c.includes("1 of 4") && c.includes("my first stage") && c.includes("aaaa111") && c.includes("3 changed files (1 staged, 1 new)"));
    ok("  “Before going back” has its own row, naming the state it was before", c.includes("Before going back to “my first stage”") && !!(await page.$("[data-state-before]")));
    await page.evaluate(() => document.querySelector('[data-state-back="1"]').click());
    await sleep(150);
    let b = await page.evaluate(() => document.querySelector('[data-state-modal="back"]')?.innerText ?? "");
    ok("Go back asks first, saying exactly what happens", b.includes("Your files become exactly as saved: 3 changed files") && b.includes("saved first as “Before going back”"));
    ok("  with nothing pushed since, there is one way: Go back", !!(await page.$('[data-state-modal="back"] [data-state-confirm]')) && !(await page.$("[data-state-pushed]")));
    ok("  and nothing ran yet", (await calls(page, "states_restore")).length === 0);
    await page.evaluate(() => document.querySelector('[data-state-modal="back"] [data-state-confirm]').click());
    await sleep(300);
    let rs = await calls(page, "states_restore");
    ok("  Go back names the state by its commit", rs.length === 1 && rs[0].slot === "1" && rs[0].oid === st({}).oid && rs[0].newBranch === null && rs[0].allowPushed === false, JSON.stringify(rs));
    await page.evaluate(() => document.querySelector('[data-state-back="before"]').click());
    await sleep(150);
    await page.evaluate(() => document.querySelector('[data-state-modal="back"] [data-state-confirm]').click());
    await sleep(300);
    rs = await calls(page, "states_restore");
    ok("“Go back to it” returns to “Before going back”", rs.length === 2 && rs[1].slot === "before");
    await page.evaluate(() => document.querySelector('[data-state-delete="1"]').click());
    await sleep(150);
    ok("Delete asks first", (await page.evaluate(() => document.querySelector('[data-state-modal="delete"]')?.innerText ?? "")).includes("It leaves the list") && (await calls(page, "states_delete")).length === 0);
    await page.evaluate(() => document.querySelector('[data-state-modal="delete"] [data-state-confirm]').click());
    await sleep(300);
    const dl = await calls(page, "states_delete");
    ok("  then deletes that state, by its commit", dl.length === 1 && dl[0].slot === "1" && dl[0].oid === st({}).oid);
    await page.evaluate(() => document.querySelector('[data-state-replace="1"]').click());
    await sleep(150);
    ok("Save here again warns the state leaves the slot", (await page.evaluate(() => document.querySelector('[data-state-modal="save"]')?.innerText ?? "")).includes("leaves this slot"));
    await page.evaluate(() => document.querySelector('[data-state-modal="save"] [data-state-confirm]').click());
    await sleep(300);
    sv = await calls(page, "states_save");
    ok("  and replaces only the one shown", sv.length === 1 && sv[0].slot === "1" && sv[0].replace === st({}).oid);
    await page.close();

    const pushed = st({ commits_since: 2, pushed_since: 2, subs: [{ path: "lib", downloaded: true, changed: 1, branch: "main", pushed_since: 1 }] });
    page = await open(SCENARIOS.dirty, { states: { states: [pushed], before: null, max: 4, next_free: "2", limit: 99 } });
    await page.waitForFunction(() => document.querySelector('[data-state-slot="1"]'), { timeout: 4000 }).catch(() => null);
    ok("the row says the branch gained commits since", (await card(page)).includes("main has 2 commits since"));
    await page.evaluate(() => document.querySelector('[data-state-back="1"]').click());
    await sleep(150);
    b = await page.evaluate(() => document.querySelector('[data-state-modal="back"]')?.innerText ?? "");
    ok("pushed commits since: it explains, and asks how", b.includes("2 commits made since are already pushed to origin/main") && b.includes("next push would be refused unless forced"));
    ok("  offering a new branch and moving it back anyway — no plain Go back", !!(await page.$("[data-state-new-branch]")) && !!(await page.$("[data-state-anyway]")) && !(await page.$('[data-state-modal="back"] [data-state-confirm]')));
    ok("  with a new branch name ready", (await page.$eval('input[aria-label="New branch name"]', (el) => el.value)) === "main-my-first-stage");
    ok("  and the repositories inside are named, with what happens to a pushed one", b.includes("The repositories inside go back too: lib") && b.includes("lib has pushed commits since"));
    await page.evaluate(() => document.querySelector("[data-state-new-branch]").click());
    await sleep(300);
    rs = await calls(page, "states_restore");
    ok("  Go back on a new branch sends that name", rs.length === 1 && rs[0].newBranch === "main-my-first-stage" && rs[0].allowPushed === false);
    await page.evaluate(() => document.querySelector('[data-state-back="1"]').click());
    await sleep(150);
    await page.evaluate(() => document.querySelector("[data-state-anyway]").click());
    await sleep(300);
    rs = await calls(page, "states_restore");
    ok("  Move main back anyway says so", rs.length === 2 && rs[1].newBranch === null && rs[1].allowPushed === true);
    await page.close();

    page = await open(SCENARIOS.dirty, { refuse: { states_restore: { code: "no-state", message: "That state isn't there any more — the list was out of date." } }, states: { states: [st({})], before: null, max: 4, next_free: "2", limit: 99 } });
    await page.waitForFunction(() => document.querySelector('[data-state-slot="1"]'), { timeout: 4000 }).catch(() => null);
    const lists = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "states_list").length);
    const before = await lists();
    await page.evaluate(() => document.querySelector('[data-state-back="1"]').click());
    await sleep(150);
    await page.evaluate(() => document.querySelector('[data-state-modal="back"] [data-state-confirm]').click());
    await sleep(400);
    ok("a state that changed meanwhile is refused, said, and the list read again", (await card(page)).includes("The list was out of date") && (await lists()) > before);
    await page.close();
  }

  section("Stashes");
  {
    const page = await open(SCENARIOS.withStashes, { stashes: STASHES });
    await page.waitForFunction(() => document.body.innerText.includes("fix header"), { timeout: 4000 });
    const s = await text(page);
    ok("the stash list is a card with its count", s.includes("Stashes 2") && s.includes("fix header"));
    ok("  each entry names its ref, branch and date", s.includes("stash@{0}") && s.includes("on main") && s.includes("2026-09-23"));
    ok("  the passive note is gone", !s.includes("stashes in this repository"));
    await (await button(page, "Stash changes…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Stash changes"), { timeout: 4000 });
    const s1 = await text(page);
    ok("Stash changes… explains what it sets aside, with counts", s1.includes("5 uncommitted changes") && s1.includes("(2 staged, 2 not staged, 1 new)"));
    ok("  the untracked choice is offered and on", await page.$eval('input[aria-label="Include untracked files"]', (el) => el.checked));
    await page.type('input[aria-label="Stash message"]', "wip");
    await (await button(page, "Stash")).click();
    await sleep(300);
    const push = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_stash_push"));
    ok("  Stash sends the message and the untracked choice", push?.args?.message === "wip" && push?.args?.includeUntracked === true);
    ok("Apply is offered", await clickInRow(page, "fix header", { title: "Apply this stash and keep it in the list" }));
    await sleep(300);
    const ap = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_stash_apply"));
    ok("  and applies without popping", ap?.args?.index === 0 && ap?.args?.pop === false);
    ok("  naming the row's commit, so a shifted list is refused rather than acted on", ap?.args?.oid === STASHES[0].oid);
    await clickInRow(page, "fix header", { title: "Apply this stash and remove it" });
    await sleep(300);
    const pop = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stash_apply")[1]);
    ok("Pop applies and removes", pop?.args?.index === 0 && pop?.args?.pop === true && pop?.args?.oid === STASHES[0].oid);
    await page.close();
  }
  {
    // The status carries a fresh stash count on every read (Refresh, focus); the list follows it.
    const page = await open(SCENARIOS.withStashes, { stashes: STASHES });
    await page.waitForFunction(() => document.body.innerText.includes("fix header"), { timeout: 4000 });
    const lists = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stash_list").length);
    const before = await lists();
    await page.evaluate(() => {
      window.__SCENARIO__ = { ...window.__SCENARIO__, stash_count: 3 };
    });
    await (await button(page, "Refresh")).click();
    await sleep(400);
    ok("a Refresh that finds a different stash count re-reads the list", (await lists()) > before);
    ok("  and the header trusts the status's count over the rows it has", (await text(page)).includes("Stashes 3"));
    await page.close();
  }
  {
    const page = await open({ ...SCENARIOS.withStashes, stash_count: 60 }, { stashes: STASHES_CAPPED });
    await page.waitForFunction(() => document.body.innerText.includes("wip 49"), { timeout: 4000 });
    const s = await text(page);
    ok("with more stashes than the backend lists, the header shows the real total", s.includes("Stashes 60"));
    ok("  and says the list is cut", s.includes("Showing the first 50 of 60 stashes"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.withStashes, {
      stashes: STASHES,
      refuse: { changes_stash_drop: { code: "no-stash", message: "stash@{0} is no longer that entry — the list may be out of date." } },
    });
    await page.waitForFunction(() => document.body.innerText.includes("fix header"), { timeout: 4000 });
    const lists = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stash_list").length);
    const before = await lists();
    await clickInRow(page, "fix header", { title: "Drop this stash" });
    await page.waitForFunction(() => document.body.innerText.includes("Drop this stash?"), { timeout: 4000 });
    await (await button(page, "Drop")).click();
    await page.waitForFunction(() => document.body.innerText.includes("out of date"), { timeout: 4000 });
    const dr = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_stash_drop"));
    ok("Drop names the row's commit", dr?.args?.index === 0 && dr?.args?.oid === STASHES[0].oid);
    ok("  a no-stash refusal says the list was stale", (await text(page)).includes("The list was out of date"));
    await sleep(200);
    ok("  and the list was re-read", (await lists()) > before);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.withStashes, { stashes: STASHES });
    await page.waitForFunction(() => document.body.innerText.includes("fix header"), { timeout: 4000 });
    ok("Drop… is offered", await clickInRow(page, "fix header", { title: "Drop this stash" }));
    await page.waitForFunction(() => document.body.innerText.includes("Drop this stash?"), { timeout: 4000 });
    const s = await text(page);
    ok("dropping asks first, naming the entry", s.includes("Drop this stash?") && s.includes("stash@{0}") && s.includes("4 files"));
    ok("  and says the commit can be recovered", s.includes("can be recovered"));
    ok("  nothing was dropped yet", (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stash_drop").length)) === 0);
    await (await button(page, "Drop")).click();
    await page.waitForFunction(() => document.body.innerText.includes("undo: git -C"), { timeout: 4000 });
    ok("  after Drop the undo command is shown", (await text(page)).includes("stash store -m 'fix header'"));
    ok("the files can be listed", await clickInRow(page, "fix header", { text: "4 files" }));
    await page.waitForFunction(() => document.body.innerText.includes("Restore file"), { timeout: 4000 });
    const s2 = await text(page);
    ok("  with each path and an untracked marker", s2.includes("src/header.ts") && s2.includes("notes.txt"));
    const shows = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stash_show").length);
    const shown = await shows();
    await clickInRow(page, "fix header", { title: "Restore only this file from the stash" });
    await sleep(400);
    const rf = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_stash_restore_file"));
    ok("  Restore file sends the index and that path only", rf?.args?.index === 0 && rf?.args?.path === "src/header.ts");
    ok("  with the row's commit", rf?.args?.oid === STASHES[0].oid);
    // The operation re-reads the list; an open file list must be re-read with it, not left spinning.
    const s3 = await text(page);
    ok("  afterwards the open file list is re-read, not left at 'Reading the stash…'", (await shows()) === shown + 1 && s3.includes("src/header.ts") && !s3.includes("Reading the stash…"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    const b = await buttonState(page, "Stash changes…");
    ok("on a clean tree Stash changes… is disabled", b?.disabled === true);
    ok("  saying there is nothing to stash", b?.title === "Nothing to stash");
    ok("  and no Stashes card appears", !(await text(page)).includes("Stashes"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Tidy up");
  {
    const page = await open(SCENARIOS.dirty);
    ok("Undo last commit is offered", (await buttonState(page, "Undo last commit"))?.disabled === false);
    await (await button(page, "Undo last commit")).click();
    await sleep(300);
    const undo = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_undo_commit"));
    ok("  and runs without a confirmation", undo?.args?.repoPath === "/repos/gitswitch");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.pushedAlready);
    const b = await buttonState(page, "Undo last commit");
    ok("a pushed commit can't be undone here", b?.disabled === true);
    // can_amend is false when ANY remote branch holds HEAD, so the tooltip must not name the upstream.
    ok("  and the tooltip points at History without naming the upstream", (b?.title ?? "").includes("History") && (b?.title ?? "").includes("a remote branch") && !(b?.title ?? "").includes("origin/main"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean, { refuse: { changes_undo_commit: { code: "already-pushed", message: "The last commit is already on a remote branch. Revert it instead." } } });
    await (await button(page, "Undo last commit")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Open in History"), { timeout: 4000 });
    ok("a refusal because it was pushed offers to open History", (await text(page)).includes("already on a remote branch"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.diverged);
    const b = await buttonState(page, "Reset to origin/main…");
    ok("Reset names the upstream on the button", b !== null && b.disabled === false);
    await (await button(page, "Reset to origin/main…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Reset to origin/main?"), { timeout: 4000 });
    const s = await text(page);
    ok("resetting asks first, counting the unpushed commits", s.includes("Reset to origin/main?") && s.includes("2 unpushed"));
    ok("  and promises a backup branch", s.includes("gitswitch-before-reset-"));
    ok("  a clean tree offers no stash choice", (await page.$('input[aria-label="Stash uncommitted changes first"]')) === null);
    ok("  nothing was reset yet", (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_reset").length)) === 0);
    await (await button(page, "Reset")).click();
    await page.waitForFunction(() => document.body.innerText.includes("undo: git -C"), { timeout: 4000 });
    const rs = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_reset"));
    ok("  Reset is a hard reset to @{u} without stashing", rs?.args?.target === "@{u}" && rs?.args?.mode === "hard" && rs?.args?.stashFirst === false);
    const s2 = await text(page);
    ok("  the result names the backup branch and the undo command", s2.includes("gitswitch-before-reset-20260923120000") && s2.includes("undo: git -C /repos/gitswitch reset --hard"));
    ok("  and which commits left the branch", s2.includes("seal work"));
    await page.close();
  }
  {
    // A hard go-back that leaves a submodule ahead of the record offers to put it back.
    const page = await open(SCENARIOS.diverged, { treeReset: { ...TREE_RESET_OUTCOME, submodule_mismatch: ["trident"] } });
    await (await button(page, "Reset to origin/main…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Reset to origin/main?"), { timeout: 4000 });
    await (await button(page, "Reset")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Align submodules checks out"), { timeout: 4000 }).catch(() => null);
    ok("a go-back that leaves a submodule elsewhere names it and says what Align submodules does", (await text(page)).includes("trident sits at a commit other than what this repository records. Align submodules checks out the commit it records"));
    ok("  and offers the button", (await buttonState(page, "Align submodules"))?.disabled === false);
    await (await button(page, "Align submodules")).click();
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_submodule_align"), { timeout: 4000 }).catch(() => null);
    const al = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_submodule_align").at(-1)?.args ?? null);
    ok("  which checks out the named submodules, in the repository", al?.repoPath === "/repos/gitswitch" && JSON.stringify(al?.paths) === '["trident"]', JSON.stringify(al));
    await page.close();
  }
  {
    const page = await open({ ...SCENARIOS.diverged, entries: SCENARIOS.dirty.entries, staged_count: 2, unstaged_count: 3, untracked_count: 1 });
    await (await button(page, "Reset to origin/main…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Reset to origin/main?"), { timeout: 4000 });
    const box = await page.$('input[aria-label="Stash uncommitted changes first"]');
    ok("a dirty tree offers to stash first", box !== null);
    ok("  checked by default", await box.evaluate((el) => el.checked));
    ok("  counting the changes", (await text(page)).includes("Stash my 5 uncommitted changes first"));
    await box.evaluate((el) => el.click());
    await sleep(100);
    ok("  unchecking warns that they are thrown away", (await text(page)).includes("Without stashing, your 5 uncommitted changes are thrown away"));
    await box.evaluate((el) => el.click());
    await sleep(100);
    await (await button(page, "Reset")).click();
    await sleep(300);
    const rs = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_reset"));
    ok("  Reset sends stashFirst", rs?.args?.target === "@{u}" && rs?.args?.mode === "hard" && rs?.args?.stashFirst === true);
    await page.close();
  }
  {
    // Unticking the box is the consent the backend honours: the changes are thrown away.
    const page = await open({ ...SCENARIOS.diverged, entries: SCENARIOS.dirty.entries, staged_count: 2, unstaged_count: 3, untracked_count: 1 });
    await (await button(page, "Reset to origin/main…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Reset to origin/main?"), { timeout: 4000 });
    await page.$eval('input[aria-label="Stash uncommitted changes first"]', (el) => el.click());
    await sleep(100);
    ok("with the stash box unticked Reset stays enabled (the red warning is the consent)", (await buttonState(page, "Reset"))?.disabled === false);
    await (await button(page, "Reset")).click();
    await sleep(300);
    const rs = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_reset"));
    ok("  and sends stashFirst false", rs?.args?.mode === "hard" && rs?.args?.stashFirst === false);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    const b = await buttonState(page, "Reset to origin/main…");
    ok("level with upstream: Reset is disabled", b?.disabled === true);
    ok("  saying so", (b?.title ?? "").includes("Already level with origin/main"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.unpublished);
    const b = await buttonState(page, "Reset to upstream…");
    ok("without an upstream the button says upstream and is disabled", b !== null && b.disabled === true);
    ok("  with the reason", b?.title === "This branch has no upstream");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty);
    await (await button(page, "Discard everything…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Discard everything?"), { timeout: 4000 });
    const s = await text(page);
    // Four distinct files carry the 2 staged + 3 unstaged changes; the new file is not among them until ticked.
    ok("Discard everything asks first, counting only what it touches", s.includes("changes in 4 files (2 staged, 3 not staged)") && s.includes("cannot be undone"));
    ok("  new files are kept unless asked", await page.$eval('input[aria-label="Also delete new files"]', (el) => !el.checked));
    ok("  a stash is offered instead", (await page.$('input[aria-label="Stash them first"]')) !== null);
    await page.$eval('input[aria-label="Also delete new files"]', (el) => el.click());
    await sleep(100);
    ok("  ticking it adds the new file to what is thrown away", (await text(page)).includes("changes in 5 files (2 staged, 3 not staged) and deletes 1 new file"));
    await page.$eval('input[aria-label="Also delete new files"]', (el) => el.click());
    await sleep(100);
    await (await button(page, "Discard everything")).click();
    await sleep(300);
    const da = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_discard_all"));
    ok("  and sends the defaults", da?.args?.includeUntracked === false && da?.args?.stashFirst === false);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.clean);
    ok("on a clean tree Discard everything… is disabled", (await buttonState(page, "Discard everything…"))?.disabled === true);
    await page.close();
  }
  {
    // Only new files: the backend refuses "nothing to discard" unless they are to be deleted.
    const page = await open(SCENARIOS.untrackedOnly);
    ok("with only new files Discard everything… is offered", (await buttonState(page, "Discard everything…"))?.disabled === false);
    await (await button(page, "Discard everything…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Discard everything?"), { timeout: 4000 });
    const b = await buttonState(page, "Discard everything");
    ok("  but confirming waits for the new files to be ticked, saying so", b?.disabled === true && b.title.includes("tick the box"));
    ok("  and the dialog says only new files are here", (await text(page)).includes("only 1 new file"));
    await page.$eval('input[aria-label="Also delete new files"]', (el) => el.click());
    await sleep(100);
    ok("  ticking it enables Discard everything", (await buttonState(page, "Discard everything"))?.disabled === false);
    await (await button(page, "Discard everything")).click();
    await sleep(300);
    const da = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_discard_all"));
    ok("  which sends includeUntracked", da?.args?.includeUntracked === true);
    await page.close();
  }
  {
    // Conflicts left by a stash pop, nothing else: the backend allows discarding them in one go.
    const page = await open(SCENARIOS.stashConflict);
    ok("leftover stash conflicts alone keep Discard everything… enabled", (await buttonState(page, "Discard everything…"))?.disabled === false);
    await (await button(page, "Discard everything…")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Discard everything?"), { timeout: 4000 });
    ok("  and the dialog counts them", (await text(page)).includes("changes in 1 file (0 staged, 0 not staged, 1 conflicted)"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty);
    await (await button(page, "Delete all untracked")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Delete these new files?"), { timeout: 4000 });
    const s = await text(page);
    ok("Delete all untracked asks first", s.includes("This deletes 1 untracked file from disk") && s.includes("cannot be undone"));
    ok("  and says ignored files are safe", s.includes("Ignored files are never touched"));
    ok("  listing the file", s.includes("new file.txt"));
    await (await button(page, "Delete")).click();
    await sleep(300);
    const d = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_discard"));
    ok("  Delete sends only the untracked paths", Array.isArray(d?.args?.paths) && d.args.paths.length === 1 && d.args.paths[0] === "new file.txt");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty, { pullMode: "rebase" });
    ok("rebase on a dirty tree: Pull is disabled", (await buttonState(page, "Pull"))?.disabled === true);
    const box = await page.$('input[aria-label="Stash changes around the rebase"]');
    ok("  and autostash is offered, off", box !== null && !(await box.evaluate((el) => el.checked)));
    ok("  the refusal mentions it", (await text(page)).includes("turn on autostash below"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty, { pullMode: "rebase", autostash: true });
    ok("with autostash on, Pull is enabled", (await buttonState(page, "Pull"))?.disabled === false);
    await (await button(page, "Pull")).click();
    await sleep(300);
    const pull = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_pull"));
    ok("  and the pull asks for autostash", pull?.args?.mode === "rebase" && pull?.args?.autostash === true);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.dirty, { pullMode: "merge", autostash: true });
    ok("autostash only shows for rebase", (await page.$('input[aria-label="Stash changes around the rebase"]')) === null);
    await (await button(page, "Pull")).click();
    await sleep(300);
    const pull = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_pull"));
    ok("  and is not sent for a merge", pull?.args?.autostash === false);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Submodule sections");
  const header = (page, path) =>
    page.evaluate((p) => {
      const b = document.querySelector(`button[aria-label="Toggle submodule ${p}"]`);
      return b ? { text: b.innerText, expanded: b.getAttribute("aria-expanded") } : null;
    }, path);
  const subOpts = { submodules: [...SUBMODULES, SUBMODULE_A], subInner: SUB_INNER, submoduleStatuses: SUB_STATUSES };
  {
    const page = await open(SCENARIOS.subSections, subOpts);
    await page.waitForFunction(() => document.body.innerText.includes("Inside B"), { timeout: 4000 });
    const s = await text(page);
    ok("each submodule with work gets its own section", s.includes("Inside A") && s.includes("Inside B"));
    const a = await header(page, "A");
    const b = await header(page, "B");
    ok("A's header says where it is and how far ahead", a !== null && a.text.includes("on main") && a.text.includes("↑1"));
    ok("  and how much changed", a.text.includes("2 changed"));
    ok("B's header flags the detached HEAD and the rebase", b !== null && b.text.includes("detached") && b.text.includes("rebase in progress"));
    ok("  and its conflict", b.text.includes("1 conflict"));
    ok("B is open by default (it has a conflict)", b.expanded === "true");
    ok("A is open too (two sections or fewer)", a.expanded === "true");
    ok("A's files are listed", s.includes("inside/a.ts"));
    ok("  with a Commit in A button", (await button(page, "Commit in A")) !== null);
    ok("  while the parent's own Commit button is still there", (await buttonState(page, "Commit"))?.text === "Commit");
    ok("B's rebase is shown inside its section", s.includes("Rebase in progress inside B") && (await button(page, "Abort in B")) !== null);
    ok("  with Continue disabled while the conflict remains", (await buttonState(page, "Continue in B"))?.disabled === true);
    ok("  and its conflict names the sides", s.includes("mine = your commit being replayed") && s.includes("theirs = origin/main"));
    // A gitlink row can't be discarded from the parent (the backend refuses the whole request when one is selected).
    const gitlink = await rowWith(page, "points at a different commit");
    ok("the parent's gitlink rows offer no Discard", gitlink !== null && !gitlink.buttons.some((b) => b.title === "Discard — this cannot be undone"));
    const discardAlls = await page.evaluate(() => ({
      total: [...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Discard all").length,
      inA: [...document.querySelectorAll("#submodule-section-A button")].filter((b) => b.innerText.trim() === "Discard all").length,
    }));
    ok("  and with only gitlinks unstaged the parent has no Discard all (A's own list still does)", discardAlls.total === 1 && discardAlls.inA === 1, JSON.stringify(discardAlls));
    ok("staging a file inside A", await clickInRow(page, "long/name.ts", { title: "Stage" }));
    await sleep(300);
    const st = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_stage"));
    ok("  runs in A's repository", st?.args?.repoPath === "/repos/gitswitch/A" && st.args.paths[0].endsWith("long/name.ts"));
    ok("unstaging a file inside A", await clickInRow(page, "inside/a.ts", { title: "Unstage" }));
    await sleep(300);
    const un = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_unstage"));
    ok("  runs in A's repository too", un?.args?.repoPath === "/repos/gitswitch/A" && un.args.paths[0] === "inside/a.ts");
    ok("  and the parent was re-read afterwards", (await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status" && c.args.repoPath === "/repos/gitswitch").length)) >= 2);
    await page.close();
  }
  {
    const refusal = { code: "conflict-markers", message: "long/name.ts still contains conflict markers (line 3). Finish the edit, or Keep mine / Take theirs." };
    const page = await open(SCENARIOS.subSections, { ...subOpts, stageRefusal: refusal });
    await page.waitForFunction(() => document.body.innerText.includes("Inside A"), { timeout: 4000 });
    const stages = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stage").map((c) => c.args));
    const anyway = () => page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Mark resolved anyway"), { timeout: 4000 });
    ok("staging inside A is refused for markers", await clickInRow(page, "long/name.ts", { title: "Stage" }));
    await anyway();
    await (await button(page, "Mark resolved anyway")).click();
    await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "changes_stage").length >= 2, { timeout: 4000 });
    const calls = await stages();
    ok(
      "  and the retry runs inside A on the same file, markers allowed — not on the parent",
      calls.length === 2 && calls.every((c) => c.repoPath === "/repos/gitswitch/A") && calls[1].allowMarkers === true && calls[1].paths[0] === calls[0].paths[0],
      JSON.stringify(calls)
    );
    await sleep(200);
    ok("  the retry's own result takes the offer away", (await button(page, "Mark resolved anyway")) === null);
    // Refused again; then something else happens.
    await clickInRow(page, "long/name.ts", { title: "Stage" });
    await anyway();
    await clickInRow(page, "inside/a.ts", { title: "Unstage" });
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_unstage"), { timeout: 4000 });
    await sleep(300);
    ok("  and so does the result of any other operation", (await button(page, "Mark resolved anyway")) === null);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.subSections, subOpts);
    await page.waitForFunction(() => document.body.innerText.includes("Inside A"), { timeout: 4000 });
    await page.type("#submodule-section-A textarea", "Fix the header inside A");
    await (await button(page, "Commit in A")).click();
    await page.waitForFunction(() => document.body.innerText.includes("Stage pointer"), { timeout: 4000 });
    const cm = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_commit"));
    ok("Commit in A commits inside A with its draft", cm?.args?.repoPath === "/repos/gitswitch/A" && cm.args.message === "Fix the header inside A");
    const s = await text(page);
    ok("  then the footer says the parent still records the old commit", s.includes("Committed 9f1e2d3 inside A") && s.includes("still records the old commit for A"));
    ok("  offering both ways to record it", (await button(page, "Stage pointer")) !== null && (await button(page, "Record submodule pointers")) !== null);
    await (await button(page, "Stage pointer")).click();
    await sleep(300);
    const sp = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_stage").pop());
    ok("  Stage pointer stages the gitlink in the parent", sp?.args?.repoPath === "/repos/gitswitch" && sp.args.paths.length === 1 && sp.args.paths[0] === "A");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.subSections, subOpts);
    await page.waitForFunction(() => document.body.innerText.includes("Inside A"), { timeout: 4000 });
    const row = await rowWith(page, "points at a different commit");
    ok("the parent's gitlink row for A has an Inside link", row !== null && row.buttons.some((b) => b.title === "Show the changes inside this submodule"));
    await page.evaluate(() => document.querySelector('button[aria-label="Toggle submodule A"]').click());
    await sleep(100);
    ok("  the section can be collapsed", (await header(page, "A"))?.expanded === "false");
    await clickInRow(page, "points at a different commit", { title: "Show the changes inside this submodule" });
    await sleep(200);
    ok("  and Inside opens it again", (await header(page, "A"))?.expanded === "true");
    await page.waitForFunction(() => document.body.innerText.includes("moved 1 commit ahead"), { timeout: 4000 });
    const before = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status" && c.args.repoPath === "/repos/gitswitch/A").length);
    await clickInRow(page, "moved 1 commit ahead", { text: "Show what changed" });
    await sleep(300);
    const s = await text(page);
    ok("the side card's row for A links to the section instead of re-reading it", s.includes("See the changes inside") && /commits it moved through/i.test(s));
    const after = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status" && c.args.repoPath === "/repos/gitswitch/A").length);
    ok("  without a second status read", after === before);
    await clickInRow(page, "staging", { text: "Show what changed" });
    await page.waitForFunction(() => document.body.innerText.includes("Changed inside"), { timeout: 4000 });
    const readOnly = await page.evaluate(() => {
      const row = [...document.querySelectorAll("li")].find((r) => r.innerText.includes("inside/changed.ts"));
      if (!row) return "row missing";
      const titles = [...row.querySelectorAll("button")].map((b) => b.title);
      return titles.some((x) => /Stage|Discard|Unstage/.test(x)) ? "has actions" : "read-only";
    });
    ok("a submodule without a section keeps the read-only inner list", readOnly === "read-only", readOnly);
    await page.close();
  }
  {
    const page = await open(SCENARIOS.subSections, subOpts);
    await page.waitForFunction(() => document.body.innerText.includes("Inside A"), { timeout: 4000 });
    await (await button(page, "Open as its own repository")).click();
    await sleep(500);
    const picked = await page.evaluate(() => JSON.parse(localStorage.getItem("gitswitch:changes.repo") ?? '""'));
    ok("Open as its own repository switches the page to A", picked === "/repos/gitswitch/A", picked);
    ok("  reading A as the main repository", await page.evaluate(() => window.__CALLS__.some((c) => c.cmd === "changes_repo_status" && c.args.repoPath === "/repos/gitswitch/A")));
    ok("  which has no sections of its own", !(await text(page)).includes("Inside A"));
    await page.close();
  }
  {
    const resolvedB = { ...SUB_STATUSES[1], status: { ...SUB_STATUSES[1].status, entries: [], conflicted_count: 0 } };
    const page = await open(SCENARIOS.subSections, { ...subOpts, submoduleStatuses: [SUB_STATUSES[0], resolvedB, SUB_QUIET] });
    await page.waitForFunction(() => document.body.innerText.includes("Inside B"), { timeout: 4000 });
    ok("a submodule with nothing to do is one line, not a section", (await text(page)).includes("1 other submodule has nothing to commit") && !(await text(page)).includes("Inside C"));
    ok("once resolved, Continue in B is enabled", (await buttonState(page, "Continue in B"))?.disabled === false);
    await (await button(page, "Continue in B")).click();
    await sleep(300);
    const c = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_continue"));
    ok("  and continues the rebase inside B", c?.args?.repoPath === "/repos/gitswitch/B");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.subSections, { submodules: SUBMODULES, subInner: SUB_INNER });
    await sleep(300);
    const s = await text(page);
    ok("with no submodule statuses no section renders", !s.includes("Inside A") && !s.includes("Inside B"));
    await page.close();
  }
  {
    // The sync paused inside A: its rebase belongs to the sync, and the backend refuses a plain continue/abort there.
    const page = await open(SCENARIOS.syncPausedInSub, { submoduleStatuses: [SUB_SYNC_PAUSED] });
    await page.waitForFunction(() => document.body.innerText.includes("Inside A"), { timeout: 4000 });
    const s = await text(page);
    ok("a rebase that belongs to the paused sync shows no Continue in A / Abort in A", s.includes("Rebase in progress inside A") && (await button(page, "Continue in A")) === null && (await button(page, "Abort in A")) === null);
    ok("  and points at the paused update's own buttons", s.includes("Finish it with Continue update / Abort update above") && (await button(page, "Abort update")) !== null);
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Conflict helpers");
  {
    const page = await open(SCENARIOS.conflicted);
    const s = await text(page);
    ok("a merge conflict says what mine and theirs mean", s.includes("mine = main") && s.includes("theirs = the branch being merged in"));
    const row = await rowWith(page, "conflict.txt");
    ok("each row offers Keep mine and Take theirs, naming the sides", row !== null && row.buttons.some((b) => b.title === "Keep mine (main)") && row.buttons.some((b) => b.title === "Take theirs (the branch being merged in)"));
    ok("  next to Mark resolved", row.buttons.some((b) => b.title === "Mark resolved"));
    await clickInRow(page, "conflict.txt", { title: "Take theirs (the branch being merged in)" });
    await sleep(300);
    const th = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_resolve_side"));
    ok("Take theirs resolves that file with theirs", th?.args?.paths?.length === 1 && th.args.paths[0] === "conflict.txt" && th.args.side === "theirs");
    await (await button(page, "Keep mine for all")).click();
    await sleep(300);
    const all = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_resolve_side")[1]);
    ok("Keep mine for all sends every conflicted path with mine", all?.args?.side === "mine" && all.args.paths.length === 1 && all.args.paths[0] === "conflict.txt");
    await page.close();
  }
  {
    const page = await open(SCENARIOS.rebasingConflicted);
    const s = await text(page);
    ok("in a rebase, mine is the commit being replayed", s.includes("mine = your commit being replayed") && s.includes("theirs = origin/main"));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.syncPausedInSub);
    const row = await rowWith(page, "both modified");
    ok("a conflicted gitlink row with no commit named for either side has no side buttons", row !== null && !row.buttons.some((b) => b.title.startsWith("Keep mine") || b.title.startsWith("Take theirs")));
    await page.close();
  }
  {
    // A conflicted submodule pointer whose sides the status names: Keep mine / Take theirs move it there.
    const pointer = {
      ...SCENARIOS.conflicted.entries[0],
      path: "vendor/lib",
      is_submodule: true,
      stage_modes: ["160000", "160000", "160000"],
      stage_oids: ["a".repeat(40), "b".repeat(40), "c".repeat(40)],
      pointer_mine: "b".repeat(40),
      pointer_theirs: "c".repeat(40),
    };
    const page = await open({ ...SCENARIOS.conflicted, entries: [...SCENARIOS.conflicted.entries, pointer], conflicted_count: 2 });
    const row = await rowWith(page, "vendor/lib");
    ok("a conflicted submodule pointer offers Keep mine and Take theirs, naming the commit each records", row !== null && row.buttons.some((b) => b.title.startsWith("Keep mine (main): vendor/lib at bbbbbbb")) && row.buttons.some((b) => b.title.startsWith("Take theirs (the branch being merged in): vendor/lib at ccccccc")), JSON.stringify(row?.buttons));
    await clickInRow(page, "vendor/lib", { text: "Take theirs" });
    await sleep(300);
    const th = await page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_resolve_side").at(-1));
    ok("  Take theirs resolves that pointer with theirs", th?.args?.paths?.length === 1 && th.args.paths[0] === "vendor/lib" && th.args.side === "theirs", JSON.stringify(th?.args));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.stashConflict);
    const s = await text(page);
    ok("conflicts from a stash say so", s.includes("came from applying a stash") && s.includes("still in the list"));
    ok("  with no operation banner to continue or abort", !s.includes("in progress"));
    const row = await rowWith(page, "conflict.txt");
    ok("  and Discard is the third way out", row !== null && row.buttons.some((b) => b.title === "Discard — this cannot be undone"));
    await page.close();
  }

  // -----------------------------------------------------------------
  section("Layout");
  // Measure <main>, not documentElement: main has overflow-y-auto, so it
  // scrolls horizontally on its own and the document never reports overflow.
  const longPathStatus = {
    ...SCENARIOS.dirty,
    entries: [
      ...SCENARIOS.dirty.entries,
      { ...SCENARIOS.dirty.entries[2], path: "packages/worker/src/infrastructure/persistence/repositories/very-long-name.ts" },
      { ...SCENARIOS.dirty.entries[2], path: ".seed/gate-receipts/local-e297545bea5310a95a353cc6867072e3cfab5cca.json" },
    ],
  };
  for (const width of [700, 760, 900, 1024, 1280]) {
    const page = await open({ ...longPathStatus, has_submodules: true }, { width, submodules: SUBMODULES, lfs: LFS_POINTERS, submoduleStatuses: SUB_STATUSES, stashes: STASHES });
    await sleep(300);
    const overflow = await page.evaluate(() => {
      const m = document.querySelector("main");
      return { need: m.scrollWidth, have: m.clientWidth };
    });
    ok(`no horizontal overflow at ${width}px, even with long paths`, overflow.need <= overflow.have + 1, `main needs ${overflow.need}px but has ${overflow.have}px`);
    await page.close();
  }
  {
    const page = await open(longPathStatus, { width: 700 });
    const truncated = await page.evaluate(() =>
      [...document.querySelectorAll("span")]
        .filter((s) => s.textContent.includes("very-long-name.ts"))
        .some((s) => s.scrollWidth > s.clientWidth + 1)
    );
    ok("a long file path truncates instead of stretching the layout", truncated);
    ok("the side column is still reachable when narrow", await page.evaluate(() => [...document.querySelectorAll("h3")].some((h) => h.innerText === "Push access")));
    await page.close();
  }
  {
    const page = await open(SCENARIOS.subSections, { width: 700, submodules: [...SUBMODULES, SUBMODULE_A], subInner: SUB_INNER, submoduleStatuses: SUB_STATUSES, stashes: STASHES });
    await page.waitForFunction(() => document.body.innerText.includes("Inside A"), { timeout: 4000 });
    await sleep(300);
    const overflow = await page.evaluate(() => {
      const m = document.querySelector("main");
      return { need: m.scrollWidth, have: m.clientWidth };
    });
    ok("submodule sections don't overflow at 700px", overflow.need <= overflow.have + 1, `main needs ${overflow.need}px but has ${overflow.have}px`);
    const truncated = await page.evaluate(() =>
      [...document.querySelectorAll("span")]
        .filter((s) => s.textContent.includes("long/name.ts"))
        .some((s) => s.scrollWidth > s.clientWidth + 1)
    );
    ok("  and a long path inside a submodule truncates", truncated);
    await page.close();
  }

  section("A fetch flag going stale is not a move: no full-page reload");
  {
    // The page re-reads everything (submodules, workspace, history) when the
    // repository moved — and once when a fetch just happened. The "fetched a
    // moment ago" flag expiring ten seconds later used to count as a move too,
    // so every fetch cost two full reloads, hundreds of git runs each.
    const page = await open({ ...SCENARIOS.submodules, last_fetch_secs: 2 }, { submodules: SUBMODULES, submoduleStatuses: SUB_STATUSES, workspace: WORKSPACE_TWO });
    await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "workspace_info"), { timeout: 4000 });
    await sleep(4200); // past the focus refresh's minimum interval
    const reloads = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "workspace_info").length);
    const statuses = () => page.evaluate(() => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status" && c.args.repoPath === "/repos/gitswitch").length);
    const before = await reloads();
    const readsBefore = await statuses();
    // The flag has expired by the next read; coming back to the window re-reads the status.
    await page.evaluate(() => { window.__SCENARIO__ = { ...window.__SCENARIO__, last_fetch_secs: 25 }; });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status" && c.args.repoPath === "/repos/gitswitch").length > n, { timeout: 4000 }, readsBefore);
    await sleep(600);
    ok("the status was re-read on return", (await statuses()) > readsBefore);
    ok("  but the flag expiring did not reload the whole page", (await reloads()) === before, `workspace_info read ${(await reloads()) - before} more time(s)`);
    // A fetch that just happened is a move worth one reload.
    await sleep(4200);
    await page.evaluate(() => { window.__SCENARIO__ = { ...window.__SCENARIO__, last_fetch_secs: 1 }; });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "workspace_info").length > n, { timeout: 4000 }, before).catch(() => null);
    ok("  a fresh fetch reloads the page once", (await reloads()) === before + 1, `workspace_info read ${(await reloads()) - before} more time(s)`);
    await page.close();
  }

  // --- Find repositories --------------------------------------------------
  {
    const at = "2026-01-01T00:00:00Z";
    const prof = (id, name, key, isDefault, over = {}) => ({ id, name, git_name: name, git_email: `${id}@example.test`, ssh_key_path: key, is_default: isDefault, allow_push: true, signing_enabled: false, directories: [], remote_patterns: [], github_login: null, created_at: at, updated_at: at, ...over });
    const PROFILES = [prof("pp", "Personal", "/Users/me/.ssh/id_me", true), prof("pw", "Work", "/Users/me/.ssh/id_work", false, { remote_patterns: ["acme-rules/"] })];
    const fr = (name, over = {}) => {
      const owner = over.owner ?? "x";
      return { path: `/Users/me/code/${name}`, remote_url: owner ? `git@github.com:${owner}/${name}.git` : "", owner, name: owner ? name : "", push_owner: owner, push_name: owner ? name : "", gitdir_elsewhere: false, commits_as: { profile_id: "pp", via: "default" }, ...over };
    };
    const FOUND = {
      home: "/Users/me",
      roots: ["/clones", "/w", "/Users/me"],
      already_listed: 3,
      truncated: [],
      unreadable: [],
      rejected: [],
      linked: [],
      cancelled: false,
      repos: [
        fr("feature-wt", { owner: "me-home", gitdir_elsewhere: true }),
        fr("local-only", { owner: "" }),
        fr("mine", { owner: "me-home" }),
        fr("public-lib", { owner: "vercel" }),
        fr("ruled", { owner: "acme-rules", commits_as: { profile_id: "pw", via: "rule" } }),
        fr("shared", { owner: "orgx" }),
        fr("sso", { owner: "bigorg" }),
        fr("tool", { owner: "acme" }),
      ],
    };
    const V = (push, priv) => ({ state: "visible", push, admin: false, private: priv, why: null });
    const INV = { state: "invisible", push: false, admin: false, private: null, why: null };
    const MATRIX = {
      accounts: [{ login: "Me-Home", source: "GitHub CLI" }, { login: "me-work", source: "GitHub CLI" }],
      problems: [],
      access: {
        "me-home/mine": { "me-home": V(true, true), "me-work": INV },
        "acme/tool": { "me-home": INV, "me-work": V(true, true) },
        "vercel/public-lib": { "me-home": V(false, false), "me-work": V(false, false) },
        "bigorg/sso": { "me-home": INV, "me-work": { state: "unknown", push: false, admin: false, private: null, why: "single sign-on: the token is not authorized for this organization" } },
        "orgx/shared": { "me-home": V(true, false), "me-work": V(true, false) },
      },
      cancelled: false,
    };
    const FIND = { result: FOUND, profiles: PROFILES, keyLogins: { "/Users/me/.ssh/id_me": "Me-Home", "/Users/me/.ssh/id_work": "me-work" }, matrix: MATRIX, hints: { orgx: "pw" } };
    const calls = (page, cmd) => page.evaluate((cmd) => window.__CALLS__.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
    const rowText = (page, name) => page.evaluate((name) => [...document.querySelectorAll("[data-find-row]")].find((r) => r.dataset.findRow.endsWith(`/${name}`))?.innerText ?? "", name);
    const rowNames = (page) => page.evaluate(() => [...document.querySelectorAll("[data-find-row]")].map((r) => r.dataset.findRow.split("/").pop()));
    const openFind = async (page) => {
      await (await button(page, "Find repositories"))?.click();
      await page.waitForFunction(() => document.body.innerText.includes("Looking in your home folder"), { timeout: 4000 });
    };
    const closeFind = (page) => page.evaluate(() => [...document.querySelectorAll("h2")].find((h) => h.innerText === "Find repositories")?.parentElement.querySelector("button")?.click());
    /** A button inside the Find repositories dialog, by its label (exact, else the first starting with it). */
    const findButton = (page, label, press) =>
      page.evaluate(
        (label, press) => {
          const box = [...document.querySelectorAll("h2")].find((h) => h.innerText === "Find repositories")?.closest(".relative");
          const all = box ? [...box.querySelectorAll("button")] : [];
          const b = all.find((x) => x.innerText.trim() === label) ?? all.find((x) => x.innerText.trim().startsWith(label));
          if (b && press) b.click();
          return !!b;
        },
        label,
        press
      );
    const press = (page, label) => findButton(page, label, true);
    const has = (page, label) => findButton(page, label, false);
    const waitRows = (page, n) => page.waitForFunction((n) => document.querySelectorAll("[data-find-row]").length === n, { timeout: 6000 }, n).catch(() => null);

    section("Find repositories: clones no profile's folders hold, each proposed to the profile whose account can reach it");
    {
      const page = await open(SCENARIOS.clean, { find: FIND, storage: { "sparse.parentDir": "/clones", "autoassign.root": "/w" } });
      ok("the Repository page has a Find repositories button", !!(await button(page, "Find repositories")));
      await openFind(page);
      await sleep(300);
      ok("the first time, it says what it will read and searches only when asked", (await has(page, "Search")) && (await calls(page, "find_unlisted_repos")).length === 0, await text(page));
      await press(page, "Search");
      await waitRows(page, 8);
      const args = (await calls(page, "find_unlisted_repos"))[0] ?? {};
      ok("  the search takes the Clone page's and Auto Assign's remembered folders", JSON.stringify(args.extraRoots) === JSON.stringify(["/clones", "/w"]) && !!args.scanId, JSON.stringify(args));
      ok("  GitHub is asked about each origin once", JSON.stringify(((await calls(page, "repo_access_matrix"))[0] ?? {}).repos?.slice().sort()) === JSON.stringify(["acme-rules/ruled", "acme/tool", "bigorg/sso", "me-home/mine", "orgx/shared", "vercel/public-lib"]), JSON.stringify(await calls(page, "repo_access_matrix")));
      const mine = await rowText(page, "mine");
      ok("a repository only one profile's account can push to is proposed to that profile", mine.includes("push · Me-Home") && mine.includes("Personal (Me-Home)"), mine);
      const tool = await rowText(page, "tool");
      ok("  and the row says whose email it commits with now, and after", tool.includes("push · me-work") && tool.includes("Commits as Personal · after adding: Work"), tool);
      const pub = await rowText(page, "public-lib");
      ok("a public repository nobody can push to is not proposed", pub.includes("anyone can read it") && pub.includes("Pick a profile"), pub);
      const sso = await rowText(page, "sso");
      ok("a check GitHub could not answer proposes nothing and says why", sso.includes("check failed · me-work: single sign-on") && sso.includes("Pick a profile"), sso);
      ok("a repository that is not on GitHub says so", (await rowText(page, "local-only")).includes("not on GitHub"));
      const ruled = await rowText(page, "ruled");
      ok("a clone a remote rule already gives a profile is proposed to that profile", ruled.includes("Work's remote rule") && ruled.includes("Work (me-work)"), ruled);
      const wt = await rowText(page, "feature-wt");
      ok("a worktree is offered only the profile its git folder already gives it", wt.includes("a worktree: it commits as Personal") && wt.includes("Personal"), wt);
      const shared = await rowText(page, "shared");
      ok("an organisation's repository several profiles can push to: its other clones' profile is preselected", shared.includes("several profiles can push · your other orgx clones use Work") && shared.includes("Work (me-work)"), shared);
      const fits = await page.evaluate(() => {
        const box = [...document.querySelectorAll("h2")].find((h) => h.innerText === "Find repositories")?.closest(".relative");
        const rows = [...document.querySelectorAll("[data-find-row]")];
        return !!box && box.getBoundingClientRect().right <= window.innerWidth && rows.every((r) => r.scrollWidth <= r.clientWidth + 1);
      });
      ok("  the dialog and its rows fit the window", fits);
      const listedBefore = (await calls(page, "history_list_repos")).length;
      await press(page, "Add 5 repositories to their profiles");
      await page.waitForFunction(() => document.body.innerText.includes("Added 5 repositories"), { timeout: 4000 }).catch(() => null);
      const added = (await calls(page, "profile_folders_add"))[0]?.changes ?? [];
      ok(
        "Add puts each chosen repository under its profile, and nothing else",
        JSON.stringify(added.map((c) => `${c.path.split("/").pop()}:${c.profile_id}`)) === JSON.stringify(["feature-wt:pp", "mine:pp", "ruled:pw", "shared:pw", "tool:pw"]),
        JSON.stringify(added)
      );
      ok("  the Repository page reads its list again", (await calls(page, "history_list_repos")).length > listedBefore);
      ok("  what was not added stays for review", JSON.stringify(await rowNames(page)) === JSON.stringify(["local-only", "public-lib", "sso"]), JSON.stringify(await rowNames(page)));
      await press(page, "Undo");
      await sleep(400);
      const removed = (await calls(page, "profile_folders_remove"))[0]?.changes ?? [];
      ok("Undo takes exactly those off again", removed.length === 5 && removed.every((c) => added.some((a) => a.path === c.path && a.profile_id === c.profile_id)), JSON.stringify(removed));
      await page.close();
    }

    section("Find repositories: clear matches added straight away, with Undo after closing");
    {
      const page = await open(SCENARIOS.clean, { find: FIND, storage: { "findrepos.autoAdd": true, "findrepos.searched": true } });
      await openFind(page);
      await page.waitForFunction(() => document.body.innerText.includes("Added 4 repositories"), { timeout: 6000 }).catch(() => null);
      const added = (await calls(page, "profile_folders_add"))[0]?.changes ?? [];
      ok("once searched before, opening searches at once", (await calls(page, "find_unlisted_repos")).length === 1);
      ok("  the clear ones are added without a click — and the preselected guess is not", JSON.stringify(added.map((c) => c.path.split("/").pop())) === JSON.stringify(["feature-wt", "mine", "ruled", "tool"]), JSON.stringify(added));
      ok("  the rest wait for review", JSON.stringify(await rowNames(page)) === JSON.stringify(["local-only", "public-lib", "shared", "sso"]), JSON.stringify(await rowNames(page)));
      await closeFind(page);
      await sleep(300);
      await openFind(page);
      await sleep(400);
      ok("opened again, it shows what was added with Undo, and does not search over it", (await text(page)).includes("Added 4 repositories") && (await has(page, "Undo")) && (await calls(page, "find_unlisted_repos")).length === 1);
      await press(page, "Undo");
      await sleep(400);
      ok("  Undo takes those four off", ((await calls(page, "profile_folders_remove"))[0]?.changes ?? []).length === 4);
      await page.close();
    }

    section("Find repositories: closing while it searches adds nothing");
    {
      const page = await open(SCENARIOS.clean, { find: { ...FIND, hold: true }, storage: { "findrepos.autoAdd": true, "findrepos.searched": true } });
      await openFind(page);
      await page.waitForFunction(() => typeof window.__RELEASE_FIND__ === "function", { timeout: 4000 }).catch(() => null);
      await page.waitForFunction(() => document.body.innerText.includes("1,536 folders"), { timeout: 3000 }).catch(() => null);
      ok("while it looks, it says how far it has got", (await text(page)).includes("Looking for repositories · 1,536 folders"), await text(page));
      await closeFind(page);
      await sleep(200);
      ok("closing stops the search", (await calls(page, "find_repos_cancel")).length === 1);
      await page.evaluate(() => window.__RELEASE_FIND__());
      await sleep(600);
      ok("  and what it found after that is not added", (await calls(page, "profile_folders_add")).length === 0 && (await calls(page, "repo_access_matrix")).length === 0);
      await page.close();
    }

    section("Find repositories: nothing new, and the places it could not search");
    {
      const NONE = { ...FOUND, repos: [], already_listed: 7 };
      const page = await open(SCENARIOS.clean, { find: { ...FIND, result: NONE, pick: "/extra/place" }, storage: { "findrepos.searched": true } });
      await openFind(page);
      await page.waitForFunction(() => document.body.innerText.includes("already on the Repository page"), { timeout: 4000 }).catch(() => null);
      ok("when every repository is listed already, it says so with the count", (await text(page)).includes("Every repository in these places is already on the Repository page (7)."));
      await page.evaluate(() => {
        window.__FOUND__ = {
          home: "/Users/me", roots: ["/Users/me"], repos: [], already_listed: 0, cancelled: false,
          truncated: [{ place: "/Users/me", why: "stopped after 30 seconds" }],
          unreadable: ["/Users/me/Desktop"],
          rejected: [{ place: "relative/x", why: "not a full path" }],
          linked: [{ from: "/Users/me/code", to: "/Volumes/SSD/code" }],
        };
      });
      await press(page, "Search again");
      await page.waitForFunction(() => document.body.innerText.includes("Look there too"), { timeout: 4000 }).catch(() => null);
      const t2 = await text(page);
      ok("a place cut short says where and why", t2.includes("~: stopped after 30 seconds"), t2);
      ok("  a folder it could not read is named", t2.includes("Could not read ~/Desktop"), t2);
      ok("  a place asked for that is not usable says why", t2.includes("Not searched: relative/x (not a full path)"), t2);
      ok("  a linked folder that leads elsewhere is offered", t2.includes("~/code is a link to /Volumes/SSD/code, which was not searched."), t2);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Look there too")?.click());
      await sleep(500);
      const last = (await calls(page, "find_unlisted_repos")).pop() ?? {};
      ok("Look there too searches it, and remembers it", (last.extraRoots ?? []).includes("/Volumes/SSD/code") && (await page.evaluate(() => localStorage.getItem("gitswitch:findrepos.places") ?? "")).includes("/Volumes/SSD/code"), JSON.stringify(last));
      await press(page, "Also look in…");
      await sleep(500);
      const again = (await calls(page, "find_unlisted_repos")).pop() ?? {};
      ok("Also look in… adds the folder picked and searches again", (again.extraRoots ?? []).includes("/extra/place"), JSON.stringify(again));
      await page.close();
    }

    section("Find repositories: tick what to add — select all, clear matches, filter chips, search, one profile for the ticked ones, hide");
    {
      const NINE = { ...FIND, result: { ...FOUND, repos: [...FOUND.repos, fr("zeta-extra", { owner: "me-home" })] } };
      const page = await open(SCENARIOS.clean, { find: NINE, storage: { "findrepos.searched": true } });
      await openFind(page);
      await waitRows(page, 9);
      const picked = () => page.evaluate(() => document.querySelector("[data-find-picked]")?.innerText ?? "");
      const tick = (name) => page.evaluate((name) => document.querySelector(`input[aria-label="Select ${name}"]`)?.click(), name);
      const chip = (k) => page.evaluate((k) => document.querySelector(`[data-find-chip="${k}"]`)?.click(), k);
      const chipText = (k) => page.evaluate((k) => document.querySelector(`[data-find-chip="${k}"]`)?.innerText ?? "", k);
      ok("rows with a proposed profile start ticked; the count says so", (await picked()) === "5 of 9 selected", await picked());
      ok("  the chips count clear matches, rows needing a choice and rows not on GitHub", (await chipText("clear")) === "Clear match 4" && (await chipText("offline")) === "Not on GitHub 1" && (await chipText("choose")) === "Needs a choice 4", [await chipText("clear"), await chipText("choose"), await chipText("offline")].join(" | "));
      await chip("offline");
      await sleep(150);
      ok("a chip shows only its rows", JSON.stringify(await rowNames(page)) === JSON.stringify(["local-only"]), JSON.stringify(await rowNames(page)));
      await chip("all");
      await press(page, "Select none");
      await sleep(150);
      ok("Select none unticks everything, and Add has nothing to add", (await picked()) === "0 of 9 selected" && (await has(page, "Add 0 repositories to their profiles")));
      await press(page, "Select clear matches");
      await sleep(150);
      ok("Select clear matches ticks exactly the clear ones", (await picked()) === "4 of 9 selected", await picked());
      await page.evaluate(() => document.querySelector('input[aria-label="Select all"]')?.click());
      await sleep(150);
      ok("Select all ticks every row", (await picked()) === "9 of 9 selected", await picked());
      await page.evaluate(() => document.querySelector('input[aria-label="Select all"]')?.click());
      await sleep(150);
      ok("  and unticks them again", (await picked()) === "0 of 9 selected", await picked());

      const filterBox = await page.$('input[aria-label="Filter repositories"]');
      ok("with more than eight rows there is a filter box", !!filterBox);
      await filterBox?.type("zeta");
      await sleep(150);
      ok("  typing filters the rows by name, folder or owner", JSON.stringify(await rowNames(page)) === JSON.stringify(["zeta-extra"]), JSON.stringify(await rowNames(page)));
      await page.evaluate(() => document.querySelector('input[aria-label="Select all shown"]')?.click());
      await sleep(150);
      ok("  Select all then ticks only the rows shown", (await picked()) === "1 of 9 selected", await picked());
      await filterBox?.click({ clickCount: 3 });
      await page.keyboard.press("Backspace");
      await sleep(150);

      await tick("feature-wt");
      await tick("public-lib");
      await sleep(150);
      ok("ticking rows adds them to the count", (await picked()) === "3 of 9 selected", await picked());
      ok("  a ticked row with no profile says it will be skipped, and so does the footer", (await rowText(page, "public-lib")).includes("Pick a profile for it, or it is skipped") && (await text(page)).includes("2 selected have no profile and are skipped"), await rowText(page, "public-lib"));
      await page.evaluate(() => [...document.querySelectorAll("[data-find-bulk] button")].find((b) => b.innerText.trim() === "Pick a profile")?.click());
      await sleep(150);
      await page.evaluate(() => [...document.querySelectorAll("[data-find-bulk] button")].find((b) => b.innerText.trim().startsWith("Work"))?.click());
      await sleep(200);
      const note = await page.evaluate(() => document.querySelector("[data-find-bulk] [role=status]")?.innerText ?? "");
      ok("one profile for the ticked rows: set where it can be, kept where git already ties the row to another", note.includes("2 repositories set to Work") && note.includes("1 kept the profile git already uses for it: feature-wt"), note);
      ok("  the rows show it", (await rowText(page, "public-lib")).includes("Work (me-work)") && (await rowText(page, "feature-wt")).includes("Personal"), await rowText(page, "public-lib"));

      await page.evaluate(() => document.querySelector('button[aria-label="Hide sso"]')?.click());
      await sleep(200);
      ok("Hide takes a row off the list, and remembers it", !(await rowNames(page)).includes("sso") && (await page.evaluate(() => localStorage.getItem("gitswitch:findrepos.hidden") ?? "")).includes("/sso") && (await text(page)).toLowerCase().includes("1 hidden"), JSON.stringify(await rowNames(page)));
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "show them")?.click());
      await sleep(150);
      ok("  show them brings it back greyed, with Show again", (await rowNames(page)).includes("sso") && (await rowText(page, "sso")).includes("Show again"));

      await press(page, "Add 3 repositories to their profiles");
      await page.waitForFunction(() => document.body.innerText.includes("Added 3 repositories"), { timeout: 4000 }).catch(() => null);
      const added = ((await calls(page, "profile_folders_add"))[0]?.changes ?? []).map((c) => `${c.path.split("/").pop()}:${c.profile_id}`);
      ok("Add takes only the ticked rows that have a profile", JSON.stringify(added) === JSON.stringify(["feature-wt:pp", "public-lib:pw", "zeta-extra:pw"]), JSON.stringify(added));
      await page.close();

      const again = await open(SCENARIOS.clean, { find: FIND, storage: { "findrepos.searched": true, "findrepos.autoAdd": true, "findrepos.hidden": ["/Users/me/code/mine"] } });
      await openFind(again);
      await again.waitForFunction(() => document.body.innerText.includes("Added 3 repositories"), { timeout: 6000 }).catch(() => null);
      const auto = ((await calls(again, "profile_folders_add"))[0]?.changes ?? []).map((c) => c.path.split("/").pop());
      ok("a hidden row is never added straight away", JSON.stringify(auto) === JSON.stringify(["feature-wt", "ruled", "tool"]), JSON.stringify(auto));
      await again.close();
    }

    section("Find repositories: the ones a profile's folder already holds are shown too, labelled with the profile and its account");
    {
      const LISTED = [
        { path: "/Users/me/work/api", profile_id: "pw", profile_name: "Work", github_login: null },
        { path: "/Users/me/code/site", profile_id: "pp", profile_name: "Personal", github_login: "Me-Home" },
      ];
      const page = await open(SCENARIOS.clean, { find: { ...FIND, result: { ...FOUND, already_listed: 2, listed: LISTED } }, storage: { "findrepos.searched": true } });
      await openFind(page);
      await waitRows(page, 8);
      const added = () => page.evaluate(() => [...document.querySelectorAll("[data-find-listed]")].map((r) => r.innerText.replace(/\s+/g, " ").trim()));
      const a1 = await added();
      ok("they are listed after the others, each saying which profile and account it is with", JSON.stringify(a1) === JSON.stringify(["api · ~/work/api Already in Work (me-work)", "site · ~/code/site Already in Personal (Me-Home)"]), JSON.stringify(a1));
      ok("  they take no part in choosing: no checkbox, no picker, not counted", (await page.$$('[data-find-listed] input, [data-find-listed] button')).length === 0 && (await page.evaluate(() => document.querySelector("[data-find-picked]")?.innerText)) === "5 of 8 selected");
      ok("  a chip shows only them", (await page.evaluate(() => document.querySelector('[data-find-chip="added"]')?.innerText)) === "Already added 2");
      await page.evaluate(() => document.querySelector('[data-find-chip="added"]')?.click());
      await sleep(150);
      ok("  with nothing else, and no 'Nothing here matches'", (await rowNames(page)).length === 0 && (await added()).length === 2 && !(await text(page)).includes("Nothing here matches"));
      await page.evaluate(() => document.querySelector('[data-find-chip="clear"]')?.click());
      await sleep(150);
      ok("  another chip leaves them out", (await added()).length === 0);
      await press(page, "Add 5 repositories to their profiles");
      await page.waitForFunction(() => document.body.innerText.includes("Added 5 repositories"), { timeout: 4000 }).catch(() => null);
      ok("adding is as before: the five chosen, none of these", ((await calls(page, "profile_folders_add"))[0]?.changes ?? []).length === 5);
      await page.close();

      const all = await open(SCENARIOS.clean, { find: { ...FIND, result: { ...FOUND, repos: [], already_listed: 2, listed: LISTED } }, storage: { "findrepos.searched": true } });
      await openFind(all);
      await all.waitForFunction(() => document.querySelectorAll("[data-find-listed]").length === 2, { timeout: 4000 }).catch(() => null);
      const t = await text(all);
      ok("when every repository is added already, it says so and lists them, with the account the profile names", t.includes("Every repository in these places is already on the Repository page (2).") && t.includes("Already in Personal (Me-Home)") && t.includes("Already in Work"), t.slice(0, 900));
      await all.close();
    }
  }

  // --- GitHub: pull requests, review & merge, collaborators -----------------
  {
    const PR = (n, state, extra = {}) => ({
      repo: "acme/app", number: n, title: `PR ${n}`, author: "me-home", draft: false, state, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-30T00:00:00Z",
      merged_at: state === "merged" ? "2026-10-20T00:00:00Z" : null, closed_at: state === "open" ? null : "2026-10-20T00:00:00Z", head_ref: `feat/${n}`, base_ref: "main",
      comments: null, labels: [], html_url: `https://github.com/acme/app/pull/${n}`, ...extra,
    });
    const DETAIL = {
      repo: "acme/app", number: 1, title: "PR 1", body: "Adds the thing.", author: "me-home", state: "open", draft: false, merged_by: null, merged_at: null,
      mergeable: true, mergeable_state: "clean", head_ref: "feat/1", head_sha: "abc1234def5678", head_repo: "acme/app", base_ref: "main", default_branch: "main",
      additions: 3, deletions: 1, changed_files: 2, commits: 2, comments: 1, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-30T00:00:00Z",
      html_url: "https://github.com/acme/app/pull/1", merge_methods: ["merge", "squash"], merge_methods_known: true, can_push: true, is_admin: true, viewer: "work-me",
      reviews: [{ login: "pal", state: "APPROVED", submitted_at: "2026-10-29T00:00:00Z" }], checks: [{ name: "build", state: "success", url: null }, { name: "lint", state: "failure", url: null }],
      notes: [], can_delete_branch: true,
    };
    const GH = {
      context: {
        owner: "acme", name: "app", not_github: null, profile_login: "work-me", suggested: "gh:work-me",
        accounts: [
          { account: "gh:me-home", login: "me-home", source: "GitHub CLI", permission: "read", private: true, why: null },
          { account: "gh:work-me", login: "work-me", source: "GitHub CLI", permission: "admin", private: true, why: null },
        ],
      },
      accounts: [{ key: "gh:me-home", label: "me-home", source: "GitHub CLI" }, { key: "gh:work-me", label: "work-me", source: "GitHub CLI" }],
      pulls: [PR(1, "open"), PR(2, "open", { draft: true, title: "Draft thing" }), PR(3, "merged"), PR(4, "closed"), PR(5, "merged", { title: "Old fix" })],
      search: [PR(9, "open", { repo: "other/lib", title: "Elsewhere", head_ref: null, base_ref: null, comments: 2, author: "pal" }), PR(10, "merged", { repo: "acme/app", title: "Mine merged", head_ref: null, base_ref: null })],
      detail: DETAIL,
      details: { 2: { draft: true, title: "Draft thing", head_ref: "feat/2" } },
      files: { truncated: false, files: [
        { path: "src/a.txt", previous_path: null, status: "modified", additions: 1, deletions: 1, diff: { path: "src/a.txt", staged: false, lines: [{ kind: "hunk", text: "@@ -1 +1 @@" }, { kind: "del", text: "-old line" }, { kind: "add", text: "+new line" }], is_binary: false, truncated: false, total_lines: 3, added: 1, removed: 1, empty_reason: null } },
        { path: "logo.png", previous_path: null, status: "added", additions: 0, deletions: 0, diff: { path: "logo.png", staged: false, lines: [], is_binary: false, truncated: false, total_lines: 0, added: 0, removed: 0, empty_reason: "GitHub shows no diff for this file (binary, or too large)." } },
      ] },
      commits: [{ sha: "c1aaaaaaaa", title: "first", author: "me-home", date: null }, { sha: "c2bbbbbbbb", title: "second", author: "pal", date: null }],
      people: { collaborators: [{ login: "acme", role: "admin", is_owner: true }, { login: "pal", role: "write", is_owner: false }], invitations: [{ id: 77, login: "newbie", role: "write", created_at: "2026-10-30T00:00:00Z", inviter: "work-me" }], note: null },
    };
    const gcalls = (page, cmd) => page.evaluate((cmd) => window.__CALLS__.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
    const pullRows = (page) => page.evaluate(() => [...document.querySelectorAll("[data-pull-row]")].map((r) => r.dataset.pullRow));
    const clickText = (page, sel, label) => page.evaluate((sel, label) => { const b = [...document.querySelectorAll(sel)].find((x) => x.innerText.trim() === label); b?.click(); return !!b; }, sel, label);
    const pill = (page, label) => clickText(page, "[role=group] button", label);
    const inPanel = (page, label) => page.evaluate((label) => { const d = document.querySelector('[role=dialog][aria-label^="Pull request"]'); const b = d && [...d.querySelectorAll("button")].find((x) => x.innerText.trim() === label); if (b && !b.disabled) b.click(); return b ? (b.disabled ? "disabled" : "clicked") : "missing"; }, label);
    const panelText = (page) => page.evaluate(() => document.querySelector('[role=dialog][aria-label^="Pull request"]')?.innerText ?? "");
    const openTab = async (page) => {
      await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].find((t) => t.innerText.trim() === "GitHub")?.click());
      await page.waitForFunction(() => document.querySelectorAll("[data-pull-row]").length > 0, { timeout: 5000 }).catch(() => null);
    };

    section("GitHub tab: the open repository's pull requests, as the profile's account — filters, Load more, Refresh, another account");
    {
      const page = await open(SCENARIOS.clean, { gh: GH });
      ok("the Repository page has a GitHub tab", await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].some((t) => t.innerText.trim() === "GitHub")));
      ok("  nothing is asked of GitHub before the tab is opened", (await gcalls(page, "github_repo_context")).length === 0);
      await openTab(page);
      ok("opening it asks which account can act on the open repository", JSON.stringify((await gcalls(page, "github_repo_context"))[0]) === JSON.stringify({ repoPath: "/repos/gitswitch", repo: null }), JSON.stringify(await gcalls(page, "github_repo_context")));
      const t = await text(page);
      ok("  it acts as the profile's own account, and says what it may do", t.includes("acme/app") && t.includes("work-me · admin · this profile"), t.slice(0, 600));
      ok("  the open pull requests, as that account", JSON.stringify((await gcalls(page, "github_pulls"))[0]) === JSON.stringify({ account: "gh:work-me", owner: "acme", name: "app", state: "open", page: 1 }) && JSON.stringify(await pullRows(page)) === JSON.stringify(["acme/app#1", "acme/app#2"]), JSON.stringify(await gcalls(page, "github_pulls")));
      ok("  a draft says so", (await page.evaluate(() => document.querySelector('[data-pull-row="acme/app#2"]')?.innerText ?? "")).includes("Draft"));
      await pill(page, "Merged");
      await sleep(250);
      ok("Merged: only the merged ones", (await gcalls(page, "github_pulls")).at(-1)?.state === "merged" && JSON.stringify(await pullRows(page)) === JSON.stringify(["acme/app#3", "acme/app#5"]), JSON.stringify(await pullRows(page)));
      await pill(page, "Closed");
      await sleep(250);
      ok("Closed: the ones closed without merging", JSON.stringify(await pullRows(page)) === JSON.stringify(["acme/app#4"]), JSON.stringify(await pullRows(page)));
      await pill(page, "All");
      await sleep(250);
      ok("All: the first page, and Load more", (await pullRows(page)).length === 2 && !!(await button(page, "Load more")));
      await (await button(page, "Load more"))?.click();
      await sleep(250);
      ok("  Load more asks for the next page and adds it", (await gcalls(page, "github_pulls")).at(-1)?.page === 2 && (await pullRows(page)).length === 4, JSON.stringify(await pullRows(page)));
      await page.type('input[aria-label="Filter pull requests"]', "old fix");
      await sleep(150);
      ok("the filter box narrows what is loaded", JSON.stringify(await pullRows(page)) === JSON.stringify([]) || JSON.stringify(await pullRows(page)) === JSON.stringify(["acme/app#5"]), JSON.stringify(await pullRows(page)));
      await page.click('input[aria-label="Filter pull requests"]', { clickCount: 3 });
      await page.keyboard.press("Backspace");
      const before = (await gcalls(page, "github_pulls")).length;
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Refresh" && b.title === "Read the pull requests again")?.click());
      await sleep(250);
      ok("Refresh reads the list again", (await gcalls(page, "github_pulls")).length === before + 1);
      ok("  the state picked is remembered", (await page.evaluate(() => localStorage.getItem("gitswitch:github.pullState"))) === '"all"');
      await pill(page, "Open");
      await sleep(200);
      // Act as the other account.
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("work-me · admin"))?.click());
      await sleep(100);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("me-home · can read"))?.click());
      await sleep(250);
      ok("another account picked: the list is asked as it, and the pick is remembered for this repository", (await gcalls(page, "github_pulls")).at(-1)?.account === "gh:me-home" && (await page.evaluate(() => localStorage.getItem("gitswitch:github.actingAs") ?? "")).includes('"acme/app":"gh:me-home"'), JSON.stringify((await gcalls(page, "github_pulls")).at(-1)));
      await page.close();

      const notGh = await open(SCENARIOS.clean, { gh: { ...GH, context: { owner: null, name: null, not_github: "Its remote (https://gitlab.com/x/y.git) is not on GitHub.", accounts: [], suggested: null, profile_login: null } } });
      await notGh.evaluate(() => [...document.querySelectorAll('[role=tab]')].find((t) => t.innerText.trim() === "GitHub")?.click());
      await sleep(400);
      ok("a repository whose remote is not on GitHub says so, and asks nothing more", (await text(notGh)).includes("is not on GitHub. Pull requests and collaborators are for repositories on GitHub.") && (await gcalls(notGh, "github_pulls")).length === 0);
      await notGh.close();
    }

    section("Pull request: files with diffs, commits, checks and reviews; a review; merging with the reviewed commit");
    {
      const page = await open(SCENARIOS.clean, { gh: GH });
      await openTab(page);
      await page.evaluate(() => document.querySelector('[data-pull-row="acme/app#1"]')?.click());
      await page.waitForFunction(() => (document.querySelector('[role=dialog][aria-label^="Pull request"]')?.innerText ?? "").includes("No conflicts"), { timeout: 5000 }).catch(() => null);
      let pt = await panelText(page);
      ok("a row opens the pull request, as the account acting", JSON.stringify((await gcalls(page, "github_pull"))[0]) === JSON.stringify({ account: "gh:work-me", owner: "acme", name: "app", number: 1 }));
      ok("  what it merges, where, and its size", pt.includes("me-home wants to merge 2 commits into main from feat/1") && pt.includes("+3") && pt.includes("−1"), pt.slice(0, 400));
      ok("  whether it can be merged, its checks and its reviews", pt.includes("No conflicts with the base branch") && pt.toLowerCase().includes("checks · 1 of 2 passed") && /pal\s+approved/.test(pt) && pt.includes("Adds the thing."), pt.slice(200, 1200));
      ok("  the files are read only when asked for", (await gcalls(page, "github_pull_files")).length === 0);
      await clickText(page, '[role=dialog] [role=tab]', "Files (2)");
      await page.waitForFunction(() => document.querySelectorAll("[data-pull-file]").length === 2, { timeout: 4000 }).catch(() => null);
      ok("Files: each changed file with its size", (await gcalls(page, "github_pull_files")).length === 1 && (await panelText(page)).includes("2 files changed"));
      await page.evaluate(() => document.querySelector('[data-pull-file="src/a.txt"] button')?.click());
      await sleep(150);
      pt = await panelText(page);
      ok("  a file opens to its diff", pt.includes("-old line") && pt.includes("+new line"), pt.slice(0, 900));
      await page.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((b) => b.innerText.trim() === "Expand all")?.click());
      await sleep(150);
      ok("  Expand all opens every file, and a file without a diff says why", (await panelText(page)).includes("GitHub shows no diff for this file (binary, or too large)."));
      ok("  one Unified / Side by side choice above the files, none repeated per file", await page.evaluate(() => document.querySelectorAll("[role=dialog] [data-diff-toggle]").length === 1 && document.querySelectorAll("[data-pull-file] [data-diff-toggle]").length === 0));
      await page.evaluate(() => [...document.querySelectorAll("[role=dialog] [data-diff-toggle] button")].find((b) => b.innerText.trim() === "Side by side")?.click());
      await sleep(150);
      ok("  Side by side shows each file's diff as a table, old left and new right", await page.evaluate(() => { const r = document.querySelector('[role=dialog] [data-diff-view="split"] tr[data-split-row="pair"]'); return !!r && r.querySelector('[data-side="old"]').innerText === "old line" && r.querySelector('[data-side="new"]').innerText === "new line" && r.dataset.old === "1" && r.dataset.new === "1"; }));
      if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/pull-files-side-by-side.png` });
      await page.evaluate(() => [...document.querySelectorAll("[role=dialog] [data-diff-toggle] button")].find((b) => b.innerText.trim() === "Unified")?.click());
      await sleep(150);
      ok("  on Files, review and merge are folded into one bar, so the diffs get the height", await page.evaluate(() => !!document.querySelector('[data-pull-actions="folded"]') && !document.querySelector('textarea[aria-label="Review comment"]')));
      ok("  a file's diff scrolls with the page, not in a little box of its own", await page.evaluate(() => { const d = document.querySelector("[data-pull-diff]"); const cs = d && getComputedStyle(d); return !!cs && cs.maxHeight === "none" && cs.overflowY === "visible"; }));
      await page.setViewport({ width: 900, height: 650 });
      await sleep(200);
      const room = await page.evaluate(() => Math.round(document.querySelector("[role=dialog] .overflow-y-auto.flex-1")?.getBoundingClientRect().height ?? 0));
      ok("  in the app's own window size (900×650) the files get most of it", room >= 330, `${room}px`);
      await page.evaluate(() => [...document.querySelectorAll('[data-pull-actions="folded"] button')].find((b) => b.innerText.includes("Review or merge"))?.click());
      await sleep(150);
      ok("  Review or merge opens them right there, on Files", await page.evaluate(() => !!document.querySelector('[data-pull-actions="open"]') && !!document.querySelector('textarea[aria-label="Review comment"]') && document.querySelector('[role=dialog] [role=tab][aria-selected="true"]')?.innerText.startsWith("Files")));
      await page.evaluate(() => [...document.querySelectorAll('[data-pull-actions="open"] button')].find((b) => b.innerText.includes("Hide review and merge"))?.click());
      await sleep(150);
      ok("  and Hide folds them away again", await page.evaluate(() => !!document.querySelector('[data-pull-actions="folded"]')));
      await page.setViewport({ width: 1280, height: 900 });
      await sleep(150);
      await clickText(page, '[role=dialog] [role=tab]', "Commits (2)");
      await sleep(250);
      ok("Commits: each with its first line and author", (await panelText(page)).includes("first") && (await panelText(page)).includes("c2bbbbb"));

      await page.type('textarea[aria-label="Review comment"]', "Nice work");
      await inPanel(page, "Comment");
      await sleep(250);
      ok("a comment is sent as a review, with its words", JSON.stringify((await gcalls(page, "github_pull_review")).at(-1)) === JSON.stringify({ account: "gh:work-me", owner: "acme", name: "app", number: 1, event: "COMMENT", body: "Nice work" }), JSON.stringify(await gcalls(page, "github_pull_review")));
      ok("  Request changes waits for words", (await inPanel(page, "Request changes")) === "disabled");

      // Merge: squash, delete the branch.
      await page.evaluate(() => { const d = document.querySelector('[role=dialog][aria-label^="Pull request"]'); [...d.querySelectorAll("section[aria-label=Merge] button")].find((b) => b.innerText.includes("Create a merge commit"))?.click(); });
      await sleep(100);
      await page.evaluate(() => [...document.querySelectorAll("section[aria-label=Merge] button")].find((b) => b.innerText.trim() === "Squash and merge")?.click());
      await page.evaluate(() => document.querySelector('input[aria-label="Delete the branch after merging"]')?.click());
      await sleep(100);
      ok("the merge methods are the ones the repository allows", !(await panelText(page)).includes("Rebase and merge"));
      await inPanel(page, "Merge");
      await sleep(200);
      const confirm = await page.evaluate(() => [...document.querySelectorAll("h2")].find((h) => h.innerText === "Merge pull request #1?")?.parentElement?.parentElement?.innerText ?? "");
      ok("Merge asks first: what goes where, how, as whom, and only the reviewed commit", confirm.includes("feat/1 goes into main of acme/app by squashing, as @work-me") && confirm.includes("(up to abc1234)") && confirm.includes("The branch feat/1 is deleted afterwards."), confirm);
      ok("  nothing was merged before confirming", (await gcalls(page, "github_pull_merge")).length === 0);
      const listBefore = (await gcalls(page, "github_pulls")).length;
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Merge #1")?.click());
      await page.waitForFunction(() => (document.querySelector('[role=dialog][aria-label^="Pull request"]')?.innerText ?? "").includes("Merged by work-me"), { timeout: 4000 }).catch(() => null);
      const m = (await gcalls(page, "github_pull_merge"))[0] ?? {};
      ok("  confirmed: merged by squashing, with the reviewed commit and title, the branch deleted", m.method === "squash" && m.sha === "abc1234def5678" && m.title === "PR 1 (#1)" && m.deleteBranch === true, JSON.stringify(m));
      ok("  the pull request reads merged, and the list is read again", (await panelText(page)).includes("Merged by work-me") && (await gcalls(page, "github_pulls")).length > listBefore, `${(await gcalls(page, "github_pulls")).length} > ${listBefore}; ${(await panelText(page)).slice(0, 300)}`);
      ok("  a merged one offers no review or merge", (await inPanel(page, "Merge")) === "missing" && (await inPanel(page, "Comment")) === "missing");
      await page.evaluate(() => document.querySelector('button[aria-label="Close pull request"]')?.click());
      await sleep(200);
      ok("closing it goes back to the list, now without it open", !(await panelText(page)) && JSON.stringify(await pullRows(page)) === JSON.stringify(["acme/app#2"]), JSON.stringify(await pullRows(page)));
      await page.evaluate(() => document.querySelector('[data-pull-row="acme/app#2"]')?.click());
      await page.waitForFunction(() => (document.querySelector('[role=dialog][aria-label^="Pull request"]')?.innerText ?? "").includes("draft"), { timeout: 4000 }).catch(() => null);
      ok("a draft cannot be merged, and says why", (await inPanel(page, "Merge")) === "disabled" && (await panelText(page)).includes("A draft cannot be merged."));
      await page.close();

      const own = await open(SCENARIOS.clean, { gh: { ...GH, detail: { ...DETAIL, author: "work-me", mergeable: false, mergeable_state: "dirty" }, reviewRefuse: "x" } });
      await openTab(own);
      await own.evaluate(() => document.querySelector('[data-pull-row="acme/app#1"]')?.click());
      await own.waitForFunction(() => (document.querySelector('[role=dialog][aria-label^="Pull request"]')?.innerText ?? "").includes("conflicts"), { timeout: 4000 }).catch(() => null);
      ok("on your own pull request Approve and Request changes are not offered, and why", (await inPanel(own, "Approve")) === "missing" && (await inPanel(own, "Request changes")) === "missing" && (await panelText(own)).includes("only lets them comment"));
      ok("conflicts: said, and Merge waits", (await panelText(own)).includes("This branch has conflicts with main") && (await inPanel(own, "Merge")) === "disabled");
      await own.close();

      const refuse = await open(SCENARIOS.clean, { gh: { ...GH, detail: { ...DETAIL, author: "pal" }, reviewRefuse: "GitHub does not let @work-me approve their own pull request.", mergeRefuse: "New commits were pushed to this branch after you reviewed it, so nothing was merged. Refresh, look at them, and merge again." } });
      await openTab(refuse);
      await refuse.evaluate(() => document.querySelector('[data-pull-row="acme/app#1"]')?.click());
      await refuse.waitForFunction(() => (document.querySelector('[role=dialog][aria-label^="Pull request"]')?.innerText ?? "").includes("No conflicts"), { timeout: 4000 }).catch(() => null);
      await inPanel(refuse, "Approve");
      await sleep(250);
      ok("a refused review shows GitHub's reason in the panel", (await panelText(refuse)).includes("does not let @work-me approve"));
      await inPanel(refuse, "Merge");
      await sleep(150);
      await refuse.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Merge #1")?.click());
      await sleep(300);
      ok("a refused merge says why, and the pull request stays open", (await panelText(refuse)).includes("New commits were pushed to this branch after you reviewed it") && (await inPanel(refuse, "Merge")) === "clicked");
      await refuse.close();
    }

    section("Collaborators: who it is shared with, invite with a role, remove after asking, cancel an invitation; a non-admin sees why not");
    {
      const page = await open(SCENARIOS.clean, { gh: GH });
      await openTab(page);
      await pill(page, "Collaborators");
      await page.waitForFunction(() => document.querySelectorAll("[data-collaborator]").length > 0, { timeout: 4000 }).catch(() => null);
      const t = await text(page);
      ok("the collaborators with their roles, the owner marked, and the invitations waiting", t.includes("Collaborators · 2") && (await page.evaluate(() => document.querySelector('[data-collaborator="acme"]')?.innerText ?? "")).includes("owner") && (await page.evaluate(() => document.querySelector('[data-invitation="newbie"]')?.innerText ?? "")).includes("write"), t.slice(0, 800));
      ok("  the section picked is remembered", (await page.evaluate(() => localStorage.getItem("gitswitch:github.section"))) === '"people"');
      await page.type('input[aria-label="GitHub username to invite"]', "friend");
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Write")?.click());
      await sleep(100);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Maintain")?.click());
      await sleep(100);
      await (await button(page, "Invite"))?.click();
      await sleep(300);
      ok("Invite sends the username and the role picked, then shows the invitation", JSON.stringify((await gcalls(page, "github_collaborator_add"))[0]) === JSON.stringify({ account: "gh:work-me", owner: "acme", name: "app", username: "friend", permission: "maintain" }) && !!(await page.$('[data-invitation="friend"]')), JSON.stringify(await gcalls(page, "github_collaborator_add")));
      await page.evaluate(() => document.querySelector('button[aria-label="Remove pal"]')?.click());
      await sleep(150);
      ok("Remove asks first, and nothing is removed yet", (await text(page)).includes("pal loses access to acme/app") && (await gcalls(page, "github_collaborator_remove")).length === 0);
      await (await button(page, "Remove access"))?.click();
      await sleep(300);
      ok("  confirmed: removed", JSON.stringify((await gcalls(page, "github_collaborator_remove"))[0]) === JSON.stringify({ account: "gh:work-me", owner: "acme", name: "app", username: "pal" }) && !(await page.$('[data-collaborator="pal"]')));
      await page.evaluate(() => document.querySelector('button[aria-label="Cancel the invitation for newbie"]')?.click());
      await sleep(300);
      ok("cancelling an invitation takes it away", (await gcalls(page, "github_invitation_cancel"))[0]?.id === 77 && !(await page.$('[data-invitation="newbie"]')));
      await page.close();

      const reader = await open(SCENARIOS.clean, { gh: { ...GH, context: { ...GH.context, suggested: "gh:me-home", profile_login: "me-home" } } });
      await openTab(reader);
      await pill(reader, "Collaborators");
      await sleep(400);
      ok("an account that is not an admin: inviting and removing are greyed, and it says why", (await text(reader)).includes("Only an admin of this repository can change who has access") && (await reader.$eval('input[aria-label="GitHub username to invite"]', (i) => i.disabled)));
      await reader.close();
    }

    section("Pull requests page: the account's repositories with their counts, each repository's own pull requests — whose, state, Refresh");
    {
      const REPO = (repo, open, to_review, mine, extra = {}) => ({ repo, private: true, archived: false, fork: false, pushed_at: "2026-10-30T00:00:00Z", permission: "admin", open, to_review, mine, affiliated: true, ...extra });
      const PULL_REPOS = {
        login: "me-home",
        truncated: false,
        notes: ["Some organizations' repositories are hidden: they use single sign-on."],
        repos: [REPO("acme/app", 2, 1, 1), REPO("other/lib", null, 0, 1, { affiliated: false, private: false, permission: null }), REPO("quiet/repo", 0, 0, 0, { archived: true })],
      };
      const LIB_PULL = PR(7, "open", { repo: "other/lib", title: "Lib fix", author: "me-home" });
      const G = { ...GH, pullRepos: PULL_REPOS, pulls: [...GH.pulls, LIB_PULL], search: [...GH.search, { ...LIB_PULL, head_ref: null, base_ref: null }] };
      const repoRows = (page) => page.evaluate(() => [...document.querySelectorAll("[data-pull-repo]")].map((r) => r.dataset.pullRepo));
      const repoRow = (page, r) => page.evaluate((r) => document.querySelector(`[data-pull-repo="${r}"]`)?.innerText.replace(/\s+/g, " ").trim() ?? "", r);
      const pickRepo = (page, r) => page.evaluate((r) => document.querySelector(`[data-pull-repo="${r}"]`)?.click(), r);
      const groupPill = (page, group, label) => page.evaluate((group, label) => { const b = [...document.querySelectorAll(`[role=group][aria-label="${group}"] button`)].find((x) => x.innerText.trim().startsWith(label)); b?.click(); return !!b; }, group, label);
      const toPulls = async (page) => {
        await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim() === "Pull requests")?.click());
        await page.waitForFunction(() => document.querySelectorAll("[data-pull-repo]").length > 0, { timeout: 5000 }).catch(() => null);
        await sleep(300);
      };

      const page = await open(SCENARIOS.clean, { gh: G });
      await toPulls(page);
      ok("the sidebar has a Pull requests page that lists repositories", (await text(page)).includes("Your repositories and their pull requests"));
      ok("  the account's repositories are asked once, for the first account", JSON.stringify(await gcalls(page, "github_pull_repos")) === JSON.stringify([{ account: "gh:me-home" }]), JSON.stringify(await gcalls(page, "github_pull_repos")));
      ok("  the ones with open pull requests, busiest first; one without is left out until All", JSON.stringify(await repoRows(page)) === JSON.stringify(["acme/app", "other/lib"]), JSON.stringify(await repoRows(page)));
      const app = await repoRow(page, "acme/app");
      ok("  each says how many are open, asking you for a review, and yours", app.includes("2 open") && app.includes("1 to review") && app.includes("1 yours"), app);
      ok("  someone else's repository known from a pull request of yours shows only what is known", (await repoRow(page, "other/lib")) === "other/lib 1 yours", await repoRow(page, "other/lib"));
      ok("  what was withheld is said under the list", (await text(page)).includes("Some organizations' repositories are hidden"));
      ok("the first repository is picked, and only its pull requests are asked, as the account", JSON.stringify((await gcalls(page, "github_pulls")).at(-1)) === JSON.stringify({ account: "gh:me-home", owner: "acme", name: "app", state: "open", page: 1 }) && JSON.stringify(await pullRows(page)) === JSON.stringify(["acme/app#1", "acme/app#2"]), JSON.stringify(await gcalls(page, "github_pulls")));
      ok("  its header names it and what the account may do", (await page.evaluate(() => document.querySelector('[aria-label="Pull requests of the repository"] h2')?.innerText ?? "")) === "acme/app" && (await text(page)).includes("admin"));
      await pickRepo(page, "other/lib");
      await sleep(300);
      ok("another repository: its own pull requests, and the pick is remembered for this account", JSON.stringify((await gcalls(page, "github_pulls")).at(-1)) === JSON.stringify({ account: "gh:me-home", owner: "other", name: "lib", state: "open", page: 1 }) && JSON.stringify(await pullRows(page)) === JSON.stringify(["other/lib#7"]) && (await page.evaluate(() => localStorage.getItem("gitswitch:pulls.repoByAccount") ?? "")).includes('"gh:me-home":"other/lib"'), JSON.stringify(await pullRows(page)));
      await groupPill(page, "Whose pull requests", "Review requested");
      await sleep(300);
      ok("whose: a search in this repository only, and the rows need not repeat its name", JSON.stringify((await gcalls(page, "github_pulls_search")).at(-1)) === JSON.stringify({ account: "gh:me-home", scope: "review_requested", state: "open", repo: "other/lib", page: 1 }) && (await page.evaluate(() => document.querySelector('[data-pull-row="other/lib#7"]')?.innerText ?? "")).includes("#7 by me-home") && !(await page.evaluate(() => document.querySelector('[data-pull-row="other/lib#7"]')?.innerText ?? "")).includes("other/lib #7"), JSON.stringify((await gcalls(page, "github_pulls_search")).at(-1)));
      ok("  the pick is remembered", (await page.evaluate(() => localStorage.getItem("gitswitch:pulls.whose"))) === '"review_requested"');
      await groupPill(page, "Whose pull requests", "Everyone's");
      await groupPill(page, "Pull request state", "Merged");
      await sleep(300);
      ok("state: the repository's merged ones", (await gcalls(page, "github_pulls")).at(-1)?.state === "merged" && (await gcalls(page, "github_pulls")).at(-1)?.name === "lib");
      await groupPill(page, "Pull request state", "Open");
      await groupPill(page, "Which repositories", "To review");
      await sleep(200);
      ok("To review: only the repositories asking you for a review", JSON.stringify(await repoRows(page)) === JSON.stringify(["acme/app"]), JSON.stringify(await repoRows(page)));
      await groupPill(page, "Which repositories", "All");
      await sleep(200);
      ok("All: every repository, archived ones marked", JSON.stringify(await repoRows(page)) === JSON.stringify(["acme/app", "other/lib", "quiet/repo"]) && !!(await page.$('[data-pull-repo="quiet/repo"] [aria-label="archived"]')), JSON.stringify(await repoRows(page)));
      await page.type('input[aria-label="Filter repositories"]', "quiet");
      await sleep(150);
      ok("  the filter box narrows the repositories", JSON.stringify(await repoRows(page)) === JSON.stringify(["quiet/repo"]), JSON.stringify(await repoRows(page)));
      await pickRepo(page, "quiet/repo");
      await sleep(300);
      ok("  a repository without open pull requests says so", (await text(page)).includes("No open pull requests."));
      await page.click('input[aria-label="Filter repositories"]', { clickCount: 3 });
      await page.keyboard.press("Backspace");
      await pickRepo(page, "acme/app");
      await sleep(300);
      const marks = { repos: (await gcalls(page, "github_pull_repos")).length, accounts: (await gcalls(page, "repo_accounts")).length, pulls: (await gcalls(page, "github_pulls")).length };
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Refresh")?.click());
      await sleep(400);
      ok("one Refresh reads the accounts, the repositories and the list again", (await gcalls(page, "github_pull_repos")).length === marks.repos + 1 && (await gcalls(page, "repo_accounts")).length === marks.accounts + 1 && (await gcalls(page, "github_pulls")).length === marks.pulls + 1, JSON.stringify(marks));
      ok("  and the list has no Refresh of its own here", (await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Refresh").length)) === 1);
      await page.evaluate(() => document.querySelector('[data-pull-row="acme/app#1"]')?.click());
      await sleep(400);
      ok("a pull request opens to review and merge, as the account picked", JSON.stringify((await gcalls(page, "github_pull")).at(-1)) === JSON.stringify({ account: "gh:me-home", owner: "acme", name: "app", number: 1 }) && (await panelText(page)).includes("me-home wants to merge"));
      await page.close();

      const gone = await open(SCENARIOS.clean, { gh: G, storage: { "pulls.repoByAccount": { "gh:me-home": "gone/repo" }, "pulls.whose": "nonsense", "pulls.repoFilter": "open" } });
      await toPulls(gone);
      ok("a remembered repository that is gone: the first one is shown, and the gone one is never asked for", JSON.stringify((await gcalls(gone, "github_pulls")).map((c) => `${c.owner}/${c.name}`)) === JSON.stringify(["acme/app"]), JSON.stringify(await gcalls(gone, "github_pulls")));
      ok("  an unknown remembered 'whose' falls back to everyone's", (await gcalls(gone, "github_pulls_search")).length === 0);
      await gone.close();

      const none = await open(SCENARIOS.clean, { gh: { ...G, pullRepos: { ...PULL_REPOS, notes: [], repos: [REPO("quiet/repo", 0, 0, 0)] } } });
      await none.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.trim() === "Pull requests")?.click());
      await none.waitForFunction(() => document.body.innerText.includes("has an open pull request"), { timeout: 5000 }).catch(() => null);
      ok("no repository with open pull requests: said, nothing asked, and All is offered", (await text(none)).includes("None of @me-home's 1 repositories has an open pull request.") && (await gcalls(none, "github_pulls")).length === 0 && !!(await button(none, "Show all repositories")));
      await (await button(none, "Show all repositories"))?.click();
      await sleep(300);
      ok("  Show all lists it and shows its pull requests", JSON.stringify(await repoRows(none)) === JSON.stringify(["quiet/repo"]) && (await gcalls(none, "github_pulls")).at(-1)?.name === "repo");
      await none.close();
    }

    section("GitHub tab › Settings: who can see it (a Private / Public badge), making it public or private, deleting it on GitHub — the name typed, an approval asked for once, never a delete by itself");
    {
      const FACTS = {
        id: 4242, owner: "acme", name: "app", full_name: "acme/app", owner_kind: "org", private: true, visibility: "private", fork: false, parent: null, archived: false,
        admins: ["gh:work-me"], stars: 3, watchers: 2, forks: 0, has_pages: false, html_url: "https://github.com/acme/app", can_delete: false, missing_here: ["feat/x", "main"],
      };
      const dialog = (page, which) => page.evaluate((which) => document.querySelector(`[data-${which}-dialog]`)?.parentElement?.innerText ?? "", which);
      const dialogState = (page, which) => page.evaluate((which) => document.querySelector(`[data-${which}-dialog]`)?.getAttribute(`data-${which}-dialog`) ?? null, which);
      const inDialog = (page, which, label) =>
        page.evaluate(
          (which, label) => {
            const d = document.querySelector(`[data-${which}-dialog]`)?.parentElement;
            const b = d && [...d.querySelectorAll("button")].find((x) => x.innerText.trim() === label);
            if (b && !b.disabled) b.click();
            return b ? (b.disabled ? "disabled" : "clicked") : "missing";
          },
          which,
          label
        );
      const badge = (page) => page.evaluate(() => document.querySelector("[data-visibility-badge]")?.getAttribute("data-visibility-badge") ?? null);
      const card = (page, which) => page.evaluate((which) => document.querySelector(`[data-settings-card="${which}"]`)?.innerText ?? "", which);
      const cardButton = (page, which, label) =>
        page.evaluate(
          (which, label) => {
            const b = [...(document.querySelector(`[data-settings-card="${which}"]`)?.querySelectorAll("button") ?? [])].find((x) => x.innerText.trim() === label);
            return b ? { disabled: b.disabled, title: b.title } : null;
          },
          which,
          label
        );
      const clickCard = (page, which, label) =>
        page.evaluate(
          (which, label) => {
            const b = [...(document.querySelector(`[data-settings-card="${which}"]`)?.querySelectorAll("button") ?? [])].find((x) => x.innerText.trim() === label);
            b?.click();
            return !!b;
          },
          which,
          label
        );
      const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.innerText?.trim() || "");
      const stateIs = (page, which, want) => page.waitForFunction((which, want) => document.querySelector(`[data-${which}-dialog]`)?.getAttribute(`data-${which}-dialog`) === want, { timeout: 4000 }, which, want).catch(() => null);
      const closed = (page, which) => page.waitForFunction((which) => !document.querySelector(`[data-${which}-dialog]`), { timeout: 4000 }, which).catch(() => null);
      /** What the make-again dialog says of the one deleted: its sentence, and its restore button's label (null: none). */
      const againNew = (page) =>
        page.evaluate(() => {
          const el = document.querySelector("[data-again-new]");
          const p = el && (el.tagName === "P" ? el : el.querySelector("p"));
          return { text: p?.innerText.trim() ?? null, restore: el?.querySelector("[data-again-restore]")?.innerText.trim() ?? null };
        });
      /** Where the focus is: the Repository page's selected tab, by its address — else what has it. */
      const focusedTab = (page) =>
        page.evaluate(() => {
          const a = document.activeElement;
          return a?.matches('[role="tablist"][aria-label="Repository tabs"] [role="tab"][aria-selected="true"]') ? a.getAttribute("href") : (a?.outerHTML.slice(0, 120) ?? null);
        });
      const toTabs = (page) => page.waitForFunction(() => !!document.activeElement?.closest?.('[role="tablist"][aria-label="Repository tabs"]'), { timeout: 2000 }).catch(() => null);

      {
        // A code and an address of GitHub's own, not the defaults: what the dialog shows and opens is what GitHub gave.
        const PROMPT = { user_code: "ABCD-EFGH", verification_uri: "https://github.com/login/device?t=1", expires_in: 899 };
        // Both approval waits are held: each answer is given by the check itself, when it has looked (no race with a timer).
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": FACTS }, needsPermission: true, grantPrompt: PROMPT, grantWaits: ["hold", "hold"] } });
        await openTab(page);
        ok("the repository's name carries a Private badge, from the account's own access check (nothing more asked)", (await badge(page)) === "private" && (await gcalls(page, "github_repo_facts")).length === 0, String(await badge(page)));
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="visibility"]', { timeout: 4000 }).catch(() => null);
        ok("a third section, Settings, reads the repository as the account acting", JSON.stringify((await gcalls(page, "github_repo_facts"))[0]) === JSON.stringify({ account: "gh:work-me", owner: "acme", name: "app", repoPath: null }), JSON.stringify(await gcalls(page, "github_repo_facts")));
        let c = await card(page, "visibility");
        ok("  Who can see it: private now, and Make public… offered to an admin", c.includes("Who can see it") && c.includes("acme/app is private now: only the people acme gives access to can see it.") && (await cardButton(page, "visibility", "Make public…"))?.disabled === false, c);
        c = await card(page, "danger");
        ok("  a red-bordered Danger zone with Delete on GitHub…, the folder untouched", c.includes("Danger zone") && c.includes("The folder on this computer is not touched.") && (await cardButton(page, "danger", "Delete on GitHub…"))?.disabled === false && (await page.$eval('[data-settings-card="danger"]', (e) => e.className.includes("border-red"))), c);
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-settings.png` });

        // Make public: what changes, then the name typed.
        await clickCard(page, "visibility", "Make public…");
        await stateIs(page, "visibility", "public");
        let d = await dialog(page, "visibility");
        ok(
          "Make public… reads GitHub again and says what changes, with its real numbers",
          d.includes("Make this repository public?") &&
            d.includes("Anyone on the internet will be able to see its code and its whole history, and copy it.") &&
            d.includes("Make sure no commit holds passwords, keys or private files — even ones deleted later stay in the history.") &&
            d.includes("Its 3 stars and 2 watchers are removed for good.") &&
            d.includes("Its Actions logs become visible to everyone.") &&
            !d.includes("split off") &&
            (await gcalls(page, "github_repo_facts")).length === 2,
          d
        );
        ok("  the focus starts in the name box, never on the button", (await focused(page)) === "Type acme/app to confirm", await focused(page));
        ok("  Make public is red, and waits for the name", (await inDialog(page, "visibility", "Make public")) === "disabled" && (await page.$eval('[data-confirm="make-public"]', (b) => b.className.includes("bg-red"))));
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/ap");
        ok("  a name not quite typed is not enough", (await inDialog(page, "visibility", "Make public")) === "disabled");
        // GitHub is not asked to check the name when making it public: the dialog is the only guard.
        await page.keyboard.press("Enter");
        await sleep(200);
        ok("  nor is Enter in the name box with it: nothing is sent", (await gcalls(page, "github_set_visibility")).length === 0 && (await dialogState(page, "visibility")) === "public", JSON.stringify(await gcalls(page, "github_set_visibility")));
        await page.mouse.click(8, 8);
        await sleep(150);
        ok("  with a name typed, a click on the dimmed area around the dialog doesn't close it", (await dialogState(page, "visibility")) === "public");
        await page.click('input[aria-label="Type acme/app to confirm"]', { clickCount: 3 });
        await page.keyboard.type(" ACME/App ");
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-make-public.png` });
        ok("  the name in another letter case, with spaces around it, is", (await inDialog(page, "visibility", "Make public")) === "clicked");
        await closed(page, "visibility");
        ok("  it sends the repository's id as the dialog read it, and only what was asked", JSON.stringify(await gcalls(page, "github_set_visibility")) === JSON.stringify([{ account: "gh:work-me", owner: "acme", name: "app", private: false, expectId: 4242 }]), JSON.stringify(await gcalls(page, "github_set_visibility")));
        ok("  then says so; the badge and the card follow without a reload", (await text(page)).includes("acme/app is now public") && (await badge(page)) === "public" && (await card(page, "visibility")).includes("acme/app is public now") && !!(await cardButton(page, "visibility", "Make private…")), await card(page, "visibility"));
        ok("  and the accounts were not read again for it", (await gcalls(page, "github_repo_context")).length === 1);
        await page.waitForFunction(() => document.activeElement?.innerText?.trim() === "Make private…", { timeout: 2000 }).catch(() => null);
        ok("  the dialog closed, the focus is back on the card's button that opened it", (await focused(page)) === "Make private…", await focused(page));

        // Make private: losing stars and watchers needs a tick.
        await clickCard(page, "visibility", "Make private…");
        await stateIs(page, "visibility", "private");
        d = await dialog(page, "visibility");
        ok("Make private… says who will see it, and what it costs", d.includes("Make this repository private?") && d.includes("Only the people acme gives access to will be able to see it.") && d.includes("I understand its 3 stars and 2 watchers are removed for good") && !d.includes("GitHub Pages") && !d.includes("split off"), d);
        await page.waitForFunction(() => document.activeElement?.type === "checkbox", { timeout: 2000 }).catch(() => null);
        ok(
          "  the focus starts on the tick it waits for (above Cancel, which would leave it behind), and Make private waits for it",
          (await focused(page)) === "I understand its 3 stars and 2 watchers are removed for good" && (await inDialog(page, "visibility", "Make private")) === "disabled",
          await focused(page)
        );
        ok("  stars and watchers lost for good: Make private is red", (await page.$eval('[data-confirm="make-private"]', (b) => b.className.includes("bg-red")).catch(() => false)) === true);
        ok("  a dialog named by its title, its ✕ is Close dialog, the page behind hidden from screen readers", modalOk(await modalA11y(page), "Make this repository private?"), JSON.stringify(await modalA11y(page)));
        // Ticked from the keyboard, where the focus is.
        await page.keyboard.press("Space");
        await sleep(100);
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-make-private.png` });
        ok("  ticked: Make private is ready", (await inDialog(page, "visibility", "Make private")) === "clicked");
        await closed(page, "visibility");
        const back = (await gcalls(page, "github_set_visibility")).at(-1) ?? {};
        ok("  private again, sent with the same id; the badge says so", back.private === true && back.expectId === 4242 && (await badge(page)) === "private" && (await text(page)).includes("acme/app is now private"), JSON.stringify(back));
        await page.waitForFunction(() => document.activeElement?.innerText?.trim() === "Make public…", { timeout: 2000 }).catch(() => null);
        ok("  the focus is back on the card's button", (await focused(page)) === "Make public…", await focused(page));

        // Delete: the name typed, GitHub's approval asked for once, Delete pressed again.
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        d = await dialog(page, "delete");
        ok("Delete on GitHub… compares the open folder with GitHub", (await gcalls(page, "github_repo_facts")).at(-1)?.repoPath === "/repos/gitswitch", JSON.stringify((await gcalls(page, "github_repo_facts")).at(-1)));
        ok("  it says what goes with it and that the folder stays; it has no forks, so nothing is said of forks", d.includes("This deletes acme/app on GitHub: its code, issues, pull requests, wiki, releases and settings. The folder on this computer is not touched.") && !d.includes("fork") && !(await page.$("[data-forks-line]")), d);
        ok("  the branches whose commits this folder lacks are named, prominently", d.includes("GitHub has commits on feat/x and main that this folder doesn't have. Fetch them first, or they are lost.") && !!(await page.$('[data-missing-here="feat/x,main"]')), d);
        ok("  how long GitHub keeps it, and who can restore an organization's repository: an owner of the organization", d.includes("GitSwitch can't undo this. GitHub keeps it for 90 days: an owner of acme can restore it from acme's settings.") && !d.includes("your GitHub settings"), d);
        ok("  the focus starts in the name box; Delete waits for the name; github.com is offered instead", (await focused(page)) === "Type acme/app to confirm" && (await inDialog(page, "delete", "Delete this repository")) === "disabled" && d.includes("Delete it on github.com instead"), await focused(page));
        ok("  an account whose sign-in can't delete yet is told it will approve once", d.includes("GitHub asks you to approve deleting once, as @work-me"), d);
        ok("  this folder was compared in full (fewer than 1,000 branches): no word of a limit", !(await page.$("[data-branches-capped]")) && !d.includes("1,000"), d);
        ok("  a dialog named by its title", modalOk(await modalA11y(page), "Delete this repository on GitHub?"), JSON.stringify(await modalA11y(page)));
        const opened = (await gcalls(page, "plugin:opener|open_url")).length;
        ok("  Delete it on github.com instead opens exactly the repository's settings there", (await inDialog(page, "delete", "Delete it on github.com instead")) === "clicked");
        await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "plugin:opener|open_url").length > n, { timeout: 2000 }, opened).catch(() => null);
        ok("    https://github.com/acme/app/settings, and nothing else", JSON.stringify((await gcalls(page, "plugin:opener|open_url")).slice(opened).map((a) => a.url)) === JSON.stringify(["https://github.com/acme/app/settings"]) && (await dialogState(page, "delete")) === "confirm", JSON.stringify(await gcalls(page, "plugin:opener|open_url")));
        await page.mouse.click(8, 8);
        await closed(page, "delete");
        ok("  with nothing typed yet, a click on the dimmed area closes it, as any dialog", !(await page.$("[data-delete-dialog]")) && (await gcalls(page, "github_delete_repo")).length === 0);
        await page.waitForFunction(() => document.activeElement?.innerText?.trim() === "Delete on GitHub…", { timeout: 2000 }).catch(() => null);
        ok("  the focus goes back to Delete on GitHub…, the button that opened it", (await focused(page)) === "Delete on GitHub…", await focused(page));
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/ap");
        ok("  a name not quite typed is not enough to delete it", (await inDialog(page, "delete", "Delete this repository")) === "disabled");
        await page.keyboard.press("Enter");
        await sleep(200);
        ok("  nor is Enter in the name box with it: nothing is sent", (await gcalls(page, "github_delete_repo")).length === 0 && (await dialogState(page, "delete")) === "confirm");
        await page.mouse.click(8, 8);
        await sleep(150);
        ok("  with a name typed, a click on the dimmed area doesn't close it", (await dialogState(page, "delete")) === "confirm");
        await page.click('input[aria-label="Type acme/app to confirm"]', { clickCount: 3 });
        await page.keyboard.type(" ACME/App ");
        ok("  the name in another letter case, with spaces around it, is", (await page.$eval('[data-confirm="delete"]', (b) => !b.disabled).catch(() => false)) === true);
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-delete-confirm.png` });
        await inDialog(page, "delete", "Delete this repository");
        await stateIs(page, "delete", "approve-explain");
        d = await dialog(page, "delete");
        ok(
          "Delete sends exactly what was typed (GitHub's side checks it) and the id read; GitHub wants an approval first: the same dialog asks for it, nothing deleted",
          JSON.stringify(await gcalls(page, "github_delete_repo")) === JSON.stringify([{ account: "gh:work-me", owner: "acme", name: "app", confirm: " ACME/App ", expectId: 4242 }]) &&
            d.includes("Allow deleting as @work-me?") &&
            d.includes("GitHub asks you to approve this once. GitSwitch keeps the permission in memory for 10 minutes and never saves it. Nothing is deleted yet.") &&
            !(await page.$("[data-deleted-on-github]")),
          d
        );
        ok("  the dialog's title says so, Approve deleting on GitHub", modalOk(await modalA11y(page), "Approve deleting on GitHub"), JSON.stringify(await modalA11y(page)));
        await page.waitForFunction(() => document.activeElement?.innerText?.trim() === "Get a code", { timeout: 2000 }).catch(() => null);
        const onStep = await focused(page);
        await page.keyboard.down("Shift");
        await page.keyboard.press("Tab");
        await page.keyboard.up("Shift");
        const oneTab = await focused(page);
        await page.keyboard.press("Tab");
        ok("  the focus is on Get a code, the step's own button; Cancel is one Tab away", onStep === "Get a code" && oneTab === "Cancel" && (await focused(page)) === "Get a code", JSON.stringify({ onStep, oneTab }));
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-delete-approve.png` });
        await inDialog(page, "delete", "Get a code");
        await page.waitForSelector('[data-device-code="ABCD-EFGH"]', { timeout: 4000 }).catch(() => null);
        d = await dialog(page, "delete");
        ok("  Get a code: GitHub's code, large, with Copy and Open GitHub, and a line saying it waits", JSON.stringify(await gcalls(page, "github_delete_grant_start")) === JSON.stringify([{ account: "gh:work-me" }]) && d.includes("ABCD-EFGH") && !d.includes("WDJB-MJHT") && d.includes("https://github.com/login/device?t=1") && d.includes("Waiting for you to approve it on GitHub") && !!(await page.$('button[aria-label="Copy the code"]')) && d.includes("Open GitHub"), d);
        ok(
          "  under it: come back and press Delete once more, and how long the code works (899 s: 15 minutes)",
          (await page.evaluate(() => document.querySelector("[data-code-expiry]")?.innerText.trim() ?? "")) === "When you have approved it, come back here and press Delete once more. The code works for 15 minutes.",
          await page.evaluate(() => document.querySelector("[data-code-expiry]")?.innerText ?? "")
        );
        await page.waitForFunction(() => document.activeElement?.innerText?.trim() === "Open GitHub", { timeout: 2000 }).catch(() => null);
        ok("  as the code appears, the focus is on Open GitHub, the next step", (await focused(page)) === "Open GitHub", await focused(page));
        ok("  Open GitHub opens exactly the address GitHub gave", (await inDialog(page, "delete", "Open GitHub")) === "clicked" && (await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url" && c.args?.url === "https://github.com/login/device?t=1"), { timeout: 2000 }).then(() => true, () => false)), JSON.stringify(await gcalls(page, "plugin:opener|open_url")));
        // Back from the browser: the click that brings the window to the front lands on the dimmed area.
        await page.mouse.click(8, 8);
        await sleep(200);
        ok("  while GitHub waits for the approval, a click on the dimmed area neither closes the dialog nor stops the wait", (await dialogState(page, "delete")) === "approve-code" && (await gcalls(page, "github_delete_grant_cancel")).length === 0);
        // A clipboard that keeps what it is given: Copy must give it the code, exactly.
        await page.evaluate(() => {
          window.__COPIED__ = null;
          Object.defineProperty(navigator, "clipboard", { value: { writeText: (s) => ((window.__COPIED__ = s), Promise.resolve()) }, configurable: true });
        });
        await page.evaluate(() => document.querySelector('button[aria-label="Copy the code"]')?.click());
        const copiedSaid = await page.waitForFunction(() => (document.querySelector("[data-delete-dialog]")?.parentElement?.innerText ?? "").includes("Copied."), { timeout: 2000 }).then(() => true, () => false);
        ok("  Copy puts exactly the code on the clipboard, and says Copied.", copiedSaid && (await page.evaluate(() => window.__COPIED__)) === "ABCD-EFGH", String(await page.evaluate(() => window.__COPIED__)));
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-delete-code.png` });
        // GitHub answers the held wait: declined.
        await page.evaluate(() => window.__GRANT__.decline("The approval was declined on GitHub. Nothing was deleted."));
        await stateIs(page, "delete", "approve-failed");
        d = await dialog(page, "delete");
        await page.waitForFunction(() => document.activeElement?.innerText?.trim() === "Try again", { timeout: 2000 }).catch(() => null);
        ok("  an approval GitHub didn't give: the reason, and Try again, with the focus on it", d.includes("The approval was declined on GitHub. Nothing was deleted.") && (await focused(page)) === "Try again", `${await focused(page)} | ${d}`);
        ok("  Try again can be pressed", (await inDialog(page, "delete", "Try again")) === "clicked");
        await page.waitForSelector('[data-device-code="ABCD-EFGH"]', { timeout: 4000 }).catch(() => null);
        ok("  Try again asks GitHub for a new code and waits again", (await gcalls(page, "github_delete_grant_start")).length === 2 && (await gcalls(page, "github_delete_grant_wait")).length === 2);
        await page.evaluate(() => window.__GRANT__.approve());
        await page.waitForSelector("[data-approved]", { timeout: 4000 }).catch(() => null);
        // Long enough for a delete that started by itself, a moment after the approval, to have been sent.
        await sleep(1500);
        d = await dialog(page, "delete");
        ok(
          "approved: back on the confirm step, the name still typed as it was — and nothing deleted by itself",
          d.includes("Approved. Press Delete to delete acme/app.") && (await page.$eval('input[aria-label="Type acme/app to confirm"]', (i) => i.value).catch(() => "")) === " ACME/App " && (await gcalls(page, "github_delete_repo")).length === 1 && (await dialogState(page, "delete")) === "confirm",
          d
        );
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-delete-approved.png` });
        ok("  Delete is the person's to press: it is there and pressed", (await gcalls(page, "github_delete_repo")).length === 1 && (await inDialog(page, "delete", "Delete this repository")) === "clicked");
        await closed(page, "delete");
        const sent = await gcalls(page, "github_delete_repo");
        ok("  pressed again, it deletes it with the same name typed and the same id", sent.length === 2 && JSON.stringify(sent[1]) === JSON.stringify({ account: "gh:work-me", owner: "acme", name: "app", confirm: " ACME/App ", expectId: 4242 }), JSON.stringify(sent));
        const said = await text(page);
        ok(
          "  the message is GitHub's answer as the backend words it, for an organization: an owner of acme restores it from acme's settings",
          said.includes("Deleted acme/app on GitHub. Changed your mind? GitHub keeps it for 90 days: an owner of acme can restore it from acme's settings › Deleted repositories (it can take up to an hour to show there).") && !said.includes("your GitHub settings")
        );
        let gone = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        ok(
          "  the tab says calmly that it was deleted on GitHub, that the folder stays, and that Push and Fetch fail until a repository is there again",
          gone.includes("acme/app was deleted on GitHub.") &&
            gone.includes("This folder and its commits are still here. Its address still points to acme/app, so Push and Fetch fail until a repository exists there again.") &&
            !gone.includes("Publish") &&
            !(await page.$("[data-settings-card]")) &&
            !(await page.$("[data-visibility-badge]")),
          gone
        );
        ok(
          "  how to undo it, kept on screen: GitHub's own answer word for word — an owner of acme restores it from acme's settings — and that restoring brings back its issues and pull requests",
          gone.includes(
            "Changed your mind? GitHub keeps it for 90 days: an owner of acme can restore it from acme's settings › Deleted repositories (it can take up to an hour to show there). Restoring it brings back its issues and pull requests too."
          ) &&
            !gone.includes("Deleted acme/app on GitHub.") &&
            (await page.$eval("[data-deleted-on-github] [data-restore-link]", (b) => b.innerText.trim()).catch(() => null)) === "Restore it on github.com",
          gone
        );
        ok(
          "  and offers to make it again here, under the same name — said to be a new, empty repository, no undo: a button (not the green one), not a link to github.com",
          gone.includes(
            "Or create it again under the same name: a new, empty repository that this folder publishes to as before. Its old issues and pull requests don't come back, and GitHub can't restore the old one while this one has its name."
          ) &&
            !!(await page.$('[data-deleted-on-github] button[data-create-again="acme/app"]')) &&
            gone.includes("Create it again on GitHub…") &&
            (await page.$eval('[data-create-again="acme/app"]', (b) => !b.className.includes("bg-emerald")).catch(() => false)),
          gone
        );
        ok(
          "  the dialog and the button that opened it went with the Settings section: the focus is on the note",
          await page.evaluate(() => !!document.activeElement?.hasAttribute("data-deleted-on-github")),
          await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120) ?? "")
        );
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-deleted.png` });
        const openedBefore = (await gcalls(page, "plugin:opener|open_url")).length;
        await page.evaluate(() => document.querySelector("[data-deleted-on-github] [data-restore-link]")?.click());
        await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "plugin:opener|open_url").length > n, { timeout: 2000 }, openedBefore).catch(() => null);
        ok(
          "  Restore it on github.com opens exactly acme's Deleted repositories page",
          JSON.stringify((await gcalls(page, "plugin:opener|open_url")).slice(openedBefore).map((a) => a.url)) === JSON.stringify(["https://github.com/organizations/acme/settings/deleted_repositories"]),
          JSON.stringify(await gcalls(page, "plugin:opener|open_url"))
        );
        // The page's Refresh: GitHub shows acme/app to no account now.
        await page.evaluate(() => document.querySelector('button[title="Re-read this repository"]')?.click());
        await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "github_repo_context").length >= 2, { timeout: 4000 }).catch(() => null);
        await sleep(300);
        gone = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        ok("  Refresh keeps saying it was deleted, not “pick an account that can see it”", (await gcalls(page, "github_repo_context")).length === 2 && gone.includes("acme/app was deleted on GitHub.") && !(await text(page)).includes("pick an account that can see it"), gone || (await text(page)).slice(0, 800));
        // Away to another page and back: the tab is drawn anew, and still says so, from what was done in this session.
        const navTo = (name) => page.evaluate((n) => [...document.querySelectorAll("nav a")].find((a) => a.textContent.trim() === n)?.click(), name);
        await navTo("Pull requests");
        await sleep(300);
        await navTo("Repository");
        await page.waitForFunction(() => location.pathname.startsWith("/repo/"), { timeout: 4000 }).catch(() => null);
        await page.evaluate(() => [...document.querySelectorAll("[role=tab]")].find((t) => t.innerText.trim() === "GitHub")?.click());
        await page.waitForSelector("[data-deleted-on-github]", { timeout: 4000 }).catch(() => null);
        gone = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        ok(
          "  away to another page and back: the tab still says it was deleted, with the way to restore it and Create it again on GitHub…",
          gone.includes("acme/app was deleted on GitHub.") && gone.includes("Changed your mind?") && !!(await page.$('[data-deleted-on-github] button[data-create-again="acme/app"]')) && !(await text(page)).includes("pick an account that can see it"),
          gone || (await text(page)).slice(0, 800)
        );
        await page.close();
      }
      {
        // An account that isn't an admin: greyed, with the reasons. Then a fork, acting as its admin.
        const FORK = {
          id: 77, owner: "acme", name: "app", full_name: "acme/app", owner_kind: "org", private: true, visibility: "private", fork: true, parent: "upstream/app", archived: false,
          admins: ["gh:work-me"], stars: 0, watchers: 0, forks: 0, has_pages: false, html_url: "https://github.com/acme/app", can_delete: false, missing_here: [],
        };
        const page = await open(SCENARIOS.clean, { gh: { ...GH, context: { ...GH.context, suggested: "gh:me-home", profile_login: "me-home" } }, admin: { facts: { "acme/app": FORK }, needsPermission: true } });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="visibility"]', { timeout: 4000 }).catch(() => null);
        const vis = await cardButton(page, "visibility", "Make public…");
        const del = await cardButton(page, "danger", "Delete on GitHub…");
        ok(
          "an account that isn't an admin: Make public… and Delete on GitHub… are greyed, and the reasons are said",
          vis?.disabled === true && del?.disabled === true && (await card(page, "visibility")).includes("Only an admin can change who can see it, and @me-home isn't one.") && (await card(page, "danger")).includes("Only an admin can delete it, and @me-home isn't one."),
          JSON.stringify({ vis, del })
        );
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-settings-not-admin.png` });
        await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("me-home · can read"))?.click());
        await sleep(100);
        await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("work-me · admin"))?.click());
        await page.waitForFunction(() => document.querySelector('[data-settings-card="danger"] button')?.disabled === false, { timeout: 4000 }).catch(() => null);
        const forkVis = await cardButton(page, "visibility", "Make public…");
        ok(
          "  acting as the admin it is read again; a fork still can't be made public: it is a fork of upstream/app, and GitHub doesn't let a fork's visibility change",
          forkVis?.disabled === true && (await card(page, "visibility")).includes("It is a fork of upstream/app, and GitHub doesn't let a fork's visibility change.") && !(await card(page, "visibility")).includes("follows") && (await gcalls(page, "github_repo_facts")).at(-1)?.account === "gh:work-me",
          JSON.stringify(forkVis)
        );
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        const d = await dialog(page, "delete");
        ok("  deleting a fork: it can't be restored afterwards; no branch is missing here, so no warning", d.includes("You won't be able to restore it yourself afterwards.") && !d.includes("90 days") && !(await page.$("[data-missing-here]")), d);
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "delete", "Delete this repository");
        await stateIs(page, "delete", "approve-explain");
        await inDialog(page, "delete", "Get a code");
        await page.waitForSelector("[data-device-code]", { timeout: 4000 }).catch(() => null);
        await inDialog(page, "delete", "Cancel");
        await closed(page, "delete");
        await sleep(200);
        ok(
          "Cancel while GitHub waits for the approval stops the wait, closes the dialog, and deletes nothing",
          (await gcalls(page, "github_delete_grant_cancel")).length >= 1 && (await gcalls(page, "github_delete_repo")).length === 1 && !(await page.$("[data-delete-dialog]")) && !(await page.$("[data-deleted-on-github]")) && !!(await page.$('[data-settings-card="danger"]'))
        );
        // The parent made public, the fork with it: Make private… is greyed the same way, read again with the card's Refresh.
        await page.evaluate(() => Object.assign(window.__ADMIN__.facts["acme/app"], { private: false, visibility: "public" }));
        await page.evaluate(() => document.querySelector('button[title="Read the repository\'s settings again"]')?.click());
        await page.waitForFunction(() => [...(document.querySelector('[data-settings-card="visibility"]')?.querySelectorAll("button") ?? [])].some((b) => b.innerText.trim() === "Make private…"), { timeout: 4000 }).catch(() => null);
        const pubFork = await cardButton(page, "visibility", "Make private…");
        ok(
          "a public fork: Make private… is greyed with the same reason — GitHub doesn't let a fork change either way",
          pubFork?.disabled === true && pubFork.title === "It is a fork of upstream/app, and GitHub doesn't let a fork's visibility change." && (await card(page, "visibility")).includes("It is a fork of upstream/app, and GitHub doesn't let a fork's visibility change."),
          JSON.stringify(pubFork)
        );
        await page.close();
      }
      {
        // While GitHub is asked, the dialog stays: Escape, its ✕ and the dimmed area do nothing, Cancel is greyed. A double click sends once.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } }, setDelay: 900, deleteDelay: 900 } });
        const tryToClose = async (which) => {
          await page.keyboard.press("Escape");
          await page.mouse.click(8, 8);
          // The dialog's ✕, beside its title.
          await page.evaluate((which) => document.querySelector(`[data-${which}-dialog]`)?.parentElement?.querySelector(":scope > div:first-child > button")?.click(), which);
          await sleep(150);
        };
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="visibility"]', { timeout: 4000 }).catch(() => null);
        await clickCard(page, "visibility", "Make public…");
        await stateIs(page, "visibility", "public");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await page.click('[data-confirm="make-public"]', { count: 2 });
        await page.waitForFunction(() => (document.querySelector('[data-confirm="make-public"]')?.innerText ?? "").includes("Making it public…"), { timeout: 2000 }).catch(() => null);
        await tryToClose("visibility");
        ok(
          "while GitHub makes it public, the dialog can't be closed: Escape, its ✕ and the dimmed area do nothing, and Cancel is greyed",
          (await dialogState(page, "visibility")) === "public" &&
            (await inDialog(page, "visibility", "Cancel")) === "disabled" &&
            (await page.$eval('[data-confirm="make-public"]', (b) => b.disabled && b.innerText.includes("Making it public…")).catch(() => false)) === true
        );
        await closed(page, "visibility");
        ok("  a double click on Make public sent it once; then the badge says public", (await gcalls(page, "github_set_visibility")).length === 1 && (await badge(page)) === "public", JSON.stringify(await gcalls(page, "github_set_visibility")));

        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await page.click('[data-confirm="delete"]', { count: 2 });
        await page.waitForFunction(() => (document.querySelector('[data-confirm="delete"]')?.innerText ?? "").includes("Deleting…"), { timeout: 2000 }).catch(() => null);
        await tryToClose("delete");
        ok(
          "while GitHub deletes it, the dialog can't be closed either",
          (await dialogState(page, "delete")) === "confirm" &&
            (await inDialog(page, "delete", "Cancel")) === "disabled" &&
            (await page.$eval('[data-confirm="delete"]', (b) => b.disabled && b.innerText.includes("Deleting…")).catch(() => false)) === true
        );
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-deleting.png` });
        await closed(page, "delete");
        ok("  a double click on Delete sent it once; then the tab says it was deleted", (await gcalls(page, "github_delete_repo")).length === 1 && !!(await page.$("[data-deleted-on-github]")), JSON.stringify(await gcalls(page, "github_delete_repo")));
        await page.close();
      }
      {
        // GitHub has moved on since the card read it; a repository made again under the same name; GitHub's refusals, in words.
        const page = await open(SCENARIOS.clean, {
          gh: GH,
          admin: {
            facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } },
            setRefuse: "GitHub would not make acme/app private.",
            deleteRefuse: "acme lets only its owners delete its repositories, so acme/app was not deleted. Ask an owner of acme.",
          },
        });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="visibility"]', { timeout: 4000 }).catch(() => null);
        // Made public on github.com after the card read it.
        await page.evaluate(() => Object.assign(window.__ADMIN__.facts["acme/app"], { private: false, visibility: "public" }));
        ok("a card read before a change on github.com still offers Make public…", !!(await cardButton(page, "visibility", "Make public…")) && (await badge(page)) === "private");
        await clickCard(page, "visibility", "Make public…");
        await stateIs(page, "visibility", "already");
        let d = await dialog(page, "visibility");
        ok(
          "  the dialog reads GitHub, finds it public already and says so: no Make private in its place, nothing to type, only Close",
          d.includes("acme/app is public now: anyone on the internet can see it.") &&
            d.includes("It is already public on GitHub, so there is nothing to change.") &&
            (await inDialog(page, "visibility", "Make private")) === "missing" &&
            (await inDialog(page, "visibility", "Make public")) === "missing" &&
            !(await page.$("[data-visibility-dialog] input")) &&
            (await focused(page)) === "Close",
          d
        );
        ok("  the card and the badge correct themselves from what GitHub said", (await badge(page)) === "public" && (await card(page, "visibility")).includes("acme/app is public now") && !!(await cardButton(page, "visibility", "Make private…")), await card(page, "visibility"));
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-visibility-already.png` });
        await inDialog(page, "visibility", "Close");
        await closed(page, "visibility");
        ok("  nothing was sent", (await gcalls(page, "github_set_visibility")).length === 0);

        // Deleted and made again on GitHub while the dialog is open: another id.
        await clickCard(page, "visibility", "Make private…");
        await stateIs(page, "visibility", "private");
        await page.evaluate(() => {
          window.__ADMIN__.facts["acme/app"].id = 9;
        });
        await page.evaluate(() => document.querySelector('[data-visibility-dialog] input[type="checkbox"]')?.click());
        await sleep(100);
        await inDialog(page, "visibility", "Make private");
        await page.waitForFunction(() => !!document.querySelector("[data-visibility-dialog] [role=alert]"), { timeout: 3000 }).catch(() => null);
        d = await dialog(page, "visibility");
        ok(
          "a repository made again under the same name since the dialog read it: the backend's sentence, the dialog stays open, nothing changes here",
          d.includes("acme/app on GitHub is no longer the repository this page showed (it was deleted and made again). Nothing was changed. Refresh and try again.") &&
            !d.includes("Command execution error") &&
            JSON.stringify((await gcalls(page, "github_set_visibility")).map((a) => a.expectId)) === "[4242]" &&
            (await badge(page)) === "public" &&
            !(await text(page)).includes("acme/app is now private"),
          d
        );
        await inDialog(page, "visibility", "Cancel");
        await closed(page, "visibility");

        // GitHub refuses the change: its reason, and nothing changed.
        await clickCard(page, "visibility", "Make private…");
        await stateIs(page, "visibility", "private");
        await page.evaluate(() => document.querySelector('[data-visibility-dialog] input[type="checkbox"]')?.click());
        await sleep(100);
        await inDialog(page, "visibility", "Make private");
        await page.waitForFunction(() => !!document.querySelector("[data-visibility-dialog] [role=alert]"), { timeout: 3000 }).catch(() => null);
        d = await dialog(page, "visibility");
        ok(
          "GitHub refuses the change: its reason in words, the dialog stays open with Make private to try again, the badge and card unchanged, no success message",
          d.includes("GitHub would not make acme/app private.") &&
            !d.includes("Command execution error") &&
            (await gcalls(page, "github_set_visibility")).at(-1)?.expectId === 9 &&
            (await inDialog(page, "visibility", "Make private")) !== "missing" &&
            (await badge(page)) === "public" &&
            (await card(page, "visibility")).includes("acme/app is public now") &&
            !(await text(page)).includes("acme/app is now private"),
          d
        );
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-visibility-refused.png` });
        await inDialog(page, "visibility", "Cancel");
        await closed(page, "visibility");

        // GitHub refuses the delete.
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "delete", "Delete this repository");
        await page.waitForFunction(() => !!document.querySelector("[data-delete-dialog] [role=alert]"), { timeout: 3000 }).catch(() => null);
        d = await dialog(page, "delete");
        ok(
          "GitHub refuses the delete: its reason in words, the dialog stays open, and the tab doesn't say it was deleted",
          d.includes("acme lets only its owners delete its repositories, so acme/app was not deleted. Ask an owner of acme.") &&
            !d.includes("Command execution error") &&
            (await dialogState(page, "delete")) === "confirm" &&
            (await gcalls(page, "github_delete_repo")).at(-1)?.expectId === 9 &&
            !(await page.$("[data-deleted-on-github]")) &&
            !(await text(page)).includes("Deleted acme/app on GitHub"),
          d
        );
        await inDialog(page, "delete", "Cancel");
        await closed(page, "delete");
        ok("  closed: the Settings cards are still there", !!(await page.$('[data-settings-card="danger"]')) && !!(await page.$('[data-settings-card="visibility"]')));
        await page.close();
      }
      {
        // GitHub gives no code: the reason, Try again; Back keeps the name typed; nothing deleted.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, missing_here: [] } }, needsPermission: true, grantStartRefuse: "Couldn't reach GitHub to get a code. Check the connection and try again." } });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="danger"]', { timeout: 4000 }).catch(() => null);
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "delete", "Delete this repository");
        await stateIs(page, "delete", "approve-explain");
        await inDialog(page, "delete", "Get a code");
        await stateIs(page, "delete", "approve-failed");
        const d = await dialog(page, "delete");
        ok(
          "GitHub gives no code: the reason in words, and Try again; nothing waited for, nothing deleted",
          d.includes("Couldn't reach GitHub to get a code. Check the connection and try again.") && !d.includes("Command execution error") && (await gcalls(page, "github_delete_grant_wait")).length === 0 && (await gcalls(page, "github_delete_repo")).length === 1,
          d
        );
        ok("  Try again asks GitHub for a code again", (await inDialog(page, "delete", "Try again")) === "clicked" && (await page.waitForFunction(() => window.__CALLS__.filter((c) => c.cmd === "github_delete_grant_start").length === 2, { timeout: 2000 }).then(() => true, () => false)));
        await stateIs(page, "delete", "approve-failed");
        await inDialog(page, "delete", "Back");
        await stateIs(page, "delete", "confirm");
        ok(
          "  Back: the confirm step again, the name still typed, nothing deleted",
          (await page.$eval('input[aria-label="Type acme/app to confirm"]', (i) => i.value).catch(() => "")) === "acme/app" && (await gcalls(page, "github_delete_repo")).length === 1 && !(await page.$("[data-deleted-on-github]"))
        );
        await page.close();
      }
      {
        // Back while GitHub waits: the wait is stopped, and it ends LATE — the backend sees the stop at its next look,
        // seconds later. Here each late end is held and released by the check itself, so neither case depends on
        // how fast the steps run: (a) it ends while the person is still on the confirm step, the usual case; (b) it
        // ends after a new wait has begun, which it must leave alone.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, missing_here: [] } }, needsPermission: true, cancelEnds: "hold" } });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="danger"]', { timeout: 4000 }).catch(() => null);
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        const toCode = async () => {
          await inDialog(page, "delete", "Delete this repository");
          await stateIs(page, "delete", "approve-explain");
          await inDialog(page, "delete", "Get a code");
          await stateIs(page, "delete", "approve-code");
        };
        const typedNow = () => page.$eval('input[aria-label="Type acme/app to confirm"]', (i) => i.value).catch(() => "");
        const held = () => page.evaluate(() => (window.__STOPPED__ ?? []).length);
        await toCode();
        await inDialog(page, "delete", "Back");
        await stateIs(page, "delete", "confirm");
        ok(
          "Back while GitHub waits for the approval stops the wait: the confirm step again, the name still typed",
          (await gcalls(page, "github_delete_grant_cancel")).length === 1 && (await typedNow()) === "acme/app" && (await gcalls(page, "github_delete_repo")).length === 1,
          JSON.stringify(await gcalls(page, "github_delete_grant_cancel"))
        );
        // (a) Still on the confirm step when the stopped wait ends.
        const heldA = await held();
        await page.evaluate(() => window.__STOPPED__?.shift()?.());
        await sleep(250);
        let d = await dialog(page, "delete");
        ok(
          "  its late end, while the confirm step is still shown, changes nothing: no approval step, nothing said of stopping, the name still typed",
          heldA === 1 && (await dialogState(page, "delete")) === "confirm" && !d.includes("Stopped waiting") && !(await page.$("[data-device-code]")) && (await typedNow()) === "acme/app",
          d
        );
        // (b) To the code again, Back, and to the code once more: only then does the stopped wait end.
        await toCode();
        await inDialog(page, "delete", "Back");
        await stateIs(page, "delete", "confirm");
        await toCode();
        const heldB = await held();
        await page.evaluate(() => window.__STOPPED__?.shift()?.());
        await sleep(250);
        d = await dialog(page, "delete");
        ok(
          "  Delete, then Get a code again: the stopped wait's late end leaves the new one alone — still on the code, nothing said of stopping",
          heldB === 1 &&
            (await dialogState(page, "delete")) === "approve-code" &&
            !d.includes("Stopped waiting") &&
            (await gcalls(page, "github_delete_grant_wait")).length === 3 &&
            (await gcalls(page, "github_delete_grant_cancel")).length === 2,
          d
        );
        await page.evaluate(() => window.__GRANT__?.decline("The approval was declined on GitHub. Nothing was deleted."));
        await stateIs(page, "delete", "approve-failed");
        ok("  and it is the new wait that GitHub's answer ends", (await dialog(page, "delete")).includes("The approval was declined on GitHub. Nothing was deleted."));
        await page.close();
      }
      {
        // Another account picked while GitHub waits for the approval: the dialog was for the account before, so it
        // closes, the wait is stopped once, and its late end changes nothing.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, missing_here: [] } }, needsPermission: true, cancelEnds: "hold" } });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="danger"]', { timeout: 4000 }).catch(() => null);
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "delete", "Delete this repository");
        await stateIs(page, "delete", "approve-explain");
        await inDialog(page, "delete", "Get a code");
        await stateIs(page, "delete", "approve-code");
        // Acting as me-home, picked in the tab's Select behind the dialog.
        await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("work-me · admin"))?.click());
        await sleep(100);
        await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("me-home · can read"))?.click());
        await closed(page, "delete");
        await page.waitForFunction(() => (document.querySelector('[data-settings-card="danger"]')?.innerText ?? "").includes("@me-home"), { timeout: 4000 }).catch(() => null);
        const cancels = (await gcalls(page, "github_delete_grant_cancel")).length;
        const heldEnds = await page.evaluate(() => (window.__STOPPED__ ?? []).length);
        await page.evaluate(() => (window.__STOPPED__ ?? []).splice(0).forEach((end) => end()));
        await sleep(400);
        ok(
          "another account picked while GitHub waits for the approval: that dialog closes and the wait is stopped once; its late end changes nothing, nothing is deleted",
          cancels === 1 && heldEnds === 1 && !(await page.$("[data-delete-dialog]")) && !(await text(page)).includes("Stopped waiting") && (await gcalls(page, "github_delete_repo")).length === 1,
          JSON.stringify({ cancels, heldEnds })
        );
        ok(
          "  the cards are @me-home's now, greyed with the reasons",
          (await card(page, "danger")).includes("Only an admin can delete it, and @me-home isn't one.") && (await cardButton(page, "danger", "Delete on GitHub…"))?.disabled === true,
          await card(page, "danger")
        );
        await page.close();
      }
      {
        // GitHub answers a change only after another account was picked: said (it happened on GitHub), but that
        // answer is not painted over the cards of the account now acting.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } }, setDelay: 1200 } });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="visibility"]', { timeout: 4000 }).catch(() => null);
        await clickCard(page, "visibility", "Make public…");
        await stateIs(page, "visibility", "public");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "visibility", "Make public");
        await page.waitForFunction(() => (document.querySelector('[data-confirm="make-public"]')?.innerText ?? "").includes("Making it public…"), { timeout: 2000 }).catch(() => null);
        await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim().startsWith("work-me · admin"))?.click());
        await sleep(100);
        await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.includes("me-home · can read"))?.click());
        await closed(page, "visibility");
        await page.waitForFunction(() => document.body.innerText.includes("acme/app is now public"), { timeout: 4000 }).catch(() => null);
        await sleep(300);
        const vis = await cardButton(page, "visibility", "Make private…");
        ok(
          "a change GitHub answers after another account was picked: said, but the cards stay @me-home's — greyed with its reason, not painted with the admin's answer — and no dialog opens or closes by it",
          (await text(page)).includes("acme/app is now public") &&
            vis?.disabled === true &&
            (await card(page, "visibility")).includes("Only an admin can change who can see it, and @me-home isn't one.") &&
            !(await page.$("[data-visibility-dialog]")) &&
            !(await page.$("[data-delete-dialog]")),
          `${JSON.stringify(vis)} | ${await card(page, "visibility")}`
        );
        await page.close();
      }
      {
        // What goes with it, by its forks, in numbers; an internal repository's forks split off; a capped comparison said.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [], stars: 0, watchers: 0 } } } });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="danger"]', { timeout: 4000 }).catch(() => null);
        const set = (over) => page.evaluate((over) => Object.assign(window.__ADMIN__.facts["acme/app"], over), over);
        const forksLine = async () => {
          await clickCard(page, "danger", "Delete on GitHub…");
          await stateIs(page, "delete", "confirm");
          const line = await page.evaluate(() => document.querySelector("[data-forks-line]")?.innerText.trim() ?? null);
          await inDialog(page, "delete", "Cancel");
          await closed(page, "delete");
          return line;
        };
        await set({ private: true, visibility: "private", forks: 2 });
        const p2 = await forksLine();
        await set({ forks: 1 });
        const p1 = await forksLine();
        await set({ private: false, visibility: "public", forks: 2 });
        const u2 = await forksLine();
        await set({ forks: 1 });
        const u1 = await forksLine();
        await set({ forks: 0 });
        const none = await forksLine();
        ok(
          "Delete says what becomes of its forks, with their number: a private one's are deleted too, a public one's stay on GitHub; with none, nothing is said",
          p2 === "Its 2 forks are deleted too." && p1 === "Its 1 fork is deleted too." && u2 === "Its 2 forks stay on GitHub." && u1 === "Its 1 fork stays on GitHub." && none === null,
          JSON.stringify({ p2, p1, u2, u1, none })
        );
        // GitHub has more than 1,000 branches: only the first 1,000 were compared with the folder.
        await set({ branches_capped: true, missing_here: ["main"] });
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        let d = await dialog(page, "delete");
        ok(
          "more than 1,000 branches on GitHub: said under the folder comparison, that only the first 1,000 were compared",
          d.includes("GitHub has more than 1,000 branches: only the first 1,000 were compared with this folder.") &&
            (await page.evaluate(() => {
              const m = document.querySelector("[data-missing-here]");
              const c = document.querySelector("[data-branches-capped]");
              return !!m && !!c && !!(m.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
            })),
          d
        );
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-delete-capped.png` });
        await inDialog(page, "delete", "Cancel");
        await closed(page, "delete");
        // Internal, made private: GitHub detaches its current forks ("Setting repository visibility"): split off, as a
        // public one's are, who can see them unsaid. No stars or watchers are lost, so Make private is the usual green.
        await set({ branches_capped: false, missing_here: [], private: true, visibility: "internal", forks: 2 });
        await page.evaluate(() => document.querySelector('button[title="Read the repository\'s settings again"]')?.click());
        await page.waitForFunction(() => (document.querySelector('[data-settings-card="visibility"]')?.innerText ?? "").includes("is internal now"), { timeout: 4000 }).catch(() => null);
        const makePrivateRed = () => page.$eval('[data-confirm="make-private"]', (b) => b.className.includes("bg-red")).catch(() => null);
        await clickCard(page, "visibility", "Make private…");
        await stateIs(page, "visibility", "private");
        d = await dialog(page, "visibility");
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-make-private-internal.png` });
        ok(
          "an internal repository made private: its 2 forks are split off from it, who can see them unsaid, nothing said deleted — and with no stars or watchers lost, Make private is the usual green",
          d.includes("Its 2 forks are split off from it.") &&
            !d.includes("become private") &&
            !d.includes("stay public") &&
            !d.includes("are deleted") &&
            (await makePrivateRed()) === false,
          d
        );
        await inDialog(page, "visibility", "Cancel");
        await closed(page, "visibility");
        await set({ forks: 1 });
        await clickCard(page, "visibility", "Make private…");
        await stateIs(page, "visibility", "private");
        d = await dialog(page, "visibility");
        ok("  one fork: Its 1 fork is split off from it", d.includes("Its 1 fork is split off from it.") && !d.includes("deleted") && (await makePrivateRed()) === false, d);
        await inDialog(page, "visibility", "Cancel");
        await closed(page, "visibility");
        await set({ forks: 0 });
        await clickCard(page, "visibility", "Make private…");
        await stateIs(page, "visibility", "private");
        d = await dialog(page, "visibility");
        ok("  no forks, no stars or watchers: nothing of forks said, and Make private is the usual green", !d.includes("fork") && (await makePrivateRed()) === false, d);
        await inDialog(page, "visibility", "Cancel");
        await closed(page, "visibility");
        await page.close();
      }
      {
        // Deleted here, then made again from the tab's note: the Publish dialog over the GitHub tab, the same
        // name, the address kept, no browser; the note goes once GitHub has it again.
        const ctx = { accounts: [{ account: "gh:work-me", login: "work-me", source: "GitHub CLI" }], suggested: "gh:work-me", push_login: "work-me", target: { kind: "none", remote: "origin", url: "git@github.com:acme/app.git", repo: "acme/app" }, default_name: "gitswitch", branch: "main", blocked: null };
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } } }, publishContext: ctx });
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="danger"]', { timeout: 4000 }).catch(() => null);
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "delete", "Delete this repository");
        await page.waitForSelector("[data-deleted-on-github]", { timeout: 4000 }).catch(() => null);
        await page.evaluate(() => document.querySelector("[data-deleted-on-github] button[data-create-again]")?.click());
        await page.waitForSelector('[data-again-repo="acme/app"]', { timeout: 4000 }).catch(() => null);
        await createReady(page, 4000);
        const shown = await page.evaluate(() => {
          const r = document.querySelector('[data-again-repo="acme/app"]');
          return r && r.getClientRects().length > 0 && document.querySelector("[data-deleted-on-github]") ? location.pathname : null;
        });
        const d = await page.evaluate(() => document.querySelector("[data-create-mode]")?.closest("[role=dialog]")?.innerText ?? "");
        ok(
          "Create it again on GitHub… opens the Publish dialog right over the GitHub tab: acme/app fixed, the address kept, no tabs, no name to type",
          shown === "/repo/github" &&
            modalOk(await modalA11y(page), "Create it again on GitHub") &&
            !(await page.$('[role="tablist"][aria-label="Where to publish"]')) &&
            !(await page.$('input[aria-label="Repository name"]')) &&
            d.includes("Creates acme/app on GitHub again as a private repository, then publishes main to it. This folder's address stays as it is."),
          `${shown} | ${d}`
        );
        const again = await againNew(page);
        ok(
          "  deleted here, and GitHub's answer says it can be restored: the dialog says to restore it instead (kept 90 days, its issues and pull requests come back), with Restore it on github.com",
          again.text === "It is a new, empty repository: only this folder's commits go to it. Deleted by mistake? Restore it instead (GitHub keeps it for 90 days): that brings back its issues and pull requests too." &&
            again.restore === "Restore it on github.com",
          JSON.stringify(again)
        );
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-from-github-tab.png` });
        await (await button(page, "Create and publish")).click();
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
        const c = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_github_repo")?.args ?? {});
        ok(
          "  Create makes acme/app again as @work-me, at the address origin has",
          JSON.stringify(c.target) === JSON.stringify({ kind: "again", remote: "origin", from: "git@github.com:acme/app.git" }) && c.owner === "acme" && c.name === "app" && c.account === "gh:work-me" && c.private === true,
          JSON.stringify(c)
        );
        await page.waitForFunction(() => !document.querySelector("[data-deleted-on-github]"), { timeout: 4000 }).catch(() => null);
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_push"), { timeout: 4000 }).catch(() => null);
        ok(
          "  then the note is gone, the tab reads GitHub again, and the folder publishes as before",
          !(await page.$("[data-deleted-on-github]")) &&
            (await gcalls(page, "github_repo_context")).length >= 2 &&
            (await gcalls(page, "changes_push")).at(-1)?.setUpstream === true &&
            (await text(page)).includes("Created acme/app again on GitHub (private)."),
          JSON.stringify(await gcalls(page, "changes_push"))
        );
        ok("  the browser was never opened", (await gcalls(page, "plugin:opener|open_url")).length === 0, JSON.stringify(await gcalls(page, "plugin:opener|open_url")));
        await toTabs(page);
        const tabFocused = await focusedTab(page);
        ok("  the note went, and with it what opened the dialog: the focus is on the GitHub tab, the Repository page's tab the person is on", tabFocused === "/repo/github", String(tabFocused));
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-done-github-tab.png` });
        await page.close();
      }
      // Making a deleted repository again from the tab, in the cases around the usual one.
      const againCtx = { accounts: [{ account: "gh:work-me", login: "work-me", source: "GitHub CLI" }], suggested: "gh:work-me", push_login: "work-me", target: { kind: "none", remote: "origin", url: "git@github.com:acme/app.git", repo: "acme/app" }, default_name: "gitswitch", branch: "main", blocked: null };
      /**
       * Delete acme/app from the tab's Settings, until the tab's note shows. `beforeDelete` runs once the dialog has read
       * it, before Delete is pressed (GitHub changing it meanwhile, say).
       */
      const deleteHere = async (page, beforeDelete = null) => {
        await openTab(page);
        await pill(page, "Settings");
        await page.waitForSelector('[data-settings-card="danger"]', { timeout: 4000 }).catch(() => null);
        await clickCard(page, "danger", "Delete on GitHub…");
        await stateIs(page, "delete", "confirm");
        if (beforeDelete) await beforeDelete();
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "delete", "Delete this repository");
        await page.waitForSelector("[data-deleted-on-github]", { timeout: 4000 }).catch(() => null);
      };
      /** Press the note's Create it again on GitHub…, until the dialog shows `ready`. */
      const againFromNote = async (page, ready = "[data-again-repo]") => {
        await page.evaluate(() => document.querySelector("[data-deleted-on-github] button[data-create-again]")?.click());
        await page.waitForSelector(ready, { timeout: 4000 }).catch(() => null);
        await createReady(page, 4000);
      };
      /** Delete acme/app from the tab's Settings, then press the note's Create it again on GitHub…, until the dialog shows `ready`. */
      const deleteThenAgain = async (page, ready = "[data-again-repo]") => {
        await deleteHere(page);
        await againFromNote(page, ready);
      };
      /** The headlines of the Changes tab's red result cards. */
      const redCards = (page) => page.evaluate(() => [...document.querySelectorAll('[role="tabpanel"][aria-label="Changes"] p.text-red-100')].map((p) => p.innerText.trim()));
      const RESTORE_INSTEAD = "It is a new, empty repository: only this folder's commits go to it. Deleted by mistake? Restore it instead (GitHub keeps it for 90 days): that brings back its issues and pull requests too.";
      const FORK_NETWORK = "It is a new, empty repository: only this folder's commits go to it. The one deleted can't be restored from settings: it was part of a fork network.";
      const createdWith = async (page) => {
        await (await button(page, "Create and publish"))?.click();
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
        return (await gcalls(page, "changes_create_github_repo"))[0] ?? {};
      };
      {
        // Made again, but git can't reach it yet: the reason must show where the person is — over the GitHub tab, the
        // Changes tab hidden — and nothing is pushed.
        const problem = "acme/app was created on GitHub, but git can't reach it yet: the SSH key id_work isn't allowed to push to it. Then push again.";
        const page = await open(SCENARIOS.clean, {
          gh: GH,
          admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } } },
          publishContext: againCtx,
          createResult: { saved: "kept", full_name: "acme/app", html_url: "https://github.com/acme/app", private: true, renamed: false, remote: "origin", url: "git@github.com:acme/app.git", problem },
        });
        await deleteThenAgain(page);
        await createdWith(page);
        await page.waitForFunction((p) => [...document.querySelectorAll('[data-toast="error"]')].some((t) => t.innerText.includes(p)), { timeout: 4000 }, problem).catch(() => null);
        await sleep(300);
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-problem-github-tab.png` });
        const shown = await page.evaluate((p) => [...document.querySelectorAll('[data-toast="error"]')].some((t) => t.innerText.includes(p) && t.getClientRects().length > 0), problem);
        ok(
          "made again from the tab, but git can't reach it yet: the reason (it says it was created) shows right over the GitHub tab — not only on the hidden Changes tab — and nothing is pushed",
          shown && (await page.evaluate(() => location.pathname)) === "/repo/github" && (await gcalls(page, "changes_push")).length === 0 && !(await text(page)).includes("Created acme/app again on GitHub"),
          JSON.stringify(await gcalls(page, "changes_push"))
        );
        await page.waitForFunction(() => !document.querySelector("[data-deleted-on-github]"), { timeout: 4000 }).catch(() => null);
        await toTabs(page);
        const tabFocused = await focusedTab(page);
        ok(
          "  GitHub has it now, so the note goes, and what opened the dialog with it: the focus is on the GitHub tab, the Repository page's tab the person is on",
          !(await page.$("[data-deleted-on-github]")) && tabFocused === "/repo/github",
          String(tabFocused)
        );
        // The Changes tab: the reason stays there, as a card a status read leaves as it is.
        await page.evaluate(() => [...document.querySelectorAll('[role="tablist"][aria-label="Repository tabs"] [role="tab"]')].find((t) => t.innerText.trim().startsWith("Changes"))?.click());
        await page.waitForFunction(() => location.pathname === "/repo/changes", { timeout: 4000 }).catch(() => null);
        const onTab = await redCards(page);
        const reads = (await gcalls(page, "changes_repo_status")).length;
        await page.evaluate(() => document.querySelector('button[title="Re-read this repository"]')?.click());
        await page.waitForFunction((n) => window.__CALLS__.filter((c) => c.cmd === "changes_repo_status").length > n, { timeout: 4000 }, reads).catch(() => null);
        await sleep(300);
        const afterRead = await redCards(page);
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-problem-changes-tab.png` });
        ok(
          "  on the Changes tab the reason is a red card, and Refresh (a status read) leaves it there; still nothing pushed",
          JSON.stringify(onTab) === JSON.stringify([problem]) && (await gcalls(page, "changes_repo_status")).length > reads && JSON.stringify(afterRead) === JSON.stringify([problem]) && (await gcalls(page, "changes_push")).length === 0,
          JSON.stringify({ onTab, afterRead })
        );
        await page.close();
      }
      {
        // Deleted here, a personal repository GitHub's answer says it can restore: the make-again dialog says to restore it
        // instead, and its Restore it on github.com opens exactly the address GitHub's answer gave. Cancel puts the focus
        // back on the note's Create it again on GitHub…, which opened it and is still there.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, owner_kind: "user", can_delete: true, missing_here: [] } } }, publishContext: againCtx });
        await deleteHere(page);
        const note = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        // A click as a person's: the button takes the focus, so it is what the dialog gives it back to.
        await page.click("[data-deleted-on-github] button[data-create-again]").catch(() => null);
        await page.waitForSelector("[data-again-repo]", { timeout: 4000 }).catch(() => null);
        await createReady(page, 4000);
        const again = await againNew(page);
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-restorable.png` });
        ok(
          "deleted here, a personal repository GitHub can restore: the note has Restore it on github.com, and the make-again dialog says to restore it instead, with Restore it on github.com",
          note.includes("restore it from @acme's settings on GitHub › Repositories › Deleted repositories") &&
            !!(await page.$("[data-deleted-on-github] [data-restore-link]")) &&
            again.text === RESTORE_INSTEAD &&
            again.restore === "Restore it on github.com",
          JSON.stringify({ again, note })
        );
        await page.evaluate(() => document.querySelector("[data-again-restore]")?.click());
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url"), { timeout: 2000 }).catch(() => null);
        ok(
          "  its Restore it on github.com opens exactly @acme's Deleted repositories page (GitHub's answer's address); the dialog stays, nothing created",
          JSON.stringify((await gcalls(page, "plugin:opener|open_url")).map((a) => a.url)) === JSON.stringify(["https://github.com/settings/deleted_repositories"]) &&
            !!(await page.$("[data-create-mode]")) &&
            (await gcalls(page, "changes_create_github_repo")).length === 0,
          JSON.stringify(await gcalls(page, "plugin:opener|open_url"))
        );
        await page.evaluate(() => document.querySelector("[data-create-cancel]")?.click());
        await page.waitForFunction(() => !document.querySelector("[data-create-mode]"), { timeout: 4000 }).catch(() => null);
        await page.waitForFunction(() => !!document.activeElement?.hasAttribute?.("data-create-again"), { timeout: 2000 }).catch(() => null);
        ok(
          "  Cancel: nothing created, the note still there, the focus back on its Create it again on GitHub…, the button that opened the dialog",
          !(await page.$("[data-create-mode]")) &&
            !!(await page.$("[data-deleted-on-github]")) &&
            (await page.evaluate(() => document.activeElement?.getAttribute("data-create-again") ?? null)) === "acme/app" &&
            (await gcalls(page, "changes_create_github_repo")).length === 0,
          await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120) ?? "")
        );
        await page.close();
      }
      {
        // Deleted here, part of a fork network: GitHub can't restore it from settings. The note says so in GitHub's words,
        // with no restore link, and doesn't suggest GitHub could restore the old one otherwise; the dialog says the same.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, forks: 2, can_delete: true, missing_here: [] } } }, publishContext: againCtx });
        await deleteHere(page);
        const note = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/github-deleted-fork-network.png` });
        ok(
          "deleted here, part of a fork network: the note says it can't be restored from settings, no restore link — and making it again isn't said to keep GitHub from restoring the old one",
          note.includes("It can't be restored from settings (it was part of a fork network): only GitHub Support can bring it back, on paid plans.") &&
            !note.includes("Restoring it brings back") &&
            !(await page.$("[data-deleted-on-github] [data-restore-link]")) &&
            note.includes("Or create it again under the same name: a new, empty repository that this folder publishes to as before. Its old issues and pull requests don't come back.") &&
            !note.includes("can't restore the old one"),
          note
        );
        await againFromNote(page);
        const again = await againNew(page);
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-fork-network.png` });
        ok(
          "  the make-again dialog says the one deleted can't be restored from settings (a fork network): no “restore it instead”, no restore link",
          again.text === FORK_NETWORK && again.restore === null,
          JSON.stringify(again)
        );
        await page.close();
      }
      {
        // Forked by someone between the delete dialog's read (no forks) and Delete: GitHub's answer, read at delete time,
        // is a fork network's. What the tab and the make-again dialog say of restoring it follows that answer, never the
        // facts the dialog read when it opened.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, forks: 0, can_delete: true, missing_here: [] } } }, publishContext: againCtx });
        let read = "";
        await deleteHere(page, async () => {
          read = await dialog(page, "delete");
          await page.evaluate(() => Object.assign(window.__ADMIN__.facts["acme/app"], { forks: 1 }));
        });
        const note = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        ok(
          "forked between the delete dialog's read (no forks: “GitHub keeps it for 90 days”) and Delete: the note follows GitHub's answer — a fork network's: no restore link, no “can't restore the old one”",
          read.includes("GitHub keeps it for 90 days: an owner of acme can restore it from acme's settings.") &&
            note.includes("It can't be restored from settings (it was part of a fork network)") &&
            !note.includes("Restoring it brings back") &&
            !(await page.$("[data-deleted-on-github] [data-restore-link]")) &&
            !note.includes("can't restore the old one"),
          JSON.stringify({ read, note })
        );
        await againFromNote(page);
        const again = await againNew(page);
        ok("  and the make-again dialog says the one deleted can't be restored from settings, with no restore link", again.text === FORK_NETWORK && again.restore === null, JSON.stringify(again));
        await page.close();
      }
      {
        // The other way: a fork network when the delete dialog read it (one fork), the fork gone by Delete: GitHub's answer
        // says it can be restored, and both the note and the make-again dialog offer exactly acme's Deleted repositories.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, forks: 1, can_delete: true, missing_here: [] } } }, publishContext: againCtx });
        let read = "";
        await deleteHere(page, async () => {
          read = await dialog(page, "delete");
          await page.evaluate(() => Object.assign(window.__ADMIN__.facts["acme/app"], { forks: 0 }));
        });
        const note = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        ok(
          "a fork network when the delete dialog read it (“You won't be able to restore it yourself”), its fork gone by Delete: the note follows GitHub's answer — restorable, with the restore link and “can't restore the old one”",
          read.includes("You won't be able to restore it yourself afterwards.") &&
            note.includes("Changed your mind? GitHub keeps it for 90 days: an owner of acme can restore it from acme's settings") &&
            note.includes("Restoring it brings back its issues and pull requests too.") &&
            !!(await page.$("[data-deleted-on-github] [data-restore-link]")) &&
            note.includes("and GitHub can't restore the old one while this one has its name."),
          JSON.stringify({ read, note })
        );
        await againFromNote(page);
        const again = await againNew(page);
        await page.evaluate(() => document.querySelector("[data-again-restore]")?.click());
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:opener|open_url"), { timeout: 2000 }).catch(() => null);
        const urls = (await gcalls(page, "plugin:opener|open_url")).map((a) => a.url);
        ok(
          "  and the make-again dialog says to restore it instead; its Restore it on github.com opens exactly acme's Deleted repositories page",
          again.text === RESTORE_INSTEAD && again.restore === "Restore it on github.com" && JSON.stringify(urls) === JSON.stringify(["https://github.com/organizations/acme/settings/deleted_repositories"]),
          JSON.stringify({ again, urls })
        );
        await page.close();
      }
      {
        // Deleted from the Repositories page's row menu, then this folder's GitHub tab: the tab didn't see the delete,
        // the session did — it says so the same calm way, with the way back and Create it again on GitHub….
        const ROW = (full) => ({ full_name: full, owner: full.split("/")[0], name: full.split("/")[1], owner_is_org: true, description: null, private: true, archived: false, fork: false, default_branch: "main", clone_url: `git@github.com:${full}.git`, pushed_at: "2026-11-01T00:00:00Z", permission: "admin", local_path: null, suggested_profile_id: null });
        const page = await open(SCENARIOS.clean, {
          gh: GH,
          admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } } },
          remoteRepos: [ROW("acme/app")],
          storage: { "repos.account": "gh:work-me" },
          find: { profiles: [] },
        });
        const navTo = (name) => page.evaluate((n) => [...document.querySelectorAll("nav a")].find((a) => a.textContent.trim() === n)?.click(), name);
        await navTo("Repositories");
        await page.waitForSelector('[data-repo-row="acme/app"]', { timeout: 5000 }).catch(() => null);
        await page.evaluate(() => document.querySelector('button[aria-label="More actions for acme/app"]')?.click());
        await page.waitForSelector('[role="menu"] [data-repo-action="delete"]', { timeout: 3000 }).catch(() => null);
        await page.evaluate(() => document.querySelector('[role="menu"] [data-repo-action="delete"]')?.click());
        await stateIs(page, "delete", "confirm");
        await page.type('input[aria-label="Type acme/app to confirm"]', "acme/app");
        await inDialog(page, "delete", "Delete this repository");
        await page.waitForFunction(() => !document.querySelector('[data-repo-row="acme/app"]'), { timeout: 4000 }).catch(() => null);
        const fromRow = (await gcalls(page, "github_delete_repo")).length === 1 && !(await page.$('[data-repo-row="acme/app"]'));
        await navTo("Repository");
        await page.waitForFunction(() => location.pathname.startsWith("/repo/"), { timeout: 4000 }).catch(() => null);
        await page.evaluate(() => [...document.querySelectorAll("[role=tab]")].find((t) => t.innerText.trim() === "GitHub")?.click());
        await page.waitForSelector("[data-deleted-on-github]", { timeout: 4000 }).catch(() => null);
        const gone = await page.evaluate(() => document.querySelector("[data-deleted-on-github]")?.innerText ?? "");
        ok(
          "deleted from the Repositories page, then the folder's GitHub tab: said the same calm way, with the way to restore it and Create it again on GitHub…",
          fromRow &&
            gone.includes("acme/app was deleted on GitHub.") &&
            gone.includes("an owner of acme can restore it from acme's settings") &&
            !!(await page.$('[data-deleted-on-github] button[data-create-again="acme/app"]')) &&
            !(await text(page)).includes("pick an account that can see it"),
          gone || (await text(page)).slice(0, 600)
        );
        ok("  and the focus was left where it was: nothing was deleted from this tab", await page.evaluate(() => !document.activeElement?.hasAttribute("data-deleted-on-github")));
        await page.close();
      }
      {
        // Made again from the tab, but the folder turns out never to have reached its remote ("change"): the usual
        // dialog, filled in with acme/app — with its tabs. A name taken there offers "Publish to it", as GitHub's words
        // say, and "Use an address" corrects that remote's address: a change, never a remote added.
        const taken = 'There\'s already a repository acme/app on GitHub. Pick another name, or publish to that one with "Use an address" (only if it\'s empty).';
        const page = await open(SCENARIOS.clean, {
          gh: GH,
          admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } } },
          publishContext: { ...againCtx, target: { kind: "change", remote: "origin", url: "git@github.com:acme/app.git", repo: null } },
          createError: taken,
        });
        await deleteThenAgain(page, 'input[aria-label="Repository name"]');
        const named = await page.$eval('input[aria-label="Repository name"]', (el) => el.value).catch(() => null);
        let d = await page.evaluate(() => document.querySelector("[data-create-mode]")?.closest("[role=dialog]")?.innerText ?? "");
        if (process.env.UI_SHOTS) await page.screenshot({ path: `${process.env.UI_SHOTS}/again-change-tabs.png` });
        ok(
          "made again from the tab when the folder never reached its remote: the usual dialog filled in with acme/app, titled Publish this repository, with its tabs",
          named === "app" &&
            modalOk(await modalA11y(page), "Publish this repository") &&
            !!(await page.$('[role="tablist"][aria-label="Where to publish"]')) &&
            !(await page.$("[data-again-repo]")) &&
            d.includes("Creates acme/app on GitHub as a private repository"),
          d
        );
        const c = await createdWith(page);
        await page.waitForFunction(() => !!document.querySelector("[data-create-mode] p[role=alert]"), { timeout: 4000 }).catch(() => null);
        d = await page.evaluate(() => document.querySelector("[data-create-mode]")?.closest("[role=dialog]")?.innerText ?? "");
        ok("  Create sends the address to correct, as the usual form does", JSON.stringify(c.target) === JSON.stringify({ kind: "change", remote: "origin", from: "git@github.com:acme/app.git" }) && c.owner === "acme" && c.name === "app", JSON.stringify(c));
        ok("  a name taken: GitHub's words, and Publish to it — the address tab is there to finish it on", d.includes(taken) && !!(await button(page, "Publish to it")), d);
        await (await button(page, "Publish to it"))?.click();
        await page.waitForSelector('input[aria-label="Remote address"]', { timeout: 4000 }).catch(() => null);
        const filled = await page.$eval('input[aria-label="Remote address"]', (el) => el.value).catch(() => null);
        const onTab = await page.evaluate(() => [...document.querySelectorAll('[role="tablist"][aria-label="Where to publish"] [role="tab"]')].find((t) => t.getAttribute("aria-selected") === "true")?.innerText.trim() ?? null);
        d = await page.evaluate(() => document.querySelector('input[aria-label="Remote address"]')?.closest("[role=dialog]")?.innerText ?? "");
        // After the tabs' colour transition, so the picture shows the tab as it now is.
        if (process.env.UI_SHOTS) await sleep(300).then(() => page.screenshot({ path: `${process.env.UI_SHOTS}/again-change-address.png` }));
        ok(
          "  Publish to it: the Use an address tab, with acme/app's address, worded as a change of the remote's address (Change and publish)",
          filled === "git@github.com:acme/app.git" &&
            onTab === "Use an address" &&
            d.includes("Nothing has been fetched from or pushed to this address yet, so it can still be corrected.") &&
            !!(await button(page, "Change and publish")) &&
            !(await button(page, "Add and publish")),
          JSON.stringify({ filled, onTab, d })
        );
        if (await page.$('input[aria-label="Remote address"]')) {
          await page.click('input[aria-label="Remote address"]', { clickCount: 3 });
          await page.keyboard.type("git@github.com:acme/app-2.git");
        }
        await (await button(page, "Change and publish"))?.click();
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_change_remote" || c.cmd === "changes_add_remote"), { timeout: 4000 }).catch(() => null);
        const changed = await gcalls(page, "changes_change_remote");
        ok(
          "  Use an address submits it as a change of origin, from the address the folder has — changes_change_remote, never a remote added",
          JSON.stringify(changed) === JSON.stringify([{ repoPath: "/repos/gitswitch", remote: "origin", from: "git@github.com:acme/app.git", url: "git@github.com:acme/app-2.git", allowExisting: false }]) &&
            (await gcalls(page, "changes_add_remote")).length === 0,
          JSON.stringify({ changed, added: await gcalls(page, "changes_add_remote") })
        );
        await page.close();
      }
      {
        // The page shows no remote (it is behind the folder): made again all the same — the folder is read for where it
        // publishes, and origin's address is kept, not a new origin added.
        const page = await open(SCENARIOS.noRemote, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, can_delete: true, missing_here: [] } } }, publishContext: againCtx });
        await deleteThenAgain(page);
        const c = await createdWith(page);
        ok(
          "a page that shows no remote: Create it again on GitHub… still reads the folder and makes acme/app again at origin's address",
          (await gcalls(page, "github_publish_context")).length >= 1 && JSON.stringify(c.target) === JSON.stringify({ kind: "again", remote: "origin", from: "git@github.com:acme/app.git" }) && c.owner === "acme" && c.name === "app",
          JSON.stringify(c)
        );
        await page.close();
      }
      {
        // GitHub's own letter case (Acme/App) against the address's (acme/app): the same repository all through.
        const page = await open(SCENARIOS.clean, { gh: GH, admin: { facts: { "acme/app": { ...FACTS, full_name: "Acme/App", can_delete: true, missing_here: [] } } }, publishContext: againCtx });
        await deleteThenAgain(page);
        const fixedAs = await page.evaluate(() => document.querySelector("[data-again-repo]")?.getAttribute("data-again-repo") ?? null);
        const c = await createdWith(page);
        await page.waitForFunction(() => !document.querySelector("[data-deleted-on-github]"), { timeout: 4000 }).catch(() => null);
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_push"), { timeout: 4000 }).catch(() => null);
        ok(
          "GitHub's letter case (Acme/App) against the address's (acme/app): made again at that address, said as made again, and the note goes",
          fixedAs === "Acme/App" &&
            JSON.stringify(c.target) === JSON.stringify({ kind: "again", remote: "origin", from: "git@github.com:acme/app.git" }) &&
            (await text(page)).includes("Created Acme/App again on GitHub (private).") &&
            !(await page.$("[data-deleted-on-github]")) &&
            (await gcalls(page, "changes_push")).length === 1,
          JSON.stringify({ fixedAs, c })
        );
        await page.close();
      }
      {
        // Created here (Publish): the Repositories and Pull requests pages keep their listings as they were — a new
        // repository shows on their Refresh, and a row of the same name is not changed by it.
        const ROW = (full) => ({ full_name: full, owner: full.split("/")[0], name: full.split("/")[1], owner_is_org: false, description: null, private: false, archived: false, fork: false, default_branch: "main", clone_url: `git@github.com:${full}.git`, pushed_at: "2026-11-01T00:00:00Z", permission: "admin", local_path: null, suggested_profile_id: null });
        const PULL_ROW = (repo) => ({ repo, private: false, archived: false, fork: false, pushed_at: "2026-11-01T00:00:00Z", permission: "admin", open: 1, to_review: 0, mine: 0, affiliated: true });
        const page = await open(SCENARIOS.noRemote, {
          gh: { ...GH, pullRepos: { login: "me-home", truncated: false, notes: [], repos: [PULL_ROW("me/gitswitch"), PULL_ROW("me/other")] } },
          remoteRepos: [ROW("me/gitswitch"), ROW("me/other")],
          find: { profiles: [] },
        });
        const nav = (name) => page.evaluate((n) => [...document.querySelectorAll("nav a")].find((a) => a.textContent.trim() === n)?.click(), name);
        const rowVisibility = (full) => page.evaluate((full) => document.querySelector(`[data-repo-row="${full}"] [data-visibility]`)?.getAttribute("data-visibility") ?? null, full);
        await nav("Repositories");
        await page.waitForSelector('[data-repo-row="me/gitswitch"]', { timeout: 5000 }).catch(() => null);
        const before = await rowVisibility("me/gitswitch");
        await nav("Pull requests");
        await page.waitForSelector('[data-pull-repo="me/gitswitch"]', { timeout: 5000 }).catch(() => null);
        await nav("Repository");
        await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "Publish branch" && !b.disabled), { timeout: 5000 }).catch(() => null);
        await (await button(page, "Publish branch")).click();
        await createReady(page, 4000);
        await (await button(page, "Create and publish")).click();
        await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "changes_create_github_repo"), { timeout: 4000 }).catch(() => null);
        const made = await page.evaluate(() => window.__CALLS__.find((c) => c.cmd === "changes_create_github_repo")?.args ?? {});
        const listed = (await gcalls(page, "list_remote_repos_page")).length;
        await nav("Repositories");
        await page.waitForSelector('[data-repo-row="me/gitswitch"]', { timeout: 5000 }).catch(() => null);
        const after = await rowVisibility("me/gitswitch");
        ok(
          "a repository created here (me/gitswitch, private) leaves the Repositories page's kept listing as it was: the row of that name unchanged, nothing asked again",
          made.owner === "me" && made.name === "gitswitch" && made.private === true && listed > 0 && before === "public" && after === "public" && !!(await page.$('[data-repo-row="me/other"]')) && (await gcalls(page, "list_remote_repos_page")).length === listed,
          JSON.stringify({ before, after, listed, made })
        );
        await nav("Pull requests");
        await page.waitForSelector('[data-pull-repo="me/gitswitch"]', { timeout: 5000 }).catch(() => null);
        ok(
          "  and the Pull requests page's: both rows there, neither marked private, nothing asked again",
          !!(await page.$('[data-pull-repo="me/gitswitch"]')) && !!(await page.$('[data-pull-repo="me/other"]')) && !(await page.$('[data-pull-repo="me/gitswitch"] [aria-label="private"]')) && (await gcalls(page, "github_pull_repos")).length === 1,
          JSON.stringify(await gcalls(page, "github_pull_repos"))
        );
        await page.close();
      }
    }
  }

  section("Uninstall tab: the apps, one uninstalled step by step, then only its leftovers — ids sent, never paths");
  {
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const rows = (page) => page.evaluate(() => [...document.querySelectorAll("[data-app-row]")].map((r) => r.getAttribute("data-app-row")));
    const page = await openUninstallPage(browser, server);
    await page.waitForFunction(() => document.querySelectorAll("[data-app-row]").length === 4, { timeout: 5000 }).catch(() => null);
    ok("the apps are listed by name", JSON.stringify(await rows(page)) === JSON.stringify(["Bar Tool", "Foo Writer", "GitSwitch", "Xcode"]), JSON.stringify(await rows(page)));
    await page.evaluate(() => [...document.querySelectorAll('[aria-label="Sort"] button')].find((b) => b.innerText === "Size").click());
    await sleep(200);
    ok("  by size, the biggest first", (await rows(page)).slice(0, 2).join() === "Bar Tool,Foo Writer");
    await page.type('input[aria-label="Find an app"]', "foo");
    await sleep(200);
    ok("  the search narrows them", JSON.stringify(await rows(page)) === JSON.stringify(["Foo Writer"]));
    await page.evaluate(() => { const i = document.querySelector('input[aria-label="Find an app"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ""); i.dispatchEvent(new Event("input", { bubbles: true })); });
    await sleep(200);
    ok("one GitSwitch can't remove says why, and its button is off", await page.evaluate(() => { const r = document.querySelector('[data-app-row="Xcode"]'); return r.innerText.includes("Not removable here: GitSwitch's git comes from it") && r.querySelector("[data-app-uninstall]").disabled; }));
    await page.evaluate(() => document.querySelector('[data-app-row="GitSwitch"] [data-app-uninstall]').click());
    await sleep(300);
    ok("GitSwitch's own row opens its own uninstall", (await calls(page, "uninstall_plan")).length === 1 && (await calls(page, "apps_prepare")).length === 0);
    await page.keyboard.press("Escape");
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Cancel")?.click());
    await sleep(200);

    await page.evaluate(() => document.querySelector('[data-app-row="Foo Writer"] [data-app-uninstall]').click());
    await page.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    const prep = await calls(page, "apps_prepare");
    ok("the confirm step asks for the app by its id only", prep.length === 1 && JSON.stringify(prep[0]) === JSON.stringify({ id: "mac:/Applications/Foo Writer.app" }), JSON.stringify(prep));
    ok("  and says what will happen", (await text(page)).includes("/Applications/Foo Writer.app is moved to the Trash."));
    await page.evaluate(() => document.querySelector("[data-flow-go]").click());
    await page.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    ok("uninstalled with the session, nothing else", JSON.stringify(await calls(page, "apps_uninstall")) === JSON.stringify([{ session: "sess-FooWriter" }]));
    ok("  no registry choice on a Mac", !(await page.$("[data-flow-registry]")));
    await page.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await page.waitForFunction(() => document.querySelector('[data-flow-stage="leftovers"]'), { timeout: 5000 }).catch(() => null);
    ok("its leftovers are asked for with the session", JSON.stringify(await calls(page, "apps_scan")) === JSON.stringify([{ session: "sess-FooWriter", registry: false }]));
    const ticks = await page.evaluate(() => [...document.querySelectorAll("[data-leftover]")].map((l) => [l.getAttribute("data-leftover"), l.querySelector('input[type="checkbox"]').checked]));
    ok("the sure ones are ticked, the maybe is not", JSON.stringify(ticks) === JSON.stringify([["l2", false], ["l0", true], ["l1", true]]) || JSON.stringify(ticks.sort()) === JSON.stringify([["l0", true], ["l1", true], ["l2", false]]), JSON.stringify(ticks));
    ok("the administrator's one has a command and no checkbox", await page.evaluate(() => { const a = document.querySelector('[data-leftover-admin="l3"]'); return !!a && !a.querySelector('input[type="checkbox"]') && a.innerText.includes("sudo rm -rf"); }));
    ok("  the notes are shown", (await text(page)).includes("sudo pkgutil --forget com.acme.pkg"));
    ok("the button counts what is ticked", (await text(page)).includes("Move 2 to the Trash"));
    await page.evaluate(() => document.querySelector('[data-leftover="l2"] input[type="checkbox"]').click());
    await sleep(150);
    ok("  ticking the maybe counts it", (await text(page)).includes("Move 3 to the Trash"));
    await page.evaluate(() => document.querySelector("[data-flow-delete]").click());
    await page.waitForFunction(() => document.querySelector('[data-flow-stage="done"]'), { timeout: 5000 }).catch(() => null);
    const del = await calls(page, "apps_delete");
    ok("deleting sends the scan and the ticked ids — never a path", del.length === 1 && del[0].scan === "scan-1" && JSON.stringify([...del[0].ids].sort()) === JSON.stringify(["l0", "l1", "l2"]) && !JSON.stringify(del).includes("/"), JSON.stringify(del));
    ok("  and says what happened to each", (await page.$$('[data-result="trashed"]')).length === 3);
    await page.close();

    const run = await openUninstallPage(browser, server, { prepared: { "mac:/Applications/Foo Writer.app": { running: true } } });
    await run.evaluate(() => document.querySelector('[data-app-row="Foo Writer"] [data-app-uninstall]').click());
    await run.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    ok("a running app: said, Uninstall is off, and Close it and uninstall is offered", (await text(run)).includes("Foo Writer is running.") && (await run.evaluate(() => document.querySelector("[data-flow-go]").disabled)) && !!(await run.$("[data-flow-close-go]")));
    await run.evaluate(() => document.querySelector("[data-flow-close-go]").click());
    await run.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    const runCalls = await run.evaluate(() => window.__CALLS__.map((c) => c.cmd).filter((c) => c === "apps_close" || c === "apps_uninstall"));
    ok("  Close it and uninstall closes it, then uninstalls", JSON.stringify(runCalls) === JSON.stringify(["apps_close", "apps_uninstall"]), JSON.stringify(runCalls));
    await run.close();

    const still = await openUninstallPage(browser, server, { uninstall: { state: "still-installed", message: "Another copy with the same id is installed at /Users/me/Applications/Foo Writer.app — its files are its own." } });
    await still.evaluate(() => document.querySelector('[data-app-row="Foo Writer"] [data-app-uninstall]').click());
    await still.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    await still.evaluate(() => document.querySelector("[data-flow-go]").click());
    await still.waitForFunction(() => document.querySelector('[data-flow-stage="still"]'), { timeout: 5000 }).catch(() => null);
    ok("still installed (another copy): said, and no leftovers are looked for", (await text(still)).includes("Another copy with the same id") && (await calls(still, "apps_scan")).length === 0);
    await still.close();

    const resumed = await openUninstallPage(browser, server, { sessions: [{ session: "sess-old", name: "Old App", state: "gone", started: 1760000000 }] });
    ok("an uninstall not finished (a restart in between) is offered", (await text(resumed)).includes("Old App") && (await text(resumed)).includes("its leftovers were not looked at"));
    await (await button(resumed, "Continue")).click();
    await resumed.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    await resumed.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await sleep(300);
    ok("  Continue looks for that one's leftovers", JSON.stringify(await calls(resumed, "apps_scan")) === JSON.stringify([{ session: "sess-old", registry: false }]));
    await resumed.close();
  }

  section("Uninstall tab on Windows and Ubuntu: the uninstaller followed, the registry only when asked, apt's extra packages confirmed");
  {
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const win = await openUninstallPage(browser, server, {
      platform: "windows",
      apps: [{ id: "win:HKLM64:7-Zip", name: "7-Zip 23.01 (x64)", version: "23.01", publisher: "Igor Pavlov", location: "C:\\Program Files\\7-Zip", source: "exe", size: 5800000, date: null, notes: [], blocked: null, is_self: false }],
      prepared: { "win:HKLM64:7-Zip": { method: "Its own uninstaller opens; follow its steps.", command: '"C:\\Program Files\\7-Zip\\Uninstall.exe"' } },
      uninstall: { state: "uninstalling", message: "The uninstaller is open — follow its steps." },
      status: [{ state: "uninstalling", message: "The uninstaller is open — follow its steps." }, { state: "gone", message: null }],
    });
    await win.evaluate(() => document.querySelector("[data-app-uninstall]").click());
    await win.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    ok("the exact command that runs is shown", (await text(win)).includes('"C:\\Program Files\\7-Zip\\Uninstall.exe"'));
    await win.evaluate(() => document.querySelector("[data-flow-go]").click());
    await win.waitForFunction(() => document.querySelector('[data-flow-stage="running"]'), { timeout: 5000 }).catch(() => null);
    ok("while the uninstaller runs, it is followed, and \"It's finished\" is offered", (await text(win)).includes("follow its steps") && !!(await button(win, "It's finished — check")));
    await win.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 8000 }).catch(() => null);
    ok("  it moves on when the uninstaller is done", !!(await win.$('[data-flow-stage="gone"]')) && (await calls(win, "apps_status")).length >= 2);
    ok("the registry is a choice, off by default", await win.evaluate(() => { const r = document.querySelector("[data-flow-registry] input"); return !!r && !r.checked; }));
    await win.evaluate(() => document.querySelector("[data-flow-registry] input").click());
    await win.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await sleep(300);
    ok("  ticked, the scan includes it", JSON.stringify(await calls(win, "apps_scan")) === JSON.stringify([{ session: "sess-7Zip2301x64", registry: true }]));
    ok("  and Windows' word is used", (await text(win)).includes("to the Recycle Bin"));
    await win.close();

    const deb = { id: "deb:xterm", name: "XTerm", version: "379", publisher: null, location: "package xterm", source: "deb", size: 1400000, date: null, notes: [], blocked: null, is_self: false };
    const lin = await openUninstallPage(browser, server, {
      platform: "linux",
      apps: [deb],
      packages: [{ ...deb, id: "pkg:libfoo1", name: "libfoo1", source: "package" }],
      prepared: { "deb:xterm": { method: "The package xterm and the 1 other package(s) listed are removed; the system asks for your password.", command: "pkexec env DEBIAN_FRONTEND=noninteractive dpkg -r xterm xterm-extra", also_removed: ["xterm-extra"] } },
    });
    ok("Ubuntu shows Apps and All packages", (await text(lin)).includes("All packages"));
    ok("  and no Your apps / System apps tabs there", !(await lin.$('[role="tablist"][aria-label="Which apps"]')));
    await lin.evaluate(() => document.querySelector("[data-app-uninstall]").click());
    await lin.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    ok("what apt would also remove is shown, and Uninstall waits for a yes", (await text(lin)).includes("xterm-extra") && (await lin.evaluate(() => document.querySelector("[data-flow-go]").disabled)));
    await lin.evaluate(() => document.querySelector("[data-flow-also] input").click());
    await sleep(150);
    ok("  ticked \"Remove them too\": it can go", !(await lin.evaluate(() => document.querySelector("[data-flow-go]").disabled)));
    await lin.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Cancel").click());
    await sleep(200);
    await lin.evaluate(() => [...document.querySelectorAll('[aria-label="What to list"] button')].find((b) => b.innerText === "All packages").click());
    await sleep(300);
    ok("All packages asks for every package", (await calls(lin, "apps_list")).some((a) => a.kind === "packages") && (await text(lin)).includes("libfoo1"));
    ok("  with a warning about what packages are", (await text(lin)).includes("the system's own packages can't be removed here"));
    await lin.close();
  }

  section("Uninstall tab on Windows: Your apps and System apps, deleting a program's files directly, the administrator's part after one prompt, the leftover buttons");
  {
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const rows = (page) => page.evaluate(() => [...document.querySelectorAll("[data-app-row]")].map((r) => r.getAttribute("data-app-row")).sort());
    const tabSelected = (page) => page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute("data-apps-tab"));
    const winApp = (id, name, extra = {}) => ({ id, name, version: "1.0", publisher: null, location: null, source: "exe", size: 1000, date: null, notes: [], blocked: null, is_self: false, system: null, ...extra });
    const apps = [
      winApp("win:HKCU:uTorrent", "uTorrent", { publisher: "BitTorrent Limited", location: "C:\\Users\\me\\AppData\\Roaming\\uTorrent" }),
      winApp("win:HKLM32:Brave", "Brave", { publisher: "Brave Software Inc" }),
      winApp("win:HKLM64:{7-ZIP}", "7-Zip MSI", { source: "msi" }),
      winApp("win:HKLM64:NVIDIA", "NVIDIA Graphics Driver 555.97", { publisher: "NVIDIA Corporation", system: "For your hardware" }),
      winApp("win:HKLM32:VC", "Microsoft Visual C++ v14 Redistributable (x64)", { publisher: "Microsoft Corporation", system: "Used by other apps" }),
      winApp("appx:Microsoft.WindowsCalculator", "Windows Calculator", { source: "store", publisher: "Microsoft Corporation", system: "Came with Windows" }),
    ];
    const force = { folders: [{ path: "C:\\Users\\me\\AppData\\Roaming\\uTorrent", size: 67590546, size_complete: true, admin: false }], entry: "HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\uTorrent", entry_admin: false, startup: ["ut (starts when you sign in)"], admin: false };
    const prepared = {
      "win:HKCU:uTorrent": { method: "Its own uninstaller opens; follow its steps. Windows asks for permission if it needs to.", command: '"C:\\Users\\me\\AppData\\Roaming\\uTorrent\\uTorrent.exe" /UNINSTALL', force, force_unavailable: null },
      "win:HKLM64:{7-ZIP}": { method: "Windows Installer removes it (msiexec).", force: null, force_unavailable: "Windows Installer removes it cleanly, so its files aren't deleted directly — use Uninstall." },
      "win:HKLM32:Brave": { method: "Its own uninstaller opens; follow its steps.", force: { ...force, folders: [{ path: "C:\\Program Files\\BraveSoftware\\Brave-Browser", size: 500000000, size_complete: false, admin: true }], entry_admin: true, startup: [], admin: true }, force_unavailable: null },
    };
    const page = await openUninstallPage(browser, server, { platform: "windows", apps, prepared });
    await page.waitForFunction(() => document.querySelectorAll("[data-app-row]").length > 0, { timeout: 5000 }).catch(() => null);
    ok("two tabs, Your apps first", (await tabSelected(page)) === "yours" && (await page.$$('[role="tablist"][aria-label="Which apps"] [role="tab"]')).length === 2);
    ok("  Your apps holds the person's own", JSON.stringify(await rows(page)) === JSON.stringify(["7-Zip MSI", "Brave", "uTorrent"]), JSON.stringify(await rows(page)));
    ok("  each tab says how many", await page.evaluate(() => { const t = [...document.querySelectorAll('[role="tab"]')].map((b) => b.innerText.replace(/\s+/g, " ").trim()); return t[0] === "Your apps 3" && t[1] === "System apps 3"; }));
    await page.type('input[aria-label="Find an app"]', "nvidia");
    await sleep(200);
    ok("a search that only matches a system app says where it is", (await text(page)).includes("Nothing matches here.") && !!(await page.$("[data-other-tab-matches]")) && (await text(page)).includes("1 in System apps — show it"));
    await page.evaluate(() => document.querySelector("[data-other-tab-matches]").click());
    await sleep(200);
    ok("  and shows it", (await tabSelected(page)) === "system" && JSON.stringify(await rows(page)) === JSON.stringify(["NVIDIA Graphics Driver 555.97"]));
    await page.evaluate(() => { const i = document.querySelector('input[aria-label="Find an app"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ""); i.dispatchEvent(new Event("input", { bubbles: true })); });
    await sleep(200);
    ok("System apps: what came with Windows, the hardware's, what others use — each saying why", JSON.stringify(await rows(page)) === JSON.stringify(["Microsoft Visual C++ v14 Redistributable (x64)", "NVIDIA Graphics Driver 555.97", "Windows Calculator"]) && (await page.evaluate(() => [...document.querySelectorAll("[data-app-system]")].map((b) => b.innerText).sort().join("|"))) === "Came with Windows|For your hardware|Used by other apps");
    ok("  with a line saying they may be needed", (await text(page)).includes("Windows, your hardware or other apps may need them"));
    ok("  the tab is remembered", await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith("uninstall.tab") && localStorage.getItem(k) === '"system"')));
    await page.evaluate(() => document.querySelector('[data-apps-tab="yours"]').click());
    await sleep(150);

    // Deleting µTorrent's files directly.
    await page.evaluate(() => document.querySelector('[data-app-row="uTorrent"] [data-app-uninstall]').click());
    await page.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    ok("a program offers its uninstaller and, beside it, deleting its files", !!(await page.$("[data-flow-go]")) && !!(await page.$("[data-flow-force-open]")) && !(await page.$("[data-flow-force]")));
    await page.evaluate(() => document.querySelector("[data-flow-force-open]").click());
    await sleep(150);
    const panel = await page.evaluate(() => document.querySelector("[data-flow-force]")?.innerText ?? "");
    ok("  the panel says exactly what goes", panel.includes("C:\\Users\\me\\AppData\\Roaming\\uTorrent") && panel.includes("to the Recycle Bin") && panel.includes("removes it from Installed apps") && panel.includes("removes its start-up entry ut (starts when you sign in)"), panel);
    ok("  that files saved in that folder go too, and its uninstaller is not run", panel.includes("including anything you saved there") && panel.includes("Its uninstaller is not run"));
    ok("  no permission prompt for a folder of your own", !panel.includes("Windows asks for permission"));
    await page.evaluate(() => document.querySelector("[data-flow-force-go]").click());
    await page.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    const forced = await calls(page, "apps_force_remove");
    ok("Delete them deletes its files with the session — its uninstaller never started", forced.length === 1 && typeof forced[0].session === "string" && forced[0].session.startsWith("sess-") && (await calls(page, "apps_uninstall")).length === 0, JSON.stringify(forced));
    ok("  then its leftovers can be looked for", !!(await page.$("[data-flow-scan]")) && (await text(page)).includes("no longer in Installed apps"));
    await page.close();

    const declined = await openUninstallPage(browser, server, { platform: "windows", apps, prepared, forceRemove: { error: "Windows' permission prompt was declined, so these were kept." } });
    await declined.evaluate(() => document.querySelector('[data-app-row="Brave"] [data-app-uninstall]').click());
    await declined.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    await declined.evaluate(() => document.querySelector("[data-flow-force-open]").click());
    await sleep(150);
    ok("a folder under Program Files: Windows will ask for permission", !!(await declined.$("[data-force-admin]")));
    await declined.evaluate(() => document.querySelector("[data-flow-force-go]").click());
    await sleep(300);
    ok("  the prompt declined: said, nothing moved on", (await text(declined)).includes("permission prompt was declined") && !!(await declined.$('[data-flow-stage="confirm"]')));
    await declined.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Cancel" && !b.closest("[data-flow-force]"))?.click());
    await sleep(200);
    await declined.evaluate(() => document.querySelector('[data-app-row="7-Zip MSI"] [data-app-uninstall]').click());
    await declined.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]') && document.body.innerText.includes("Windows Installer removes it ("), { timeout: 5000 }).catch(() => null);
    ok("a Windows Installer program: no deleting its files, and why", !(await declined.$("[data-flow-force-open]")) && (await text(declined)).includes("Deleting its files directly isn't offered: Windows Installer removes it cleanly"));
    await declined.close();

    // Running: close it, then delete its files.
    const busy = await openUninstallPage(browser, server, { platform: "windows", apps, prepared: { ...prepared, "win:HKCU:uTorrent": { ...prepared["win:HKCU:uTorrent"], running: true } } });
    await busy.evaluate(() => document.querySelector('[data-app-row="uTorrent"] [data-app-uninstall]').click());
    await busy.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    await busy.evaluate(() => document.querySelector("[data-flow-force-open]").click());
    await sleep(150);
    ok("a running program: the panel closes it first", !!(await busy.$("[data-flow-force-close-go]")) && !(await busy.$("[data-flow-force-go]")) && (await busy.evaluate(() => document.querySelector("[data-flow-force-close-go]").innerText)).includes("Close uTorrent and delete them"));
    await busy.evaluate(() => document.querySelector("[data-flow-force-close-go]").click());
    await busy.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    const busyCalls = await busy.evaluate(() => window.__CALLS__.map((c) => c.cmd).filter((c) => c === "apps_close" || c === "apps_force_remove" || c === "apps_uninstall"));
    ok("  closed, then its files deleted — its uninstaller never started", JSON.stringify(busyCalls) === JSON.stringify(["apps_close", "apps_force_remove"]), JSON.stringify(busyCalls));
    await busy.close();

    // Its files already gone (deleted by hand): only its entry is left to remove.
    const orphan = await openUninstallPage(browser, server, { platform: "windows", apps, prepared: { ...prepared, "win:HKCU:uTorrent": { ...prepared["win:HKCU:uTorrent"], force: { ...force, folders: [] } } } });
    await orphan.evaluate(() => document.querySelector('[data-app-row="uTorrent"] [data-app-uninstall]').click());
    await orphan.waitForFunction(() => document.querySelector('[data-flow-stage="confirm"]'), { timeout: 5000 }).catch(() => null);
    await orphan.evaluate(() => document.querySelector("[data-flow-force-open]").click());
    await sleep(150);
    const opanel = await orphan.evaluate(() => document.querySelector("[data-flow-force]")?.innerText ?? "");
    ok("files already gone: it says so, and only its entry goes", !!(await orphan.$("[data-force-no-files]")) && opanel.includes("removes it from Installed apps") && !opanel.includes("including anything you saved there"), opanel);
    await orphan.close();

    // The leftovers: the buttons, the administrator's ones, a declined prompt and Try again.
    const scan = {
      scan: "scan-w",
      notes: [],
      items: [
        { id: "l0", path: "C:\\Users\\me\\AppData\\Local\\DiskDrill", place: "%LOCALAPPDATA%", kind: "folder", size: 3000, size_complete: true, confidence: "medium", reason: "named like the app (Disk Drill)", admin: false, command: null, elevate: false },
        { id: "l1", path: "C:\\Program Files\\CleverFiles", place: "Program Files", kind: "folder", size: 9000, size_complete: true, confidence: "high", reason: "CleverFiles's folder, holding nothing but this app", admin: true, command: 'rd /s /q "C:\\Program Files\\CleverFiles"', elevate: true },
        { id: "l2", path: "C:\\ProgramData\\CleverFiles", place: "%ProgramData%", kind: "folder", size: 100, size_complete: true, confidence: "high", reason: "CleverFiles's folder, holding nothing but this app", admin: true, command: null, elevate: true },
        { id: "l3", path: "HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run\\dd", place: "Starts with Windows", kind: "startup", size: null, size_complete: false, confidence: "high", reason: "started it: C:\\x\\dd.exe", admin: false, command: null, elevate: false },
      ],
    };
    const declinedMsg = "Windows' permission prompt was declined, so these were kept.";
    const left = await openUninstallPage(browser, server, {
      platform: "windows",
      apps,
      sessions: [{ session: "sess-dd", name: "Disk Drill", state: "gone", started: 1760000000 }],
      scan,
      deleteRounds: [{ l1: { outcome: "needs-admin", message: declinedMsg }, l2: { outcome: "needs-admin", message: declinedMsg } }],
    });
    await (await button(left, "Continue")).click();
    await left.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    await left.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await left.waitForFunction(() => document.querySelector('[data-flow-stage="leftovers"]'), { timeout: 5000 }).catch(() => null);
    const ticks = await left.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-leftover]")].map((l) => [l.getAttribute("data-leftover"), l.querySelector('input[type="checkbox"]').checked])));
    ok("the administrator's ones can be ticked here, the sure ones are", JSON.stringify(ticks) === JSON.stringify({ l0: false, l1: true, l2: true, l3: true }) || (ticks.l0 === false && ticks.l1 && ticks.l2 && ticks.l3), JSON.stringify(ticks));
    ok("  marked as asking for permission, and no separate list of commands", (await left.$$("[data-leftover-elevate]")).length === 2 && !(await left.$("[data-flow-admin]")));
    ok("  the button counts them and says Windows will ask", (await text(left)).includes("Move 3 to the Recycle Bin") && (await left.evaluate(() => document.querySelector("[data-flow-admin-note]")?.innerText ?? "")).includes("Windows asks for permission for 2 of them"));
    await left.evaluate(() => document.querySelector("[data-flow-tick-all]").click());
    await sleep(150);
    ok("Tick all ticks every one", (await text(left)).includes("Move 4 to the Recycle Bin") && (await left.evaluate(() => document.querySelector("[data-flow-tick-all]").innerText)) === "Untick all");
    await left.evaluate(() => document.querySelector("[data-flow-tick-all]").click());
    await sleep(150);
    ok("nothing ticked: no red Move 0 button, just Close", !(await left.$("[data-flow-delete]")) && (await text(left)).includes("Nothing is ticked.") && !!(await left.$("[data-flow-close]")) && !(await text(left)).includes("Move 0") && !(await text(left)).includes("Keep them"));
    await left.evaluate(() => { for (const id of ["l1", "l2", "l3"]) document.querySelector(`[data-leftover="${id}"] input[type="checkbox"]`).click(); });
    await sleep(150);
    await left.evaluate(() => document.querySelector("[data-flow-delete]").click());
    await left.waitForFunction(() => document.querySelector('[data-flow-stage="done"]'), { timeout: 5000 }).catch(() => null);
    ok("the prompt declined: those kept, said so, and Try again offered", (await left.$$('[data-result="needs-admin"]')).length === 2 && (await text(left)).includes(declinedMsg) && !!(await left.$("[data-flow-retry]")));
    ok("  the rest went, in Windows' words", (await left.$$('[data-result="trashed"]')).length === 1 && (await text(left)).includes("Moved to the Recycle Bin"));
    await left.evaluate(() => document.querySelector("[data-flow-retry]").click());
    await left.waitForFunction(() => document.querySelectorAll('[data-result="trashed"]').length === 3, { timeout: 5000 }).catch(() => null);
    const del = await calls(left, "apps_delete");
    ok("Try again sends only the two that were kept", del.length === 2 && JSON.stringify([...del[1].ids].sort()) === JSON.stringify(["l1", "l2"]), JSON.stringify(del));
    ok("  and they go", (await left.$$('[data-result="trashed"]')).length === 3 && !(await left.$("[data-flow-retry]")));
    await left.close();

    // In use by running programs (a hook library still loaded): named, and deleted at the next restart if asked.
    const inUseMsg = "In use by Microsoft Edge, Slack, Visual Studio Code and 5 more: one of its files is open or loaded in them. Close them or restart, then look again — or delete it at the next restart.";
    const held = await openUninstallPage(browser, server, {
      platform: "windows",
      apps,
      sessions: [{ session: "sess-uv", name: "UltraViewer", state: "gone", started: 1760000000 }],
      scan: { scan: "scan-uv", notes: [], items: [{ id: "u0", path: "C:\\Program Files (x86)\\UltraViewer", place: "Install folder", kind: "folder", size: 2000000, size_complete: true, confidence: "high", reason: "the folder it was installed in", admin: true, command: null, elevate: true }] },
      deleteRounds: [{ u0: { outcome: "in-use", message: inUseMsg } }],
    });
    await (await button(held, "Continue")).click();
    await held.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    await held.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await held.waitForFunction(() => document.querySelector("[data-flow-delete]"), { timeout: 5000 }).catch(() => null);
    await held.evaluate(() => document.querySelector("[data-flow-delete]").click());
    await held.waitForFunction(() => document.querySelector('[data-flow-stage="done"]'), { timeout: 5000 }).catch(() => null);
    ok("files in use: which programs hold them is said, not \"some operations were aborted\"", (await held.$$('[data-result="in-use"]')).length === 1 && (await text(held)).includes("In use by Microsoft Edge, Slack") && !(await text(held)).includes("aborted"));
    ok("  restart, or delete at the next restart, is offered", !!(await held.$("[data-flow-in-use]")) && (await text(held)).includes("Restart this PC and choose Continue"));
    await held.evaluate(() => document.querySelector("[data-flow-at-restart]").click());
    await held.waitForFunction(() => document.querySelector('[data-result="at-restart"]'), { timeout: 5000 }).catch(() => null);
    const later = await calls(held, "apps_delete_at_restart");
    ok("  Delete at the next restart sends that one, and says so", later.length === 1 && JSON.stringify(later[0]) === JSON.stringify({ scan: "scan-uv", ids: ["u0"] }) && (await text(held)).includes("Deleted at the next restart") && !(await held.$("[data-flow-in-use]")), JSON.stringify(later));
    await held.close();

    // In use in the person's own AppData: closed and looked at again, never deleted at the next restart (step 7d).
    const ownHeld = await openUninstallPage(browser, server, {
      platform: "windows",
      apps,
      sessions: [{ session: "sess-own", name: "UltraViewer", state: "gone", started: 1760000000 }],
      scan: { scan: "scan-own", notes: [], items: [{ id: "o0", path: "C:\\Users\\me\\AppData\\Roaming\\UltraViewer", place: "App data", kind: "folder", size: 2000, size_complete: true, confidence: "high", reason: "named like the app", admin: false, command: null, elevate: false }] },
      deleteRounds: [{ o0: { outcome: "in-use", message: "In use by UltraViewer: one of its files is open or loaded in it. Close it or restart, then look again." } }],
    });
    await (await button(ownHeld, "Continue")).click();
    await ownHeld.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    await ownHeld.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await ownHeld.waitForFunction(() => document.querySelector("[data-flow-delete]"), { timeout: 5000 }).catch(() => null);
    await ownHeld.evaluate(() => document.querySelector("[data-flow-delete]").click());
    await ownHeld.waitForFunction(() => document.querySelector('[data-flow-stage="done"]'), { timeout: 5000 }).catch(() => null);
    ok("in use in your own folder: no delete at the next restart, close it and look again instead", !!(await ownHeld.$("[data-flow-in-use]")) && !(await ownHeld.$("[data-flow-at-restart]")) && (await text(ownHeld)).includes("close the program that holds it, then look again"));
    await ownHeld.close();

    // Uninstalled with GitSwitch before: looked at again, long after.
    const again = await openUninstallPage(browser, server, { platform: "windows", apps, history: [{ key: "win:HKLM64:{DD}", name: "Disk Drill 6.3.1398.0", at: 1793912817 }, { key: "win:HKLM64:zoho", name: "Zoho Mail - Desktop 1.7.4", at: 1793901026 }] });
    await again.waitForFunction(() => document.querySelector("[data-past]"), { timeout: 5000 }).catch(() => null);
    ok("apps uninstalled with GitSwitch before are listed", JSON.stringify(await again.evaluate(() => [...document.querySelectorAll("[data-past-app]")].map((r) => r.getAttribute("data-past-app")))) === JSON.stringify(["Disk Drill 6.3.1398.0", "Zoho Mail - Desktop 1.7.4"]));
    await again.evaluate(() => document.querySelector('[data-past-app="Disk Drill 6.3.1398.0"] [data-past-rescan]').click());
    await again.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    ok("  Look for leftovers asks for that app by its id and goes straight to its leftovers", JSON.stringify(await calls(again, "apps_rescan")) === JSON.stringify([{ key: "win:HKLM64:{DD}" }]) && !!(await again.$("[data-flow-scan]")));
    await again.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await sleep(300);
    ok("  with the session it was given", JSON.stringify((await calls(again, "apps_scan"))[0]) === JSON.stringify({ session: "sess-again", registry: false }));
    await again.close();

    const none = await openUninstallPage(browser, server, { platform: "windows", apps, sessions: [{ session: "sess-x", name: "Clean App", state: "gone", started: 1760000000 }], scan: { scan: "scan-0", notes: [], items: [] } });
    await (await button(none, "Continue")).click();
    await none.waitForFunction(() => document.querySelector('[data-flow-stage="gone"]'), { timeout: 5000 }).catch(() => null);
    await none.evaluate(() => document.querySelector("[data-flow-scan]").click());
    await none.waitForFunction(() => document.querySelector('[data-flow-stage="leftovers"]'), { timeout: 5000 }).catch(() => null);
    ok("nothing left behind: said, and only Done", (await text(none)).includes("Nothing of Clean App's was left behind") && !!(await none.$("[data-flow-close]")) && !(await none.$("[data-flow-delete]")) && !(await text(none)).includes("Keep them"));
    await none.close();
  }

  section("Net speed tab: the speed now, the connection, the last two minutes, data used, a speed test, and the speed in the taskbar / menu bar / top bar");
  {
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const win = await openNetSpeedPage(browser, server);
    const t = await text(win);
    ok("the speed now, in MB/s, with its connection", (await win.evaluate(() => document.querySelector('[data-speed="down"]')?.innerText ?? "")).includes("12.4 MB/s") && (await win.evaluate(() => document.querySelector('[data-speed="up"]')?.innerText ?? "")).includes("300 KB/s"));
    ok("  the connection in use: Wi-Fi, its link, the network, the signal", (await win.evaluate(() => document.querySelector("[data-connection]")?.innerText ?? "")).includes("Wi-Fi") && t.includes("390 Mbps link") && t.includes("Home Network") && t.includes("54%"));
    ok("the last two minutes as a graph, with a legend", (await win.$$("[data-speed-graph] svg path")).length >= 4 && (await win.evaluate(() => document.querySelector("[data-graph-legend]")?.innerText ?? "")).includes("Download"));
    const box = await (await win.$("[data-speed-graph] svg")).boundingBox();
    await win.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
    await sleep(150);
    ok("  hovering shows both speeds at that moment", (await win.evaluate(() => document.querySelector("[data-graph-tooltip]")?.innerText ?? "")).includes("Download") && (await win.evaluate(() => document.querySelector("[data-graph-tooltip]")?.innerText ?? "")).includes("Upload"));
    ok("  and the numbers are in a table too", !!(await win.$("[data-graph-table]")));
    ok("data used today, this month, since GitSwitch started", t.includes("1.24 GB") && t.includes("38.5 GB") && t.includes("340 MB") && t.includes("not VPNs"));
    ok("adapters: yours, the one in use marked; virtual ones on request", JSON.stringify(await win.evaluate(() => [...document.querySelectorAll("[data-adapter]")].map((r) => r.getAttribute("data-adapter")))) === JSON.stringify(["Ethernet", "Wi-Fi"]) && (await win.evaluate(() => document.querySelector('[data-adapter="Wi-Fi"]').innerText)).includes("in use"));
    await win.evaluate(() => document.querySelector("[data-show-virtual]").click());
    await sleep(100);
    ok("  Show virtual adapters adds them", !!(await win.$('[data-adapter="vEthernet (WSL)"]')));
    ok("Windows: 'Show the speed in the taskbar', off", (await text(win)).includes("Show the speed in the taskbar") && !(await win.evaluate(() => document.querySelector('[aria-label="Show the speed in the taskbar"]').checked)));
    await win.evaluate(() => document.querySelector('[aria-label="Show the speed in the taskbar"]').click());
    await sleep(200);
    let set = await calls(win, "netspeed_set_settings");
    ok("  turned on, the setting is sent", set.length === 1 && set[0].settings.tray === true && set[0].settings.style === "icon", JSON.stringify(set));
    ok("  the tray-icon tip and 'keeps running' are said", !!(await win.$("[data-taskbar-tip]")) && !!(await win.$("[data-keeps-running]")) && !(await win.$("[data-bar-tip]")));
    await win.evaluate(() => [...document.querySelectorAll('[aria-label="How the speed is shown"] button')].find((b) => b.innerText === "Speed bar on the taskbar").click());
    await sleep(200);
    set = await calls(win, "netspeed_set_settings");
    ok("  the speed bar can be chosen instead", set.length === 2 && set[1].settings.style === "bar" && !(await win.$("[data-taskbar-tip]")));
    ok("  the speed bar: it keeps clear of the icons and the clock, and can be dragged", (await win.evaluate(() => document.querySelector("[data-bar-tip]")?.innerText ?? "")).includes("keeps clear of the app icons"));
    await win.evaluate(() => document.querySelector("[data-bar-reset]").click());
    await sleep(150);
    ok("  'Put it back beside the clock' asks for exactly that", (await calls(win, "netspeed_bar_reset")).length === 1 && (await calls(win, "netspeed_set_settings")).length === 2);
    const where = () => win.evaluate(() => [...document.querySelectorAll('[aria-label="Where the speed bar goes"] button')].map((b) => b.innerText).join("|"));
    ok("  where it goes: on the taskbar, or anywhere on the screen", (await where()) === "On the taskbar|Anywhere on the screen" && (await win.evaluate(() => document.querySelector("[data-bar-tip]")?.getAttribute("data-bar-tip"))) === "taskbar");
    await win.evaluate(() => [...document.querySelectorAll('[aria-label="Where the speed bar goes"] button')].find((b) => b.innerText === "Anywhere on the screen").click());
    await sleep(200);
    ok("  'Anywhere on the screen' is sent, and the tip says it floats", (await calls(win, "netspeed_set_settings")).pop().settings.bar_place === "anywhere" && (await win.evaluate(() => document.querySelector('[data-bar-tip="anywhere"]')?.innerText ?? "")).includes("anywhere on the screen"));
    await win.evaluate(() => [...document.querySelectorAll('[aria-label="Units"] button')].find((b) => b.innerText === "Mbps").click());
    await sleep(1300);
    ok("units: Mbps", (await win.evaluate(() => document.querySelector('[data-speed="down"]')?.innerText ?? "")).includes("99.2 Mbps") && (await calls(win, "netspeed_set_settings")).pop().settings.unit === "bits");
    await win.evaluate(() => document.querySelector("[data-speedtest-start]").click());
    await win.waitForFunction(() => document.querySelector("[data-speedtest-result]") && document.body.innerText.includes("Test again"), { timeout: 8000 }).catch(() => null);
    const res = await win.evaluate(() => document.querySelector("[data-speedtest-result]")?.innerText ?? "");
    ok("the speed test: download, upload and delay", res.includes("100 Mbps") && res.includes("20.0 Mbps") && res.includes("18 ms") && (await calls(win, "netspeed_speedtest_start")).length === 1, res);
    ok("  and what it used", (await text(win)).includes("It used 95.0 MB"));
    await win.close();

    const hidden = await openNetSpeedPage(browser, server, { wifi: { ssid: null, signal: 54, rssi_dbm: -73, rx_mbps: 390, tx_mbps: 130, note: "Windows shows the Wi-Fi's name to apps only when \"Let desktop apps access your location\" is on.", fix: "location" } });
    ok("a Wi-Fi name Windows hides: why, and the setting", (await hidden.evaluate(() => document.querySelector("[data-wifi-note]")?.innerText ?? "")).includes("Let desktop apps access your location"));
    await hidden.evaluate(() => [...document.querySelectorAll("[data-wifi-note] button")][0].click());
    await sleep(150);
    ok("  Open the location settings asks for exactly that", JSON.stringify(await calls(hidden, "netspeed_open_settings")) === JSON.stringify([{ which: "location" }]));
    await hidden.close();

    const mac = await openNetSpeedPage(browser, server, { platform: "macos", settings: { tray: true } });
    const mt = await text(mac);
    ok("macOS: the menu bar, and a floating speed bar to choose", mt.includes("Show the speed in the menu bar") && mt.includes("Also show a floating speed bar") && !(await mac.$('[aria-label="How the speed is shown"]')) && !(await mac.$('[aria-label="Where the speed bar goes"]')) && !(await mac.$("[data-taskbar-tip]")));
    await mac.close();
    const lin = await openNetSpeedPage(browser, server, { platform: "linux", settings: { tray: true } });
    ok("Ubuntu: the top bar, with what it needs", (await text(lin)).includes("Show the speed in the top bar") && (await text(lin)).includes("AppIndicator"));
    await lin.close();

    // Starting at sign-in, to show the speed.
    const st = await openNetSpeedPage(browser, server);
    ok("Windows: 'Start with Windows', off", (await text(st)).includes("Start with Windows") && !(await st.evaluate(() => document.querySelector('[aria-label="Start with Windows"]').checked)) && (await st.evaluate(() => document.querySelector("[data-startup]")?.getAttribute("data-startup"))) === "off");
    await st.evaluate(() => document.querySelector('[aria-label="Start with Windows"]').click());
    await sleep(200);
    let ss = await calls(st, "netspeed_set_settings");
    ok("  ticked with nothing shown: it is sent with the speed turned on too", ss.length === 1 && ss[0].settings.start_at_login === true && ss[0].settings.tray === true, JSON.stringify(ss));
    ok("  the page says what happens at sign-in", (await st.evaluate(() => document.querySelector("[data-startup-tip]")?.innerText ?? "")).includes("starts in the background, without its window") && (await st.evaluate(() => document.querySelector('[aria-label="Show the speed in the taskbar"]').checked)));
    await st.evaluate(() => document.querySelector('[aria-label="Show the speed in the taskbar"]').click());
    await sleep(200);
    ss = await calls(st, "netspeed_set_settings");
    ok("  the speed turned off: starting at sign-in goes off with it, at once", ss.length === 2 && ss[1].settings.tray === false && ss[1].settings.start_at_login === false && !(await st.evaluate(() => document.querySelector('[aria-label="Start with Windows"]').checked)), JSON.stringify(ss[1]));
    await st.close();

    const blocked = await openNetSpeedPage(browser, server, { settings: { tray: true, start_at_login: true }, startup: { on: true, active: true, blocked: "Windows' Startup apps has GitSwitch turned off, so it won't start when you sign in.", error: null } });
    ok("Startup apps has it off: said, with the way there", (await blocked.evaluate(() => document.querySelector("[data-startup-blocked]")?.innerText ?? "")).includes("Startup apps has GitSwitch turned off") && !(await blocked.$("[data-startup-tip]")));
    await blocked.evaluate(() => document.querySelector("[data-startup-blocked] [data-startup-settings]").click());
    await sleep(150);
    ok("  Open Startup apps asks for exactly that", JSON.stringify(await calls(blocked, "netspeed_open_settings")) === JSON.stringify([{ which: "startupapps" }]));
    await blocked.close();

    const missing = await openNetSpeedPage(browser, server, { settings: { tray: true, start_at_login: true }, startup: { on: true, active: false, blocked: null, error: null } });
    ok("the entry gone from the system: said, with a way to set it up again", !!(await missing.$("[data-startup-missing]")));
    await missing.evaluate(() => document.querySelector("[data-startup-missing] button").click());
    await sleep(150);
    ok("  'Set it up again' saves the choice again", (await calls(missing, "netspeed_set_settings")).pop()?.settings.start_at_login === true);
    await missing.close();

    const failed = await openNetSpeedPage(browser, server, { settings: { tray: true, start_at_login: true }, startup: { on: true, active: false, blocked: null, error: "GitSwitch could not be set to start when you sign in: Access is denied." } });
    ok("writing the entry failed: the error is shown, not the tip", (await failed.evaluate(() => document.querySelector("[data-startup-error]")?.innerText ?? "")).includes("Access is denied") && !(await failed.$("[data-startup-tip]")) && !(await failed.$("[data-startup-missing]")));
    await failed.close();

    const macStart = await openNetSpeedPage(browser, server, { platform: "macos", settings: { tray: false, bar: true, start_at_login: true } });
    ok("macOS: 'Open at login', on with only the floating bar shown, with the way to Login Items", (await macStart.evaluate(() => document.querySelector('[aria-label="Open at login"]')?.checked)) === true && (await macStart.evaluate(() => document.querySelector("[data-startup-tip]")?.innerText ?? "")).includes("Login Items"));
    await macStart.evaluate(() => document.querySelector("[data-startup-tip] [data-startup-settings]").click());
    await sleep(150);
    ok("  Open Login Items asks for exactly that", JSON.stringify(await calls(macStart, "netspeed_open_settings")) === JSON.stringify([{ which: "loginitems" }]));
    await macStart.close();
    const linStart = await openNetSpeedPage(browser, server, { platform: "linux" });
    ok("Ubuntu: 'Start when I log in'", !!(await linStart.$('[aria-label="Start when I log in"]')));
    await linStart.close();

    const bar = await openNetSpeedPage(browser, server, { path: "/?speedbar" });
    await bar.waitForFunction(() => document.querySelector("[data-speed-bar]")?.innerText.includes("MB/s"), { timeout: 5000 }).catch(() => null);
    const bt = await bar.evaluate(() => document.querySelector("[data-speed-bar]")?.innerText ?? "");
    ok("the speed bar's window: only the speed, upload above download", bt.includes("↑") && bt.includes("300 KB/s") && bt.includes("↓") && bt.includes("12.4 MB/s") && bt.indexOf("↑") < bt.indexOf("↓") && !(await bar.$("nav")), bt);
    await bar.evaluate(() => document.querySelector("[data-speed-bar]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    await sleep(150);
    ok("  double-click opens the Net speed tab", (await calls(bar, "netspeed_show_tab")).length === 1);
    await bar.close();
  }

  section("Settings › Uninstall GitSwitch: what is taken back and what is kept, the locks refused stops everything");
  {
    const calls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const plan = { platform: "macos", app: { kind: "trash", bundle: "/Applications/GitSwitch.app", trash: "/Users/me/.Trash" }, how: "/Applications/GitSwitch.app is moved to the Trash once GitSwitch has quit.", gitconfig: "/Users/me/.gitconfig", signers: null, repos: ["/w/one", "/w/two"], lock_helper: true, locks: ["/w/two"], signins: ["me-home"], startup: true, data: ["/Users/me/Library/Application Support/com.gitswitch.app"] };
    const page = await openUninstallPage(browser, server, { path: "/settings", plan });
    await page.evaluate(() => document.querySelector("[data-uninstall-open]").click());
    await page.waitForFunction(() => document.querySelector("[data-uninstall-now]"), { timeout: 5000 }).catch(() => null);
    const t = await text(page);
    ok("the dialog lists what is taken back now", t.includes("The push locks (1) and the lock helper") && t.includes("in 2 repositories") && t.includes("/Users/me/.gitconfig") && t.includes("@me-home"));
    ok("  including starting GitSwitch at sign-in", t.includes("Starting GitSwitch when you sign in"));
    ok("  what goes once GitSwitch has quit", t.includes("com.gitswitch.app") && t.includes("moved to the Trash once GitSwitch has quit"));
    ok("  and what is kept", t.includes("Your SSH keys") && t.includes("Your repositories and their files"));
    await page.evaluate(() => document.querySelector('[aria-label="Keep my profiles and sign-ins"]').click());
    await sleep(150);
    const kept = await text(page);
    ok("keeping data moves the sign-ins and data to Kept", !kept.includes("@me-home") && !kept.includes("com.gitswitch.app") && kept.includes("Your profiles, settings and GitHub sign-ins"));
    await page.evaluate(() => document.querySelector("[data-uninstall-go]").click());
    await page.waitForFunction(() => document.querySelector("[data-uninstall-closing]"), { timeout: 5000 }).catch(() => null);
    ok("it takes back, then removes — both told to keep the data", JSON.stringify(await calls(page, "uninstall_prepare")) === JSON.stringify([{ keepData: true }]) && JSON.stringify(await calls(page, "uninstall_finish")) === JSON.stringify([{ keepData: true }]));
    ok("  and says what happens next", (await text(page)).includes("moved to the Trash once GitSwitch has quit"));
    await page.close();

    const refused = await openUninstallPage(browser, server, { path: "/settings", plan, selfPrepare: { outcome: "stopped", message: "The push locks were not removed (cancelled), so nothing was uninstalled.", command: "sudo /x/helper --job /x/job.json", done: [], problems: [] } });
    await refused.evaluate(() => document.querySelector("[data-uninstall-open]").click());
    await refused.waitForFunction(() => document.querySelector("[data-uninstall-go]"), { timeout: 5000 }).catch(() => null);
    await refused.evaluate(() => document.querySelector("[data-uninstall-go]").click());
    await refused.waitForFunction(() => document.querySelector("[data-uninstall-stopped]"), { timeout: 5000 }).catch(() => null);
    ok("the locks refused: stopped, with the command, and nothing removed", (await text(refused)).includes("nothing was uninstalled") && (await text(refused)).includes("sudo /x/helper") && (await calls(refused, "uninstall_finish")).length === 0);
    await refused.close();
  }

  {
    const press = (page, label) => page.evaluate((l) => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === l)?.click(), label);
    const settingsCalls = (page, cmd) => page.evaluate((c) => window.__CALLS__.filter((x) => x.cmd === c).map((x) => x.args), cmd);
    const sidebar = (page) => page.evaluate(() => document.querySelector("nav")?.innerText ?? "");
    const about = (page) => page.evaluate(() => [...document.querySelectorAll("h2")].find((h) => h.innerText.trim().toLowerCase() === "about")?.parentElement?.innerText ?? "");

    section("Updates: found in the background, said in the sidebar, installed from Settings");
    {
      const page = await openSettingsPage(browser, server, { path: "/doctor", check: { version: "0.2.0" }, version: "0.1.0" });
      await page.waitForFunction(() => document.querySelector("nav")?.innerText.includes("Update available"), { timeout: 4000 }).catch(() => null);
      const nav = await sidebar(page);
      ok("the app checks for a release on its own, soon after it starts", (await settingsCalls(page, "plugin:updater|check")).length === 1);
      ok("  and the sidebar says a newer one is out", nav.includes("Update available: v0.2.0"), nav);
      ok("  under the version this copy was built as, read from the app (not written into the page)", nav.includes("v0.1.0"), nav);
      await page.evaluate(() => [...document.querySelectorAll("nav a")].find((a) => a.innerText.includes("Update available"))?.click());
      await page.waitForFunction(() => document.body.innerText.includes("Check for Updates"), { timeout: 4000 }).catch(() => null);
      const a = await about(page);
      ok("the sidebar's note opens Settings, where the update is ready to install", a.includes("Install v0.2.0 and restart"), a);
      ok("  without asking GitHub again", (await settingsCalls(page, "plugin:updater|check")).length === 1);
      ok("  and About names the running version", a.includes("Version: 0.1.0"), a);
      await press(page, "Install v0.2.0 and restart");
      await page.waitForFunction(() => window.__CALLS__.some((c) => c.cmd === "plugin:process|restart"), { timeout: 4000 }).catch(() => null);
      const inst = await settingsCalls(page, "plugin:updater|download_and_install");
      ok("Install downloads and installs that update, then restarts the app", inst.length === 1 && inst[0].rid === 7 && (await settingsCalls(page, "plugin:process|restart")).length === 1, JSON.stringify(inst));
      await page.close();
    }

    section("Updates: checking by hand, and the answers said in words");
    {
      const page = await openSettingsPage(browser, server, { check: null });
      await page.waitForFunction(() => document.body.innerText.includes("Check for Updates"), { timeout: 4000 }).catch(() => null);
      await sleep(300);
      await press(page, "Check for Updates");
      await page.waitForFunction(() => document.body.innerText.includes("latest version"), { timeout: 4000 }).catch(() => null);
      ok("no newer release: says so", (await about(page)).includes("You're on the latest version."));
      ok("  and offers nothing to install, in Settings or the sidebar", !(await text(page)).includes("Install v") && !(await sidebar(page)).includes("Update available"));
      await page.close();

      const answers = [
        ["Could not fetch a valid release JSON from the remote", "No GitSwitch release has been published yet."],
        ["None of the fallback platforms `[\"windows-x86_64-nsis\", \"windows-x86_64\"]` were found in the response `platforms` object", "The latest release has no update for this kind of install yet."],
        ["error sending request for url (https://github.com/...)", "Could not reach GitHub to check for updates."],
      ];
      for (const [reject, said] of answers) {
        const p = await openSettingsPage(browser, server, { check: { reject } });
        await p.waitForFunction(() => document.body.innerText.includes("Check for Updates"), { timeout: 4000 }).catch(() => null);
        await sleep(300);
        await press(p, "Check for Updates");
        await p.waitForFunction((s) => document.body.innerText.includes(s), { timeout: 4000 }, said).catch(() => null);
        ok(`"${reject.slice(0, 40)}…" reads as: ${said}`, (await about(p)).includes(said), await about(p));
        await p.close();
      }

      const failing = await openSettingsPage(browser, server, { check: { version: "0.2.0" }, install: { reject: "Failed to install .deb package" } });
      await failing.waitForFunction(() => document.body.innerText.includes("Install v0.2.0 and restart"), { timeout: 4000 }).catch(() => null);
      await press(failing, "Install v0.2.0 and restart");
      await failing.waitForFunction(() => document.body.innerText.includes("didn't install"), { timeout: 4000 }).catch(() => null);
      const f = await about(failing);
      ok("an install that fails says why and does not restart", f.includes("The update didn't install: Failed to install .deb package") && (await settingsCalls(failing, "plugin:process|restart")).length === 0, f);
      await failing.close();
    }
  }

  section("The window never scrolls as a whole: the sidebar fits the default window, and scrolls inside itself in a shorter one");
  {
    // window: the document scrolls (a second scrollbar beside the page's on Windows); list: the sidebar's entries scroll; footer: its bottom is in view.
    const shell = (page) => page.evaluate(() => {
      const d = document.documentElement;
      const nav = document.querySelector("nav");
      const list = nav.children[1];
      return { window: d.scrollHeight > d.clientHeight, list: list.scrollHeight > list.clientHeight, footer: nav.children[2].getBoundingClientRect().bottom <= window.innerHeight };
    });
    const sized = async (opts, width, height) => {
      const page = await openSettingsPage(browser, server, opts);
      await page.setViewport({ width, height });
      await sleep(200);
      return page;
    };
    const fits = JSON.stringify({ window: false, list: false, footer: true });
    const plain = await sized({}, 900, 650);
    const p = JSON.stringify(await shell(plain));
    ok("the default window (900×650): it does not scroll, and the whole sidebar shows", p === fits, p);
    await plain.close();
    const noted = await sized({ check: { version: "0.2.0" } }, 900, 650);
    await noted.waitForFunction(() => document.querySelector("nav")?.innerText.includes("Update available"), { timeout: 4000 }).catch(() => null);
    const n = JSON.stringify(await shell(noted));
    ok("  and with \"Update available\" in the sidebar too", n === fits && (await noted.evaluate(() => document.querySelector("nav").innerText.includes("Update available"))), n);
    await noted.close();
    const short = await sized({}, 700, 500);
    const s = JSON.stringify(await shell(short));
    ok("the smallest window (700×500): it still does not scroll; the sidebar's entries do, its footer stays in view", s === JSON.stringify({ window: false, list: true, footer: true }), s);
    const reach = await short.evaluate(() => {
      const last = [...document.querySelector("nav").children[1].querySelectorAll("a,button")].pop();
      last.scrollIntoView();
      return `${last.innerText.trim()}:${last.getBoundingClientRect().bottom <= window.innerHeight}`;
    });
    ok("  and its last entry can be scrolled to", reach === "Terminal:true", reach);
    await short.close();
  }
} finally {
  await browser.close();
  server.close();
}

process.exit(t.done() ? 0 : 1);
