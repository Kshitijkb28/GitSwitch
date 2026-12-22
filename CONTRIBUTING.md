# Contributing to GitSwitch

Thanks for looking. GitSwitch changes how git identifies you. A small mistake
in that path can write the wrong email into a commit, or worse, write into
someone's real `~/.gitconfig`. The rules below exist so a first contribution
can be useful without that risk.

## What we are glad to receive

- A bug you can reproduce in a sandbox, with the operating system and git version.
- A focused fix, with a test that fails before the fix and passes after it.
- Documentation that matches what the code does. Do not describe a feature that is not in the tree.
- Verification work on Windows or Linux for a suite that currently skips or is informational. Say what you ran, and do not weaken a check to make it pass.

Large features (another git host, a translation, a light theme) need an issue
first, so the design can be agreed before the code exists.

## What we will not merge

- A change that reads or writes the contributor's real SSH keys, git config, or GitHub token as part of a test.
- A `--force` push, a `--no-verify` bypass, or a delete that can leave the repository directory.
- A drive-by reformat of Rust or TypeScript. The tree is not rustfmt-clean. Matching the surrounding file is the rule until that changes.
- Generated lockfile churn unrelated to the dependency you changed.
- A pull request that changes the MIT licence or the `"license"` fields. The project is MIT. Relicensing is the maintainer's decision.

## Set up

1. Fork [Kshitijkb28/GitSwitch](https://github.com/Kshitijkb28/GitSwitch) and clone your fork.
2. Install Rust (the version in `rust-toolchain.toml`), Node.js 20+, and git. Windows also needs the Visual Studio C++ build tools. Linux needs the libraries in [BUILD.md](BUILD.md).
3. Create a branch from the latest `main`:

   ```bash
   git checkout main
   git pull
   git checkout -b fix/short-description
   ```

4. Install and run:

   ```bash
   npm install
   npm run tauri dev
   ```

Use a spare folder and spare git identity while you click around. Debug builds
honour `GITSWITCH_HOME` and `GITSWITCH_DATA_DIR`. Point those at a throwaway
directory if you do not want the app to touch your real profile store.

## Tests

Run the checks that cover your change.

```bash
cd src-tauri && cargo test --workspace
npm run test:lib
```

VS Code extension:

```bash
cd vscode-extension
npm ci
npx tsc -p .
node out/test/resolve.test.js
node out/test/gitrun.test.js
```

Shell suites, from Git Bash on Windows:

```bash
bash scripts/verify/sandbox.sh
```

Read [scripts/verify/README.md](scripts/verify/README.md) before adding a
suite. `verify_init` redirects `HOME` before any write. Keep it that way.
Throwaway repositories live under the temp directory, never inside this
checkout, and never use a real remote.

`cargo clippy --workspace --all-targets -- -D warnings` is what CI runs. New
warnings fail the build.

Do not run `cargo fmt` on the whole workspace. It rewrites files that are
intentionally wrapped to the project's own line length. Format only the lines
you are already changing, by hand, to match the file.

## Coding standards

- Rust: the existing modules are the style guide. Errors that a person will
  read are full sentences, and they name the file or the repository. Do not
  log a token, a password, an `Authorization` header, or a private key.
  `cmdlog::redact` is the pattern for command output.
- TypeScript: strict mode is on. A form submit is `SubmitEvent<HTMLFormElement>`,
  not `FormEvent`. CI rejects the deprecated name.
- Paths that git will read are forward slashes, including on Windows.
- A path that came from a repository is checked before it is joined onto a
  folder. `..`, a drive letter, and a link out of the repository are refused.
- UI text is written the way the rest of the app is written: what will happen,
  in the person's words, before a destructive button.

## Pull requests

1. Push your branch to your fork.
2. Open a pull request against `main`. The template is filled in by GitHub.
3. Describe the behaviour change, the operating system you ran, and the tests you ran.
4. Keep the diff limited to the problem. Screenshots help for a UI change. Do not include your real email, a key, or a private repository name.
5. Expect review on correctness first. CI must pass. The Windows git suites are informational until they have been seen green. A failure there is still worth reading.

The maintainer merges. Do not merge your own pull request.

## Reporting issues

Use the templates:

- Bug report
- Feature request
- Documentation

A security vulnerability is not a public issue. See [SECURITY.md](SECURITY.md).

## First contribution

A good first change is a documentation fix, a missing test around an existing
pure function, or a verification note from a Windows or Linux machine. Look
for the `good first issue` label once the maintainer has applied labels.
If none are open, an issue with a clear reproduction is already a contribution.

## Code of conduct

[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) applies to issues, pull requests, and
any other space maintained for this project.
