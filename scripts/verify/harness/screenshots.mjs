// Screenshots of the built UI with synthetic profiles. No real git config,
// SSH key, or GitHub account is read. Output: docs/images/.
import fs from "node:fs";
import path from "node:path";
import { launch, serve, ROOT, DIST_OK } from "./browser.mjs";

if (!DIST_OK) {
  console.error("dist/ is missing — run npm run build first");
  process.exit(1);
}

const outDir = path.join(ROOT, "docs", "images");
fs.mkdirSync(outDir, { recursive: true });

const profiles = [
  {
    id: "personal",
    name: "Personal",
    git_name: "Ada Example",
    git_email: "ada@example.test",
    ssh_key_path: "C:/sandbox/.ssh/id_ed25519_personal",
    is_default: true,
    allow_push: true,
    signing_enabled: false,
    directories: ["C:/sandbox/personal"],
    remote_patterns: [],
    github_login: "ada-example",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "work",
    name: "Work",
    git_name: "Ada at Work",
    git_email: "ada.work@example.test",
    ssh_key_path: "C:/sandbox/.ssh/id_ed25519_work",
    is_default: false,
    allow_push: true,
    signing_enabled: false,
    directories: ["C:/sandbox/work"],
    remote_patterns: ["example-org/"],
    github_login: "ada-work",
    created_at: "2026-01-02T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
  },
];

const gitconfig = `# >>> GitSwitch managed (DO NOT EDIT) >>>
[includeIf "gitdir:C:/sandbox/work/"]
	path = C:/sandbox/com.gitswitch.app/gitconfigs/work.gitconfig
# <<< GitSwitch managed (DO NOT EDIT) <<<
`;

const server = await serve();
const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
await page.evaluateOnNewDocument((profiles, gitconfig) => {
  localStorage.clear();
  window.__TAURI_INTERNALS__ = {
    transformCallback: (callback) => {
      const id = (window.__NEXT_CB__ = (window.__NEXT_CB__ || 0) + 1);
      (window.__CHANNELS__ = window.__CHANNELS__ || {})[id] = callback;
      return id;
    },
    invoke: (cmd) => {
      (window.__CALLS__ = window.__CALLS__ || []).push(cmd);
      switch (cmd) {
        case "get_profiles":
          return Promise.resolve(profiles);
        case "deep_link_take":
          return Promise.resolve(null);
        case "list_ssh_keys":
          return Promise.resolve(["C:/sandbox/.ssh/id_ed25519_personal", "C:/sandbox/.ssh/id_ed25519_work"]);
        case "gh_list_accounts":
          return Promise.resolve(["ada-example", "ada-work"]);
        case "github_signins":
          return Promise.resolve([]);
        case "plugin:event|listen":
          return Promise.resolve(1);
        case "plugin:event|unlisten":
          return Promise.resolve(null);
        case "local_clone_index":
          return Promise.resolve({ clones: { "example-org/sample": "C:/sandbox/work/sample" }, owner_profiles: { "example-org": "work" }, org_ssh_users: {}, cloning: {}, copies: {} });
        case "get_current_git_config":
          return Promise.resolve(gitconfig);
        case "allowed_signers_path":
          return Promise.resolve("C:/sandbox/.ssh/allowed_signers");
        case "gh_auth_accounts":
          return Promise.resolve([
            { host: "github.com", login: "ada-example", active: true },
            { host: "github.com", login: "ada-work", active: false },
          ]);
        case "repo_accounts":
          return Promise.resolve([
            { key: "gh:ada-example", label: "ada-example", source: "GitHub CLI" },
            { key: "gh:ada-work", label: "ada-work", source: "GitHub CLI" },
          ]);
        case "list_remote_repos_page":
          return Promise.resolve({
            listing: {
              account: "gh:ada-work",
              login: "ada-work",
              suggested_profile_id: "work",
              repos: [
                { full_name: "example-org/sample", owner: "example-org", name: "sample", owner_is_org: true, description: "A sample repository", private: false, archived: false, fork: false, default_branch: "main", clone_url: "git@github.com:example-org/sample.git", pushed_at: "2026-06-01T00:00:00Z", permission: "write", local_path: "C:/sandbox/work/sample", suggested_profile_id: "work" },
              ],
              sso_hidden_orgs: 0,
              truncated: false,
            },
            page: 1,
            per_page: 10,
            has_more: false,
          });
        case "ports_list":
          return Promise.resolve({
            os: "windows",
            docker: "absent",
            took_ms: 40,
            notes: [],
            rows: [
              {
                key: "tcp:5173:1200",
                proto: "tcp",
                port: 5173,
                addresses: ["127.0.0.1"],
                scope: "loopback",
                pid: 1200,
                name: "node",
                exe: "C:/sandbox/node.exe",
                cwd: "C:/sandbox/work/sample",
                started_at: "2026-06-01T12:00:00Z",
                user: "ada",
                ours: false,
                workspace: null,
                clone: { path: "C:/sandbox/work/sample", name: "sample", profile_name: "Work" },
                container: null,
                killable: true,
                why_not: null,
              },
            ],
          });
        case "history_list_repos":
          return Promise.resolve([{ path: "C:/sandbox/work/sample", name: "sample", profile_name: "Work", profile_id: "work" }]);
        case "changes_repo_status":
          return Promise.resolve({
            path: "C:/sandbox/work/sample",
            name: "sample",
            branch: "main",
            detached: false,
            unborn: false,
            entries: [],
            staged_count: 0,
            unstaged_count: 0,
            untracked_count: 0,
            has_submodules: false,
            stash_count: 0,
            push: { blocked: false, lock: { locked: false } },
          });
        case "plugin:app|version":
          return Promise.resolve("0.2.4");
        default:
          return Promise.resolve(null);
      }
    },
  };
}, profiles, gitconfig);

const shots = [
  ["/", "dashboard.png", "Profiles"],
  ["/profile/new", "profile-form.png", "New Profile"],
  ["/ssh", "ssh.png", "SSH Key Wizard"],
  ["/github", "github-auth.png", "Sign in with GitHub"],
  ["/repos", "repositories.png", "Repositories"],
  ["/ports", "ports.png", "Ports"],
  ["/settings", "settings.png", "Settings"],
];

const saved = [];
page.on("pageerror", (err) => console.log("pageerror", err.message));
for (const [route, file, label] of shots) {
  const errors = [];
  const onErr = (err) => errors.push(err.message);
  page.on("pageerror", onErr);
  await page.goto(`${server.url}${route}`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 800));
  const text = await page.evaluate(() => document.body.innerText.slice(0, 800));
  page.off("pageerror", onErr);
  if (/example@users.noreply|ghp_|BEGIN OPENSSH PRIVATE KEY/i.test(text)) {
    console.log(`SKIP ${file}: unexpected content`);
    continue;
  }
  const ok = route === "/" || text.includes(label);
  if (!ok) {
    const calls = await page.evaluate(() => (window.__CALLS__ || []).join("\n"));
    fs.writeFileSync(path.join(outDir, file + ".txt"), `${page.url()}\n${errors.join("\n")}\nCALLS\n${calls}\n${text}`);
    console.log(`SKIP ${file} url=${page.url()} errors=${errors.length}`);
    continue;
  }
  const dest = path.join(outDir, file);
  await page.screenshot({ path: dest });
  saved.push(file);
  console.log(`saved ${file}`);
}

await browser.close();
await server.close();
console.log(`RESULT ${saved.length} screenshots`);
if (!saved.length) process.exit(1);
