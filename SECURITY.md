# Security policy

GitSwitch writes git configuration, holds GitHub tokens, and can ask the
operating system for an administrator prompt. A flaw in those paths matters.

## Supported versions

| Version | Supported |
| --- | --- |
| 0.2.x | Yes. Security fixes go to the current release line. |
| 0.1.x | No. 0.1.0 cannot verify the updater key used from 0.2.0 onward. Install a 0.2.x release. |

## Reporting a vulnerability

Do not open a public GitHub issue for a security report. Do not include a
proof of concept that would write to a real `~/.gitconfig`, upload a key, or
print a token.

Report it through GitHub private vulnerability reporting:

<https://github.com/Kshitijkb28/GitSwitch/security/advisories/new>

If that form is unavailable, contact the maintainer through their GitHub
profile, <https://github.com/Kshitijkb28>, and say that the message is a
security report. There is no security email published for this project. Do
not invent one, and do not send the report to a third party.

Please include:

- The version (the sidebar shows it) and the operating system.
- What you expected, and what happened.
- Whether a token, a private key, or the contents of `~/.gitconfig` were exposed. Say so without pasting the secret.

The maintainer will acknowledge a report that reaches them. There is no
published bounty and no promised response time.

## What is in scope

- Writing outside the repository or outside the managed gitconfig block.
- A token, private key, or credential surviving in the command log, a UI
  string, or a backup that the app created.
- The push lock or the uninstall helper acting on a path the person did not
  confirm, or acting when GitSwitch itself did not start the elevated job.
- An update accepted without the project's signature.

## What is not a vulnerability by itself

The push block and the push lock are guard-rails. The app documents the ways
a person at the keyboard can step around them (`GIT_CONFIG_NOSYSTEM=1`, an
explicit `pushurl`, another git binary, a copied repository). Those are not
bypasses to report unless the app claimed they were impossible.

An unsigned installer and an unnotarized macOS build are stated in
[BUILD.md](BUILD.md). SmartScreen and Gatekeeper warnings are expected.
