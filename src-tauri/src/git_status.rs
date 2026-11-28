//! Reading a repository's working state: what changed, on which branch, with
//! which identity, and whether pushing is allowed.
//!
//! Everything here is read-only. `git status --porcelain=v2 -z` is the source:
//! v2 because it is the only porcelain format that reports *why* a submodule is
//! dirty, and `-z` because without it a filename containing a quote, a newline
//! or a non-ASCII byte gets C-quoted and the parse silently desynchronises.

use crate::error::AppError;
use crate::git_exec::{GitCmd, READ_TIMEOUT};
use crate::profiles;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// A worktree with more untracked files than this is almost always missing a
/// .gitignore. Collect this many, then say so rather than freezing the UI.
const MAX_UNTRACKED: usize = 2000;

#[derive(Debug, Serialize, Clone, PartialEq)]
pub struct ChangeEntry {
    pub path: String,
    /// Where a rename or copy came from. Only ever set for a `2 ` record.
    pub orig_path: Option<String>,
    /// Index vs HEAD: "M" "T" "A" "D" "R" "C" or "." for unchanged.
    pub staged: String,
    /// Worktree vs index: "M" "T" "D" or ".".
    pub unstaged: String,
    /// "tracked" | "untracked" | "conflicted"
    pub kind: String,
    /// Plain words for an unmerged state, e.g. "both modified".
    pub conflict: Option<String>,
    pub rename_score: Option<u8>,
    pub is_submodule: bool,
    /// The submodule points at a different commit than the superproject records.
    pub sub_commit_changed: bool,
    pub sub_tracked_changes: bool,
    pub sub_untracked: bool,
    /// For a gitlink, the commit the superproject records (v2 field `hH`).
    /// Without it nothing downstream can say where a submodule moved *from*.
    pub recorded_oid: Option<String>,
    /// Conflicted entries only: the modes and oids of index stages 1, 2, 3
    /// (base, ours, theirs). A mode of "160000" marks a submodule pointer.
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub stage_modes: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub stage_oids: Vec<String>,
    /// A conflicted submodule pointer: the commit "Keep mine" records and the
    /// one "Take theirs" records, the rebase's swap already applied. None for
    /// a side that has no submodule there (added or removed on one side).
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub pointer_mine: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub pointer_theirs: Option<String>,
    pub staged_added: Option<u64>,
    pub staged_removed: Option<u64>,
    pub unstaged_added: Option<u64>,
    pub unstaged_removed: Option<u64>,
    pub is_binary: bool,
}

impl ChangeEntry {
    pub fn is_staged(&self) -> bool {
        self.staged != "."
    }

    /// True when the worktree differs from the index — an untracked file counts,
    /// since it is entirely absent from the index.
    pub fn is_unstaged(&self) -> bool {
        self.unstaged != "." || self.kind == "untracked"
    }
}

#[derive(Debug, Default, PartialEq)]
pub struct ParsedStatus {
    pub branch: Option<String>,
    pub detached: bool,
    pub unborn: bool,
    pub head_oid: Option<String>,
    pub upstream: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub stash_count: usize,
    pub entries: Vec<ChangeEntry>,
    pub untracked_truncated: bool,
}

/// The two sides of a conflict, named the way the user thinks of them —
/// during a rebase git's "ours" is the upstream and "theirs" is your commit,
/// which is exactly the confusion these labels exist to remove.
#[derive(Debug, Serialize, Clone, PartialEq, Default)]
pub struct Sides {
    pub mine: String,
    pub theirs: String,
}

/// A full object id — what git writes into `rebase-merge/onto`.
fn is_full_oid(s: &str) -> bool {
    s.len() >= 40 && s.chars().all(|c| c.is_ascii_hexdigit())
}

/// Seven characters of a full id; anything else (a ref name) untouched.
fn short_oid(s: &str) -> String {
    if is_full_oid(s) {
        s[..7].to_string()
    } else {
        s.to_string()
    }
}

/// Which words describe each side of a conflict for this kind of operation.
/// For a rebase "theirs" is the base being replayed onto: its ref name when
/// one is known (`origin/main`), else the upstream's, else the short id — never
/// the 40-character id git stores.
pub fn sides_for(kind: &str, branch: Option<&str>, upstream: Option<&str>, onto: Option<&str>) -> Sides {
    let mine_branch = branch.map(|b| b.to_string()).unwrap_or_else(|| "your branch".to_string());
    match kind {
        "rebase" | "rebase-interactive" | "am" => Sides {
            mine: "your commit being replayed".into(),
            theirs: match (onto, upstream) {
                (Some(o), _) if !is_full_oid(o) => o.trim_start_matches("refs/remotes/").to_string(),
                (_, Some(u)) => u.trim_start_matches("refs/remotes/").to_string(),
                (Some(o), None) => short_oid(o),
                (None, None) => "the base it is replayed onto".into(),
            },
        },
        "cherry-pick" => Sides { mine: mine_branch, theirs: "the picked commit".into() },
        "revert" => Sides { mine: mine_branch, theirs: "the revert".into() },
        _ => Sides { mine: mine_branch, theirs: "the branch being merged in".into() },
    }
}

/// One conflict in a file, split into what each side wants there.
#[derive(Debug, Serialize, Clone, Default, PartialEq)]
pub struct ConflictHunk {
    /// 1-based line of the `<<<<<<<` marker.
    pub line: usize,
    pub mine: Vec<String>,
    /// The common ancestor's lines, when the file carries diff3 markers.
    pub base: Vec<String>,
    pub theirs: Vec<String>,
}

/// A conflicted file read for resolution: its hunks side by side, and how
/// many markers are still in it.
#[derive(Debug, Serialize, Clone, Default)]
pub struct ConflictView {
    pub path: String,
    /// A binary file has no hunks to show: Keep mine or Take theirs decides it.
    pub binary: bool,
    /// How many `<<<<<<<` markers the file still has.
    pub marker_count: usize,
    pub hunks: Vec<ConflictHunk>,
    /// Hunks or lines beyond the caps were left out.
    pub truncated: bool,
    pub sides: Sides,
    pub total_lines: usize,
    /// The file is larger than what was read: the count is of that part
    /// only, and no count of zero means the file is resolved.
    pub partial: bool,
}

const MAX_CONFLICT_HUNKS: usize = 40;
const MAX_CONFLICT_SIDE_LINES: usize = 200;

/// A conflict marker line: `size` identical `<`, `|`, `=` or `>` at the
/// start, followed by the end of the line or a space. Seven is what git
/// writes unless the `conflict-marker-size` attribute says otherwise.
pub(crate) fn marker_kind(line: &str, size: usize) -> Option<char> {
    let size = size.max(1);
    for c in ['<', '|', '=', '>'] {
        let m: String = std::iter::repeat_n(c, size).collect();
        if line == m || line.starts_with(&(m + " ")) {
            return Some(c);
        }
    }
    None
}

/// What a side line can be at most in the view: enough to read, never a
/// minified file in one go.
const MAX_SIDE_LINE_CHARS: usize = 500;

fn clip(line: &str) -> String {
    if line.chars().count() <= MAX_SIDE_LINE_CHARS {
        line.to_string()
    } else {
        let mut s: String = line.chars().take(MAX_SIDE_LINE_CHARS).collect();
        s.push('…');
        s
    }
}

/// Split a conflicted file into hunks. Text outside the markers is not kept:
/// the point is what each side wants, not the whole file. The count follows
/// the same rule as the staging guard (`git_ops::conflict_marker_lines`): an
/// opener finished or not, plus a close with nothing open.
pub fn parse_conflict_markers(text: &str, size: usize) -> (Vec<ConflictHunk>, usize, bool) {
    let mut hunks: Vec<ConflictHunk> = Vec::new();
    let mut markers = 0;
    let mut truncated = false;
    let mut current: Option<(ConflictHunk, char)> = None;
    // Whether an opener is waiting for its close — kept apart from `current`,
    // which is empty for hunks past the cap although they are open all the same.
    let mut open = false;
    for (i, line) in text.lines().enumerate() {
        match (marker_kind(line, size), current.as_mut()) {
            (Some('<'), _) => {
                markers += 1;
                open = true;
                // A hunk never closed before the next begins: keep what it had.
                if let Some((h, _)) = current.take() {
                    hunks.push(h);
                }
                if hunks.len() >= MAX_CONFLICT_HUNKS {
                    truncated = true;
                    current = None;
                } else {
                    current = Some((ConflictHunk { line: i + 1, ..Default::default() }, '<'));
                }
            }
            (Some('|'), Some((_, side))) => *side = '|',
            (Some('='), Some((_, side))) => *side = '=',
            (Some('>'), Some(_)) => {
                open = false;
                if let Some((h, _)) = current.take() {
                    hunks.push(h);
                }
            }
            // A close with nothing open is a leftover of a half-done edit; the
            // close of a hunk past the cap is just that hunk's end.
            (Some('>'), None) => {
                if !open {
                    markers += 1;
                }
                open = false;
            }
            (None, Some((h, side))) => {
                let bucket = match side {
                    '<' => &mut h.mine,
                    '|' => &mut h.base,
                    _ => &mut h.theirs,
                };
                if bucket.len() < MAX_CONFLICT_SIDE_LINES {
                    bucket.push(clip(line));
                } else {
                    truncated = true;
                }
            }
            _ => {}
        }
    }
    // A hunk never closed: the file is being edited, or the markers are
    // damaged. Show what there is.
    if let Some((h, _)) = current.take() {
        hunks.push(h);
    }
    (hunks, markers, truncated)
}

/// The conflicted file at `path` (inside the repository), split for the
/// resolution view. The sides are named as the operation in progress names
/// them, so "mine" and "theirs" mean the same thing as on the file list.
pub async fn conflict_view(repo_path: &str, path: &str) -> Result<ConflictView, AppError> {
    let full = crate::git_ops::within_repo(repo_path, path)?;
    if full.is_dir() {
        return Err(AppError::Command(format!(
            "{} is a submodule, not a file — Keep mine or Take theirs decides which commit it records.",
            path
        )));
    }
    // As much of the file as "Mark resolved" itself judges, so the two cannot
    // disagree; what is sent on is bounded by the hunk and line caps.
    let (bytes, more) = crate::git_ops::read_head(&full, crate::git_ops::MARKER_SCAN_MAX)?;
    let sides = Box::pin(repo_status(repo_path))
        .await?
        .operation
        .and_then(|o| o.sides)
        .unwrap_or(Sides { mine: "mine".into(), theirs: "theirs".into() });
    let binary = bytes.iter().take(8000).any(|b| *b == 0);
    if binary {
        return Ok(ConflictView { path: path.to_string(), binary: true, sides, ..Default::default() });
    }
    let sizes = crate::git_ops::marker_sizes(std::path::Path::new(repo_path), &[path.to_string()]).await;
    let text = String::from_utf8_lossy(&bytes);
    let total_lines = text.lines().count();
    let (hunks, marker_count, truncated) = parse_conflict_markers(&text, crate::git_ops::marker_size_for(&sizes, path));
    Ok(ConflictView { path: path.to_string(), binary: false, marker_count, hunks, truncated: truncated || more, sides, total_lines, partial: more })
}

/// An interrupted merge/rebase/cherry-pick. Detected and shown; never acted on
/// without an explicit request.
#[derive(Debug, Serialize, Clone, PartialEq)]
pub struct InProgress {
    /// "merge" | "rebase" | "rebase-interactive" | "am" | "cherry-pick" | "revert" | "bisect"
    pub kind: String,
    pub label: String,
    pub detail: String,
    pub abort_command: String,
    /// What finishes it once conflicts are staged; `None` when only a commit
    /// (merge) or nothing (bisect) can.
    pub continue_command: Option<String>,
    /// Who "mine" and "theirs" are in this operation's conflicts.
    pub sides: Option<Sides>,
}

#[derive(Debug, Serialize, Clone)]
pub struct RepoIdentity {
    /// What git will actually use — `git var GIT_AUTHOR_IDENT`, not what the
    /// profile intends. Showing the intent would hide the exact bug this app
    /// exists to catch.
    pub name: String,
    pub email: String,
    /// "local" | "global" | "system" | "worktree" | "command" | "unset"
    pub email_scope: String,
    pub email_origin: Option<String>,
    pub profile_id: Option<String>,
    pub profile_name: Option<String>,
    pub profile_email: Option<String>,
    pub matches_profile: bool,
    pub signing_on: bool,
    pub signing_key: Option<String>,
    /// "gitswitch" | "foreign" | "none"
    pub guard: String,
    /// The email GitSwitch's guard expects, when it is GitSwitch's: it is
    /// written into the hook, so it goes stale when the profile's email changes.
    pub guard_email: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct RepoStatus {
    pub path: String,
    pub name: String,
    pub branch: Option<String>,
    pub detached: bool,
    pub unborn: bool,
    pub head_oid: Option<String>,
    pub upstream: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub last_fetch_secs: Option<u64>,
    pub entries: Vec<ChangeEntry>,
    pub staged_count: usize,
    pub unstaged_count: usize,
    pub untracked_count: usize,
    pub conflicted_count: usize,
    pub submodule_dirty_count: usize,
    pub untracked_truncated: bool,
    pub stash_count: usize,
    pub operation: Option<InProgress>,
    pub identity: RepoIdentity,
    pub push: crate::push_guard::PushState,
    /// The last commit can be amended: it exists and is not on any remote.
    pub can_amend: bool,
    pub head_subject: Option<String>,
    /// Prefilled commit message for a merge being concluded.
    pub merge_message: Option<String>,
    pub has_submodules: bool,
    /// Some tracked .gitattributes routes files through Git LFS.
    pub uses_lfs: bool,
    /// A paused sync (sync.rs) here or in this repository's superproject.
    pub sync: Option<crate::sync::SyncSummary>,
    /// Conflicts with no operation in progress can only come from a stash
    /// that failed to re-apply: "autostash" (a rebase's) or "stash" (yours).
    pub conflict_source: Option<String>,
}

/// Split porcelain `-z` output into NUL-delimited chunks. The trailing NUL
/// leaves an empty final chunk, which is dropped.
fn nul_chunks(data: &[u8]) -> Vec<&[u8]> {
    let mut out: Vec<&[u8]> = data.split(|b| *b == 0).collect();
    if let Some(last) = out.last() {
        if last.is_empty() {
            out.pop();
        }
    }
    out
}

fn lossy(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).to_string()
}

/// Split `s` on spaces into `n` parts, the last of which keeps everything
/// remaining (a pathname may contain spaces).
fn fields(s: &str, n: usize) -> Option<Vec<&str>> {
    let parts: Vec<&str> = s.splitn(n, ' ').collect();
    if parts.len() == n {
        Some(parts)
    } else {
        None
    }
}

fn code_at(xy: &str, idx: usize) -> String {
    xy.chars().nth(idx).map(|c| c.to_string()).unwrap_or_else(|| ".".into())
}

/// Plain-English name for an unmerged `XY` pair.
pub fn classify_conflict(xy: &str) -> String {
    match xy {
        "DD" => "both deleted",
        "AU" => "added by us",
        "UD" => "deleted by them",
        "UA" => "added by them",
        "DU" => "deleted by us",
        "AA" => "both added",
        "UU" => "both modified",
        _ => "unmerged",
    }
    .to_string()
}

/// Submodule field: `N...` when not a submodule, otherwise `S<c><m><u>`.
fn submodule_flags(sub: &str) -> (bool, bool, bool, bool) {
    if !sub.starts_with('S') {
        return (false, false, false, false);
    }
    let c = sub.chars().nth(1) == Some('C');
    let m = sub.chars().nth(2) == Some('M');
    let u = sub.chars().nth(3) == Some('U');
    (true, c, m, u)
}

fn blank_entry(path: String) -> ChangeEntry {
    ChangeEntry {
        path,
        orig_path: None,
        staged: ".".into(),
        unstaged: ".".into(),
        kind: "tracked".into(),
        conflict: None,
        rename_score: None,
        is_submodule: false,
        sub_commit_changed: false,
        sub_tracked_changes: false,
        sub_untracked: false,
        recorded_oid: None,
        stage_modes: Vec::new(),
        stage_oids: Vec::new(),
        pointer_mine: None,
        pointer_theirs: None,
        staged_added: None,
        staged_removed: None,
        unstaged_added: None,
        unstaged_removed: None,
        is_binary: false,
    }
}

/// `git version 2.34.1` (or `2.45.2.windows.1`, `2.39.5 (Apple Git-154)`)
/// at least `major.minor`? None when the line names no version.
pub(crate) fn git_version_at_least(version_line: &str, major: u32, minor: u32) -> Option<bool> {
    let v = version_line.split_whitespace().find(|w| w.starts_with(|c: char| c.is_ascii_digit()))?;
    let mut parts = v.split('.');
    let ma: u32 = parts.next()?.parse().ok()?;
    let mi: u32 = parts.next()?.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().ok()?;
    Some((ma, mi) >= (major, minor))
}

/// `git status --porcelain=v2 --show-stash` names the stash count only from
/// git 2.35 on. Before that (Ubuntu 22.04 ships 2.34) the line is never there,
/// every repository would read as having no stash, and a stash just made would
/// look like it had failed. Asked once: the git on PATH doesn't change while
/// the app runs. A version that can't be read is trusted to name them.
fn status_names_stashes() -> bool {
    static NAMES: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *NAMES.get_or_init(|| {
        let line = crate::git_exec::GitCmd::without_repo().arg("--version").run_blocking().map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
        git_version_at_least(&line, 2, 35).unwrap_or(true)
    })
}

/// Parse `git status --porcelain=v2 -z --branch --show-stash`.
///
/// The one trap in this format: with `-z`, a rename record's original path is a
/// *separate NUL chunk* following the `2 …` record. A naive split-and-map would
/// read it as a malformed record and corrupt everything after it, so this walks
/// the chunks with an index and consumes the extra one.
pub fn parse_porcelain_v2(data: &[u8]) -> ParsedStatus {
    let chunks = nul_chunks(data);
    let mut st = ParsedStatus::default();
    let mut i = 0usize;
    let mut untracked_seen = 0usize;

    while i < chunks.len() {
        let chunk = chunks[i];
        i += 1;
        if chunk.is_empty() {
            continue;
        }
        let line = lossy(chunk);

        if let Some(rest) = line.strip_prefix("# ") {
            let mut it = rest.splitn(2, ' ');
            let key = it.next().unwrap_or("");
            let value = it.next().unwrap_or("").trim();
            match key {
                "branch.oid" => {
                    if value == "(initial)" {
                        st.unborn = true;
                    } else {
                        st.head_oid = Some(value.to_string());
                    }
                }
                "branch.head" => {
                    if value == "(detached)" {
                        st.detached = true;
                    } else {
                        st.branch = Some(value.to_string());
                    }
                }
                "branch.upstream" => st.upstream = Some(value.to_string()),
                "branch.ab" => {
                    for part in value.split_whitespace() {
                        if let Some(n) = part.strip_prefix('+') {
                            st.ahead = n.parse().unwrap_or(0);
                        } else if let Some(n) = part.strip_prefix('-') {
                            st.behind = n.parse().unwrap_or(0);
                        }
                    }
                }
                "stash" => st.stash_count = value.parse().unwrap_or(0),
                // The format explicitly allows headers we don't know; ignore them.
                _ => {}
            }
            continue;
        }

        match line.chars().next() {
            // 1 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <path>
            Some('1') => {
                let Some(f) = fields(&line, 9) else { continue };
                let (is_sub, c, m, u) = submodule_flags(f[2]);
                let mut e = blank_entry(f[8].to_string());
                e.staged = code_at(f[1], 0);
                e.unstaged = code_at(f[1], 1);
                if is_sub {
                    e.recorded_oid = Some(f[6].to_string());
                }
                e.is_submodule = is_sub;
                e.sub_commit_changed = c;
                e.sub_tracked_changes = m;
                e.sub_untracked = u;
                st.entries.push(e);
            }
            // 2 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <X><score> <path>\0<origPath>
            Some('2') => {
                let Some(f) = fields(&line, 10) else { continue };
                let orig = if i < chunks.len() {
                    let o = lossy(chunks[i]);
                    i += 1;
                    Some(o)
                } else {
                    None
                };
                let (is_sub, c, m, u) = submodule_flags(f[2]);
                let mut e = blank_entry(f[9].to_string());
                e.staged = code_at(f[1], 0);
                e.unstaged = code_at(f[1], 1);
                e.orig_path = orig;
                e.rename_score = f[8].get(1..).and_then(|s| s.parse().ok());
                if is_sub {
                    e.recorded_oid = Some(f[6].to_string());
                }
                e.is_submodule = is_sub;
                e.sub_commit_changed = c;
                e.sub_tracked_changes = m;
                e.sub_untracked = u;
                st.entries.push(e);
            }
            // u <XY> <sub> <m1> <m2> <m3> <mW> <h1> <h2> <h3> <path>
            Some('u') => {
                let Some(f) = fields(&line, 11) else { continue };
                let mut e = blank_entry(f[10].to_string());
                e.kind = "conflicted".into();
                e.staged = code_at(f[1], 0);
                e.unstaged = code_at(f[1], 1);
                e.conflict = Some(classify_conflict(f[1]));
                let (is_sub, c, m, u) = submodule_flags(f[2]);
                e.is_submodule = is_sub;
                e.sub_commit_changed = c;
                e.sub_tracked_changes = m;
                e.sub_untracked = u;
                // The three index stages (base, ours, theirs). For a gitlink
                // conflict during a rebase, "ours" is the upstream side and
                // "theirs" the commit being replayed — the sync needs both.
                e.stage_modes = vec![f[3].to_string(), f[4].to_string(), f[5].to_string()];
                e.stage_oids = vec![f[7].to_string(), f[8].to_string(), f[9].to_string()];
                st.entries.push(e);
            }
            Some('?') => {
                untracked_seen += 1;
                if untracked_seen > MAX_UNTRACKED {
                    st.untracked_truncated = true;
                    continue;
                }
                let path = line.get(2..).unwrap_or("").to_string();
                let mut e = blank_entry(path);
                e.kind = "untracked".into();
                e.staged = ".".into();
                e.unstaged = "?".into();
                st.entries.push(e);
            }
            // '!' ignored entries are not requested; anything else is skipped
            // rather than allowed to abort the parse.
            _ => {}
        }
    }

    st
}

/// Parse `git diff --numstat -z`. Normal records are `add\tdel\tpath`; a rename
/// is `add\tdel\t` followed by two more chunks (from, then to).
pub fn parse_numstat(data: &[u8]) -> HashMap<String, (Option<u64>, Option<u64>, bool)> {
    let chunks = nul_chunks(data);
    let mut out = HashMap::new();
    let mut i = 0usize;
    while i < chunks.len() {
        let rec = lossy(chunks[i]);
        i += 1;
        let parts: Vec<&str> = rec.splitn(3, '\t').collect();
        if parts.len() < 3 {
            continue;
        }
        let binary = parts[0] == "-" || parts[1] == "-";
        let added = parts[0].parse::<u64>().ok();
        let removed = parts[1].parse::<u64>().ok();
        let path = if parts[2].is_empty() {
            // Rename: the two pathnames follow as separate chunks.
            let _from = if i < chunks.len() {
                let v = lossy(chunks[i]);
                i += 1;
                v
            } else {
                String::new()
            };
            if i < chunks.len() {
                let to = lossy(chunks[i]);
                i += 1;
                to
            } else {
                continue;
            }
        } else {
            parts[2].to_string()
        };
        out.insert(path, (added, removed, binary));
    }
    out
}

/// Which files git reports as present, for in-progress detection. Split out so
/// the classification is testable without a filesystem.
#[derive(Debug, Default, Clone)]
pub struct OpPresence {
    pub merge_head: bool,
    pub cherry_pick_head: bool,
    pub revert_head: bool,
    pub bisect_log: bool,
    pub rebase_merge: bool,
    pub rebase_apply: bool,
    pub rebase_interactive: bool,
    pub rebase_applying: bool,
    /// "3 of 7" progress, when git wrote it.
    pub step: Option<(usize, usize)>,
    pub head_name: Option<String>,
    pub onto: Option<String>,
}

pub fn parse_in_progress(p: &OpPresence) -> Option<InProgress> {
    let step_text = p
        .step
        .map(|(a, b)| format!("step {} of {}", a, b))
        .unwrap_or_default();
    let branch_text = match (&p.head_name, &p.onto) {
        (Some(h), Some(o)) => format!("{} onto {}", h.trim_start_matches("refs/heads/"), short_oid(o)),
        (Some(h), None) => h.trim_start_matches("refs/heads/").to_string(),
        _ => String::new(),
    };
    let join = |a: &str, b: &str| -> String {
        match (a.is_empty(), b.is_empty()) {
            (false, false) => format!("{}, {}", a, b),
            (false, true) => a.to_string(),
            (true, false) => b.to_string(),
            (true, true) => String::new(),
        }
    };

    if p.merge_head {
        return Some(InProgress {
            sides: None,
            kind: "merge".into(),
            label: "Merge in progress".into(),
            detail: "Finish it with one commit, or abort.".into(),
            abort_command: "git merge --abort".into(),
            continue_command: Some("git commit --no-edit".into()),
        });
    }
    if p.rebase_merge || p.rebase_apply {
        let interactive = p.rebase_merge && p.rebase_interactive;
        let am = p.rebase_apply && p.rebase_applying;
        let kind = if am {
            "am"
        } else if interactive {
            "rebase-interactive"
        } else {
            "rebase"
        };
        let label = if am {
            "Applying patches (git am)"
        } else if interactive {
            "Interactive rebase in progress"
        } else {
            "Rebase in progress"
        };
        return Some(InProgress {
            sides: None,
            kind: kind.into(),
            label: label.into(),
            detail: join(&step_text, &branch_text),
            abort_command: if am {
                "git am --abort".into()
            } else {
                "git rebase --abort".into()
            },
            continue_command: Some(if am {
                "git am --continue".into()
            } else {
                "git rebase --continue".into()
            }),
        });
    }
    if p.cherry_pick_head {
        return Some(InProgress {
            sides: None,
            kind: "cherry-pick".into(),
            label: "Cherry-pick in progress".into(),
            detail: String::new(),
            abort_command: "git cherry-pick --abort".into(),
            continue_command: Some("git cherry-pick --continue".into()),
        });
    }
    if p.revert_head {
        return Some(InProgress {
            sides: None,
            kind: "revert".into(),
            label: "Revert in progress".into(),
            detail: String::new(),
            abort_command: "git revert --abort".into(),
            continue_command: Some("git revert --continue".into()),
        });
    }
    if p.bisect_log {
        return Some(InProgress {
            sides: None,
            kind: "bisect".into(),
            label: "Bisect in progress".into(),
            detail: String::new(),
            abort_command: "git bisect reset".into(),
            continue_command: None,
        });
    }
    None
}

/// Resolved locations inside `.git` — asked of git rather than assembled by
/// hand, because `.git` is a *file* in submodules and worktrees, and
/// `core.hooksPath` can move the hooks directory anywhere.
pub struct GitPaths {
    pub merge_head: PathBuf,
    pub cherry_pick_head: PathBuf,
    pub revert_head: PathBuf,
    pub bisect_log: PathBuf,
    pub rebase_merge: PathBuf,
    pub rebase_apply: PathBuf,
    pub merge_msg: PathBuf,
    pub hooks: PathBuf,
    pub fetch_head: PathBuf,
}

pub async fn git_paths(repo: &Path) -> Result<GitPaths, AppError> {
    let out = GitCmd::at(repo)
        .args([
            "rev-parse",
            "--path-format=absolute",
            "--git-path",
            "MERGE_HEAD",
            "--git-path",
            "CHERRY_PICK_HEAD",
            "--git-path",
            "REVERT_HEAD",
            "--git-path",
            "BISECT_LOG",
            "--git-path",
            "rebase-merge",
            "--git-path",
            "rebase-apply",
            "--git-path",
            "MERGE_MSG",
            "--git-path",
            "hooks",
            "--git-path",
            "FETCH_HEAD",
        ])
        .text()
        .await?;
    let lines: Vec<PathBuf> = out.lines().map(PathBuf::from).collect();
    if lines.len() < 9 {
        return Err(AppError::Command(
            "Could not resolve this repository's git directory".into(),
        ));
    }
    Ok(GitPaths {
        merge_head: lines[0].clone(),
        cherry_pick_head: lines[1].clone(),
        revert_head: lines[2].clone(),
        bisect_log: lines[3].clone(),
        rebase_merge: lines[4].clone(),
        rebase_apply: lines[5].clone(),
        merge_msg: lines[6].clone(),
        hooks: lines[7].clone(),
        fetch_head: lines[8].clone(),
    })
}

fn read_num(path: &Path) -> Option<usize> {
    std::fs::read_to_string(path).ok()?.trim().parse().ok()
}

fn read_line_file(path: &Path) -> Option<String> {
    let s = std::fs::read_to_string(path).ok()?;
    let t = s.trim();
    if t.is_empty() {
        None
    } else {
        Some(t.to_string())
    }
}

pub(crate) fn presence_from_disk(p: &GitPaths) -> OpPresence {
    let rebase_merge = p.rebase_merge.is_dir();
    let rebase_apply = p.rebase_apply.is_dir();
    let step = if rebase_merge {
        match (
            read_num(&p.rebase_merge.join("msgnum")),
            read_num(&p.rebase_merge.join("end")),
        ) {
            (Some(a), Some(b)) => Some((a, b)),
            _ => None,
        }
    } else if rebase_apply {
        match (
            read_num(&p.rebase_apply.join("next")),
            read_num(&p.rebase_apply.join("last")),
        ) {
            (Some(a), Some(b)) => Some((a, b)),
            _ => None,
        }
    } else {
        None
    };
    OpPresence {
        merge_head: p.merge_head.exists(),
        cherry_pick_head: p.cherry_pick_head.exists(),
        revert_head: p.revert_head.exists(),
        bisect_log: p.bisect_log.exists(),
        rebase_merge,
        rebase_apply,
        rebase_interactive: p.rebase_merge.join("interactive").exists(),
        rebase_applying: p.rebase_apply.join("applying").exists(),
        step,
        head_name: read_line_file(&p.rebase_merge.join("head-name"))
            .or_else(|| read_line_file(&p.rebase_apply.join("head-name"))),
        onto: read_line_file(&p.rebase_merge.join("onto")),
    }
}

/// The name a person would use for the commit a rebase replays onto, when a
/// ref points exactly at it: the rebased branch's upstream first (a
/// `pull --rebase` or Sync: "origin/main"), then any remote-tracking branch,
/// then any other local branch. `None` when only the id names it.
async fn onto_name(repo: &Path, head_name: Option<&str>, onto: &str) -> Option<String> {
    let branch = head_name.map(|h| h.trim_start_matches("refs/heads/"));
    if let Some(b) = branch {
        let upstream = GitCmd::at(repo)
            .args(["rev-parse", "--abbrev-ref", "--symbolic-full-name", &format!("{}@{{upstream}}", b)])
            .ok_text()
            .await
            .filter(|s| !s.is_empty());
        if let Some(up) = upstream {
            let at = GitCmd::at(repo)
                .args(["rev-parse", "--verify", "--quiet", &format!("{}^{{commit}}", up)])
                .ok_text()
                .await;
            if at.as_deref() == Some(onto) {
                return Some(up);
            }
        }
    }
    let refs = GitCmd::at(repo)
        .args(["for-each-ref", &format!("--points-at={}", onto), "--format=%(refname)", "refs/remotes", "refs/heads"])
        .ok_text()
        .await?;
    let names: Vec<&str> = refs
        .lines()
        .map(str::trim)
        .filter(|r| !r.is_empty() && !crate::git_history::is_remote_head(r))
        .collect();
    names
        .iter()
        .find(|r| r.starts_with("refs/remotes/"))
        .or_else(|| names.iter().find(|r| r.strip_prefix("refs/heads/").is_some_and(|n| Some(n) != branch)))
        .map(|r| r.trim_start_matches("refs/remotes/").trim_start_matches("refs/heads/").to_string())
}

/// What git will actually sign and stamp on the next commit, plus how that
/// compares with the folder's profile.
async fn read_identity(repo: &Path, hooks: &Path) -> RepoIdentity {
    let ident = GitCmd::at(repo)
        .args(["var", "GIT_AUTHOR_IDENT"])
        .ok_text()
        .await
        .unwrap_or_default();
    // "Name <email> 1758… +0530"
    let (name, email) = match (ident.rfind(" <"), ident.rfind('>')) {
        (Some(a), Some(b)) if b > a => (
            ident[..a].trim().to_string(),
            ident[a + 2..b].trim().to_string(),
        ),
        _ => (String::new(), String::new()),
    };

    // Scope matters: a repo-local user.email silently beats the profile's
    // includeIf, so the UI has to be able to say *where* the value came from.
    let scoped = GitCmd::at(repo)
        .args([
            "config",
            "--show-scope",
            "--show-origin",
            "--get",
            "user.email",
        ])
        .ok_text()
        .await
        .unwrap_or_default();
    let mut parts = scoped.split('\t');
    let email_scope = parts.next().unwrap_or("").trim().to_string();
    let email_origin = parts
        .next()
        .map(|s| s.trim().trim_start_matches("file:").to_string())
        .filter(|s| !s.is_empty());

    let signing_on = GitCmd::at(repo)
        .args(["config", "--bool", "--get", "commit.gpgsign"])
        .ok_text()
        .await
        .map(|v| v == "true")
        .unwrap_or(false);
    let signing_key = GitCmd::at(repo)
        .args(["config", "--get", "user.signingkey"])
        .ok_text()
        .await
        .filter(|s| !s.is_empty());

    let repo_str = crate::paths::norm(&repo.to_string_lossy());
    let store = profiles::load_profiles().unwrap_or_else(|_| profiles::ProfileStore::new());
    // By folder first; else by the include file git actually read the email
    // from, which is how a remote rule's clone outside every folder is known.
    let profile = crate::commit_audit::owning_profile(&repo_str, &store.profiles)
        .or_else(|| email_origin.as_deref().and_then(|o| profiles::profile_for_include_origin(o, &store.profiles)));

    let matches_profile = match profile {
        Some(p) => p.git_email.trim().eq_ignore_ascii_case(email.trim()),
        None => true, // no profile claims this folder: nothing to disagree with
    };

    RepoIdentity {
        name,
        email,
        email_scope: if email_scope.is_empty() {
            "unset".into()
        } else {
            email_scope
        },
        email_origin,
        profile_id: profile.map(|p| p.id.clone()),
        profile_name: profile.map(|p| p.name.clone()),
        profile_email: profile.map(|p| p.git_email.clone()),
        matches_profile,
        signing_on,
        signing_key,
        guard: crate::commit_audit::guard_state_in(hooks),
        guard_email: crate::commit_audit::guard_email_in(hooks),
    }
}

/// Seconds since the last fetch, from FETCH_HEAD's mtime.
fn seconds_since(path: &Path) -> Option<u64> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?;
    modified.elapsed().ok().map(|d| d.as_secs())
}

/// Whether git refused a status because of a submodule whose download was
/// interrupted: the status inside it failed, or its `.git` file names no
/// repository. Git 2.56 words the second "gitfile does not point to a valid
/// repository"; before, it said "not a git repository". A submodule folder
/// with a `.git` folder git does not recognise ("not recognized as a git
/// repository") is not one of these: its status gets git's own answer, as in
/// a terminal (hostile.sh).
fn submodule_refused_status(stderr: &str) -> bool {
    ["failed in submodule", "not a git repository", "gitfile does not point to a valid repository"].iter().any(|m| stderr.contains(m))
}

/// Everything the Changes page needs about one repository, in one call.
pub async fn repo_status(repo_path: &str) -> Result<RepoStatus, AppError> {
    repo_status_with(repo_path, true).await
}

/// The same reading without measuring push access (`push` is left empty):
/// for the per-submodule statuses behind the Changes tab's sections, which
/// show files and never push access — the coverage read measures that for
/// every submodule in one go. Measuring it here too cost eleven git runs per
/// submodule on every refresh.
pub async fn repo_status_lite(repo_path: &str) -> Result<RepoStatus, AppError> {
    repo_status_with(repo_path, false).await
}

async fn repo_status_with(repo_path: &str, measure_push: bool) -> Result<RepoStatus, AppError> {
    let repo = PathBuf::from(repo_path);
    if !repo.is_dir() {
        return Err(AppError::NotFound(format!(
            "{} no longer exists on disk",
            repo_path
        )));
    }
    // Reject anything that isn't a work tree before running six more commands.
    let inside = GitCmd::at(&repo)
        .args(["rev-parse", "--is-inside-work-tree"])
        .ok_text()
        .await;
    if inside.as_deref() != Some("true") {
        return Err(AppError::NotFound(format!(
            "{} is not a git repository",
            repo_path
        )));
    }

    let status_args = |inside: &'static str| ["status", "--porcelain=v2", "-z", "--branch", "--show-stash", "--untracked-files=all", inside];
    let mut status_out = GitCmd::at(&repo)
        // Don't fight the user's terminal for index.lock while polling.
        .top_flag("--no-optional-locks")
        .args(status_args("--ignore-submodules=none"))
        .timeout(READ_TIMEOUT)
        .run()
        .await?;
    // A submodule whose download was interrupted (a .git entry with no work
    // tree behind it) makes git refuse the whole status. The repository's own
    // status is still readable without looking inside the submodules — each
    // of those is measured on its own by the submodule list anyway.
    if !status_out.ok() && submodule_refused_status(&status_out.stderr) {
        status_out = GitCmd::at(&repo).top_flag("--no-optional-locks").args(status_args("--ignore-submodules=all")).timeout(READ_TIMEOUT).run().await?;
    }
    if !status_out.ok() {
        // With filter.lfs.required set and git-lfs gone, status itself fails
        // with a message that looks like a dropped connection. Say what it is.
        if let Some(msg) = crate::lfs::missing_lfs_message(&status_out.stderr) {
            return Err(AppError::Command(msg));
        }
        return Err(AppError::Command(format!(
            "git status failed: {}",
            status_out.stderr
        )));
    }
    let mut parsed = parse_porcelain_v2(&status_out.stdout);
    // Before git 2.35 the porcelain never names the stashes: counted here.
    if !status_names_stashes() {
        parsed.stash_count = GitCmd::at(&repo)
            .args(["stash", "list", "--format=%gd"])
            .ok_text()
            .await
            .map(|t| t.lines().filter(|l| !l.trim().is_empty()).count())
            .unwrap_or(0);
    }

    // Line counts come from diff, which status does not provide.
    let unstaged_stats = GitCmd::at(&repo)
        .args(["diff", "--numstat", "-z"])
        .run()
        .await
        .map(|o| parse_numstat(&o.stdout))
        .unwrap_or_default();
    let staged_stats = GitCmd::at(&repo)
        .args(["diff", "--cached", "--numstat", "-z"])
        .run()
        .await
        .map(|o| parse_numstat(&o.stdout))
        .unwrap_or_default();

    for e in parsed.entries.iter_mut() {
        // A gitlink is a pointer, not text. `git diff --numstat -- <sub>` still
        // reports "1 1 <path>" for a moved submodule, which would render as
        // "+1 −1" and read as if one line changed inside it.
        if e.is_submodule {
            continue;
        }
        if let Some((a, r, bin)) = unstaged_stats.get(&e.path) {
            e.unstaged_added = *a;
            e.unstaged_removed = *r;
            e.is_binary |= *bin;
        }
        if let Some((a, r, bin)) = staged_stats.get(&e.path) {
            e.staged_added = *a;
            e.staged_removed = *r;
            e.is_binary |= *bin;
        }
    }

    let paths = git_paths(&repo).await?;
    let mut presence = presence_from_disk(&paths);
    let onto_oid = presence.onto.clone().filter(|o| is_full_oid(o));
    // git stores the rebase base as a full id; a person knows it by name.
    if let Some(onto) = presence.onto.clone().filter(|o| is_full_oid(o)) {
        if let Some(name) = onto_name(&repo, presence.head_name.as_deref(), &onto).await {
            presence.onto = Some(name);
        }
    }
    let mut operation = parse_in_progress(&presence);
    if let Some(op) = operation.as_mut() {
        op.sides = Some(sides_for(&op.kind, parsed.branch.as_deref(), parsed.upstream.as_deref(), presence.onto.as_deref()));
    }
    // A rebase the superproject's update runs inside this submodule: "theirs"
    // is the commit upstream's superproject records for it, so it is named
    // that way — "origin/main's A (9f8e7d6)" — rather than by a bare id.
    // Boxed: this future sits inside almost every operation's, and an inline
    // copy of the summary's state machine pushed worker threads past their
    // 2 MiB stacks.
    let sync = Box::pin(crate::sync::summary_for(&repo)).await;
    if let (Some(op), Some(sy)) = (operation.as_mut(), sync.as_ref()) {
        if !sy.is_root && op.kind.starts_with("rebase") {
            if let (Some(sub), Some(target), Some(onto)) = (sy.sub_path.as_deref(), sy.sub_target.as_deref(), onto_oid.as_deref()) {
                if onto == target {
                    if let Some(sides) = op.sides.as_mut() {
                        sides.theirs = format!("{}'s {} ({})", sy.upstream, sub, short_oid(target));
                    }
                }
            }
        }
    }
    let merge_message = if paths.merge_head.exists() {
        std::fs::read_to_string(&paths.merge_msg)
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    } else {
        None
    };

    let identity = read_identity(&repo, &paths.hooks).await;
    let push = if measure_push {
        Box::pin(crate::push_guard::push_state(&repo, &paths.hooks, identity.profile_id.as_deref())).await
    } else {
        crate::push_guard::PushState::default()
    };

    // Amending a published commit would require a force-push, which this app
    // never does — so the UI must know before offering the checkbox.
    let head_subject = GitCmd::at(&repo)
        .args(["log", "-1", "--format=%s"])
        .ok_text()
        .await;
    let published = GitCmd::at(&repo)
        .args([
            "for-each-ref",
            "--contains=HEAD",
            "--format=%(refname)",
            "refs/remotes",
        ])
        .ok_text()
        .await
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let can_amend = !parsed.unborn && head_subject.is_some() && !published && operation.is_none();

    // "There are submodules" — a `.gitmodules` file, a gitlink row in the
    // status, or (a clean, populated gitlink nobody mapped) any gitlink in the
    // index. The UI asks for submodule statuses exactly when this is true, and
    // a populated-but-unmapped submodule must get its section too.
    let has_submodules = repo.join(".gitmodules").exists()
        || parsed.entries.iter().any(|e| e.is_submodule)
        || crate::submodules::has_gitlinks(&repo).await;
    let uses_lfs = crate::lfs::repo_uses_lfs(&repo).await;

    let staged_count = parsed.entries.iter().filter(|e| e.kind == "tracked" && e.is_staged()).count();
    let unstaged_count = parsed
        .entries
        .iter()
        .filter(|e| e.kind == "tracked" && e.is_unstaged())
        .count();
    let untracked_count = parsed.entries.iter().filter(|e| e.kind == "untracked").count();
    let conflicted_count = parsed.entries.iter().filter(|e| e.kind == "conflicted").count();
    let submodule_dirty_count = parsed
        .entries
        .iter()
        .filter(|e| e.is_submodule && (e.sub_commit_changed || e.sub_tracked_changes || e.sub_untracked))
        .count();

    // Conflicts with nothing in progress came from re-applying a stash. It was
    // a rebase's autostash exactly when the newest entry is the one git stored
    // for it (`autostash`, no prefix); an older leftover elsewhere in the list
    // says nothing about these conflicts.
    let conflict_source = if conflicted_count > 0 && operation.is_none() {
        Some(if crate::sync::autostash_on_top(&repo).await { "autostash".to_string() } else { "stash".to_string() })
    } else {
        None
    };

    let name = crate::paths::base_name(repo_path);

    // A conflicted submodule pointer, in the person's words: which commit
    // "Keep mine" and "Take theirs" record — a rebase swaps git's sides.
    let op_kind = operation.as_ref().map(|o| o.kind.clone());
    let mut entries = parsed.entries;
    for e in entries.iter_mut().filter(|e| e.kind == "conflicted" && e.stage_modes.iter().any(|m| m == "160000")) {
        let pick = |side: crate::tree::Side| {
            let i = if crate::tree::side_flag(op_kind.as_deref(), side) == "--ours" { 1 } else { 2 };
            (e.stage_modes.get(i).map(String::as_str) == Some("160000")).then(|| e.stage_oids.get(i).cloned()).flatten()
        };
        let (mine, theirs) = (pick(crate::tree::Side::Mine), pick(crate::tree::Side::Theirs));
        e.pointer_mine = mine;
        e.pointer_theirs = theirs;
    }

    Ok(RepoStatus {
        path: crate::paths::norm(repo_path),
        name,
        branch: parsed.branch.clone(),
        detached: parsed.detached,
        unborn: parsed.unborn,
        head_oid: parsed.head_oid.clone(),
        upstream: parsed.upstream.clone(),
        ahead: parsed.ahead,
        behind: parsed.behind,
        last_fetch_secs: seconds_since(&paths.fetch_head),
        entries,
        staged_count,
        unstaged_count,
        untracked_count,
        conflicted_count,
        submodule_dirty_count,
        untracked_truncated: parsed.untracked_truncated,
        stash_count: parsed.stash_count,
        operation,
        identity,
        push,
        can_amend,
        head_subject,
        merge_message,
        has_submodules,
        uses_lfs,
        sync,
        conflict_source,
    })
}

pub(crate) fn owning_profile_id(repo_path: &str) -> Option<String> {
    let store = profiles::load_profiles().ok()?;
    let repo = crate::paths::norm(repo_path);
    crate::commit_audit::owning_profile(&repo, &store.profiles).map(|p| p.id.clone())
}

/// The profile that applies to this repository: by folder, else the one whose
/// include file git read `user.email` from (a remote rule's clone).
pub(crate) async fn profile_for_repo(repo_path: &str) -> Option<profiles::Profile> {
    let store = profiles::load_profiles().ok()?;
    let repo = crate::paths::norm(repo_path);
    if let Some(p) = crate::commit_audit::owning_profile(&repo, &store.profiles) {
        return Some(p.clone());
    }
    let origin = GitCmd::at(repo_path)
        .args(["config", "--show-origin", "--get", "user.email"])
        .ok_text()
        .await?;
    let file = origin.split('\t').next()?.trim().trim_start_matches("file:");
    profiles::profile_for_include_origin(file, &store.profiles).cloned()
}

/// Push state on its own, for the toggle — resolves the hooks directory the
/// same way `repo_status` does.
pub async fn push_state_for(repo_path: &str) -> Result<crate::push_guard::PushState, AppError> {
    let repo = PathBuf::from(repo_path);
    let paths = git_paths(&repo).await?;
    let profile_id = profile_for_repo(repo_path).await.map(|p| p.id);
    Ok(Box::pin(crate::push_guard::push_state(&repo, &paths.hooks, profile_id.as_deref())).await)
}

pub async fn repair_push_block_for(repo_path: &str) -> Result<crate::push_guard::PushState, AppError> {
    let paths = git_paths(&PathBuf::from(repo_path)).await?;
    crate::push_guard::repair(repo_path, &paths.hooks, owning_profile_id(repo_path).as_deref()).await
}

/// A diff rendered for the UI. Capped, because a 40 MB generated file would
/// otherwise be shipped through the IPC bridge and into the DOM.
#[derive(Debug, Serialize, Clone)]
pub struct FileDiff {
    pub path: String,
    pub staged: bool,
    pub lines: Vec<DiffLine>,
    pub is_binary: bool,
    pub truncated: bool,
    pub total_lines: usize,
    pub added: usize,
    pub removed: usize,
    /// Set when there is simply nothing to show (e.g. a staged-only file
    /// requested on the unstaged side).
    pub empty_reason: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct DiffLine {
    /// "hunk" | "add" | "del" | "context" | "meta"
    pub kind: String,
    pub text: String,
}

const MAX_DIFF_LINES: usize = 3000;
const MAX_DIFF_BYTES: usize = 400 * 1024;

fn classify_diff_line(line: &str) -> Option<&'static str> {
    if line.starts_with("@@") {
        Some("hunk")
    } else if line.starts_with("+++") || line.starts_with("---") {
        Some("meta")
    } else if line.starts_with('+') {
        Some("add")
    } else if line.starts_with('-') {
        Some("del")
    } else if line.starts_with("diff --git")
        || line.starts_with("index ")
        || line.starts_with("new file")
        || line.starts_with("deleted file")
        || line.starts_with("old mode")
        || line.starts_with("new mode")
        || line.starts_with("similarity index")
        || line.starts_with("rename from")
        || line.starts_with("rename to")
        || line.starts_with("Binary files")
        || line.starts_with('\\')
    {
        Some("meta")
    } else {
        Some("context")
    }
}

/// Render one file's diff. `staged` selects the index-vs-HEAD side; untracked
/// files are diffed against /dev/null so a new file still shows its contents.
pub async fn file_diff(repo_path: &str, path: &str, staged: bool, untracked: bool) -> Result<FileDiff, AppError> {
    let repo = PathBuf::from(repo_path);
    let full = repo.join(path);

    let out = if untracked {
        // --no-index exits 1 when the files differ, which is the normal case.
        GitCmd::at(&repo)
            .args([
                "diff",
                "--no-color",
                "--no-index",
                "--",
                "/dev/null",
                &full.to_string_lossy(),
            ])
            .run()
            .await?
    } else {
        // --ignore-submodules=none is required or `git diff -- <submodule>`
        // prints nothing at all, and the panel then claims the submodule has no
        // changes while it may hold thousands.
        let mut cmd = GitCmd::at(&repo).args(["diff", "--no-color", "--ignore-submodules=none"]);
        if staged {
            cmd = cmd.arg("--cached");
        }
        // The path is the repository's text (a file or submodule may be
        // named `--cached` or `*`): `:(literal)`, as the History and stash
        // diffs pass theirs, so it matches only itself. An inherited
        // `GIT_LITERAL_PATHSPECS=1` would take the magic as part of the name.
        let literal = format!(":(literal){}", path);
        cmd.env("GIT_LITERAL_PATHSPECS", "0").args(["--", &literal]).run().await?
    };

    if !out.ok() && out.stdout.is_empty() && !out.stderr.is_empty() {
        return Err(AppError::Command(format!("git diff failed: {}", out.stderr)));
    }

    let empty = if staged { "Nothing staged for this file." } else { "No unstaged changes for this file." };
    Ok(render_diff(out.stdout, path, staged, empty))
}

/// Turn raw `git diff` bytes into the panel's line list, capped and classified.
pub fn render_diff(raw: Vec<u8>, path: &str, staged: bool, empty_reason: &str) -> FileDiff {
    let is_binary = raw.contains(&0)
        || String::from_utf8_lossy(&raw[..raw.len().min(4096)]).contains("Binary files ");
    if is_binary {
        return FileDiff {
            path: path.to_string(),
            staged,
            lines: Vec::new(),
            is_binary: true,
            truncated: false,
            total_lines: 0,
            added: 0,
            removed: 0,
            empty_reason: Some("Binary file — no text diff to show.".into()),
        };
    }

    let too_big = raw.len() > MAX_DIFF_BYTES;
    let text = String::from_utf8_lossy(&raw[..raw.len().min(MAX_DIFF_BYTES)]);
    let all: Vec<&str> = text.lines().collect();
    // "first N of M": M is the whole diff's line count, even when the cut
    // happened on bytes before the line cap was reached.
    let total_lines = if too_big { count_lines(&raw) } else { all.len() };
    let truncated = too_big || total_lines > MAX_DIFF_LINES;
    let shown = all.iter().take(MAX_DIFF_LINES);

    let mut lines = Vec::new();
    let mut added = 0usize;
    let mut removed = 0usize;
    for l in shown {
        let kind = classify_diff_line(l).unwrap_or("context");
        if kind == "add" {
            added += 1;
        } else if kind == "del" {
            removed += 1;
        }
        lines.push(DiffLine {
            kind: kind.to_string(),
            text: (*l).to_string(),
        });
    }

    FileDiff {
        path: path.to_string(),
        staged,
        lines,
        is_binary: false,
        truncated,
        total_lines,
        added,
        removed,
        empty_reason: if lines_is_empty(total_lines) { Some(empty_reason.to_string()) } else { None },
    }
}

fn lines_is_empty(total: usize) -> bool {
    total == 0
}

/// Lines in a byte buffer, the way `str::lines` would count them: one per
/// newline, plus the last line when it has no newline of its own.
fn count_lines(raw: &[u8]) -> usize {
    let newlines = raw.iter().filter(|b| **b == b'\n').count();
    match raw.last() {
        None => 0,
        Some(b'\n') => newlines,
        Some(_) => newlines + 1,
    }
}

fn guard_rev(rev: &str) -> Result<(), AppError> {
    if rev.is_empty() || rev.starts_with('-') || rev.chars().any(|c| c.is_whitespace() || c == '\0') {
        return Err(AppError::Command(format!("not a valid revision: {:?}", rev)));
    }
    Ok(())
}

/// The diff of one path between two revisions.
pub async fn rev_diff(repo_path: &str, from: &str, to: &str, path: &str) -> Result<FileDiff, AppError> {
    guard_rev(from)?;
    guard_rev(to)?;
    let literal = format!(":(literal){}", path);
    let out = GitCmd::at(repo_path)
        .args(["diff", "--no-color", "--no-ext-diff", "--ignore-submodules=none", from, to, "--", &literal])
        .run()
        .await?;
    if !out.ok() && out.stdout.is_empty() && !out.stderr.is_empty() {
        return Err(AppError::Command(format!("git diff failed: {}", out.stderr.trim())));
    }
    Ok(render_diff(out.stdout, path, false, "No changes to this file between those commits."))
}

/// What one commit did to one file: the first-parent diff (also for merges,
/// where `git show` would give an often-empty combined diff); a root commit
/// is shown against nothing.
pub async fn commit_file_diff(repo_path: &str, sha: &str, path: &str) -> Result<FileDiff, AppError> {
    guard_rev(sha)?;
    let parents = GitCmd::at(repo_path)
        .args(["rev-list", "--parents", "-n1", sha])
        .text()
        .await?;
    let has_parent = parents.split_whitespace().count() > 1;
    if has_parent {
        return rev_diff(repo_path, &format!("{}^1", sha), sha, path).await;
    }
    let literal = format!(":(literal){}", path);
    let out = GitCmd::at(repo_path)
        .args(["show", "--no-color", "--no-ext-diff", "--format=", sha, "--", &literal])
        .run()
        .await?;
    if !out.ok() && out.stdout.is_empty() && !out.stderr.is_empty() {
        return Err(AppError::Command(format!("git show failed: {}", out.stderr.trim())));
    }
    Ok(render_diff(out.stdout, path, false, "This commit did not change this file."))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same interrupted download, as git 2.52 and git 2.56 refuse its
    /// status; a `.git` folder git does not recognise keeps git's own answer.
    #[test]
    fn a_submodule_leading_nowhere_is_recognised_in_every_wording() {
        for said in [
            "fatal: not a git repository: sub/../.git/modules/victim",
            "fatal: gitfile does not point to a valid repository: sub/.git",
            "fatal: 'git status --porcelain=2' failed in submodule sub",
        ] {
            assert!(submodule_refused_status(said), "{}", said);
        }
        assert!(!submodule_refused_status("fatal: 'sub/.git' not recognized as a git repository"));
        assert!(!submodule_refused_status("fatal: unable to read tree 0123456789abcdef"));
        assert!(!submodule_refused_status(""));
    }

    fn z(parts: &[&str]) -> Vec<u8> {
        let mut out = Vec::new();
        for p in parts {
            out.extend_from_slice(p.as_bytes());
            out.push(0);
        }
        out
    }

    #[test]
    fn clean_repo_gives_headers_and_no_entries() {
        let data = z(&[
            "# branch.oid 6664656d527e644b0662abc9bdc47273d70e7fce",
            "# branch.head FixesV1",
            "# branch.upstream origin/FixesV1",
            "# branch.ab +2 -3",
        ]);
        let st = parse_porcelain_v2(&data);
        assert_eq!(st.branch.as_deref(), Some("FixesV1"));
        assert_eq!(st.upstream.as_deref(), Some("origin/FixesV1"));
        assert_eq!((st.ahead, st.behind), (2, 3));
        assert!(st.entries.is_empty());
        assert!(!st.detached && !st.unborn);
    }

    #[test]
    fn unborn_and_detached_heads_are_flagged() {
        let st = parse_porcelain_v2(&z(&["# branch.oid (initial)", "# branch.head (detached)"]));
        assert!(st.unborn);
        assert!(st.detached);
        assert!(st.branch.is_none());
        assert!(st.head_oid.is_none());
    }

    #[test]
    fn missing_upstream_headers_are_not_invented() {
        let st = parse_porcelain_v2(&z(&["# branch.oid abc", "# branch.head main"]));
        assert!(st.upstream.is_none());
        assert_eq!((st.ahead, st.behind), (0, 0));
    }

    #[test]
    fn ordinary_records_split_staged_from_unstaged() {
        let st = parse_porcelain_v2(&z(&[
            "1 .M N... 100644 100644 100644 aaa bbb src/app.ts",
            "1 M. N... 100644 100644 100644 aaa bbb src/new.ts",
            "1 MM N... 100644 100644 100644 aaa bbb src/both.ts",
            "1 D. N... 100644 000000 000000 aaa bbb gone.txt",
        ]));
        assert_eq!(st.entries.len(), 4);
        assert_eq!((st.entries[0].staged.as_str(), st.entries[0].unstaged.as_str()), (".", "M"));
        assert!(!st.entries[0].is_staged() && st.entries[0].is_unstaged());
        assert!(st.entries[1].is_staged() && !st.entries[1].is_unstaged());
        assert!(st.entries[2].is_staged() && st.entries[2].is_unstaged());
        assert_eq!(st.entries[3].staged, "D");
    }

    #[test]
    fn rename_original_path_is_a_separate_chunk_and_does_not_shift_later_entries() {
        // The one framing trap in porcelain v2 -z.
        let st = parse_porcelain_v2(&z(&[
            "2 R. N... 100644 100644 100644 aaa bbb R100 new/path.ts",
            "old/path.ts",
            "? untracked.txt",
            "1 .M N... 100644 100644 100644 aaa bbb after.ts",
        ]));
        assert_eq!(st.entries.len(), 3, "the original path must not become an entry");
        assert_eq!(st.entries[0].path, "new/path.ts");
        assert_eq!(st.entries[0].orig_path.as_deref(), Some("old/path.ts"));
        assert_eq!(st.entries[0].rename_score, Some(100));
        assert_eq!(st.entries[0].staged, "R");
        // Everything after the rename still lands correctly.
        assert_eq!(st.entries[1].path, "untracked.txt");
        assert_eq!(st.entries[1].kind, "untracked");
        assert_eq!(st.entries[2].path, "after.ts");
    }

    #[test]
    fn copy_records_carry_their_source_too() {
        let st = parse_porcelain_v2(&z(&[
            "2 C. N... 100644 100644 100644 aaa bbb C75 copy.ts",
            "origin.ts",
        ]));
        assert_eq!(st.entries[0].staged, "C");
        assert_eq!(st.entries[0].rename_score, Some(75));
        assert_eq!(st.entries[0].orig_path.as_deref(), Some("origin.ts"));
    }

    #[test]
    fn every_unmerged_state_gets_plain_words() {
        let st = parse_porcelain_v2(&z(&[
            "u UU N... 100644 100644 100644 100644 a b c both.txt",
            "u DD N... 100644 100644 100644 100644 a b c gone.txt",
            "u AU N... 100644 100644 100644 100644 a b c ours.txt",
            "u UD N... 100644 100644 100644 100644 a b c theirs.txt",
        ]));
        assert_eq!(st.entries.len(), 4);
        assert!(st.entries.iter().all(|e| e.kind == "conflicted"));
        assert_eq!(st.entries[0].conflict.as_deref(), Some("both modified"));
        assert_eq!(st.entries[1].conflict.as_deref(), Some("both deleted"));
        assert_eq!(st.entries[2].conflict.as_deref(), Some("added by us"));
        assert_eq!(st.entries[3].conflict.as_deref(), Some("deleted by them"));
        assert_eq!(classify_conflict("AA"), "both added");
        assert_eq!(classify_conflict("DU"), "deleted by us");
    }

    #[test]
    fn a_filename_containing_a_newline_stays_one_entry() {
        // Proves the -z framing end to end: without it this would parse as two.
        let st = parse_porcelain_v2(&z(&["? weird\nname.txt", "? plain.txt"]));
        assert_eq!(st.entries.len(), 2);
        assert_eq!(st.entries[0].path, "weird\nname.txt");
        assert_eq!(st.entries[1].path, "plain.txt");
    }

    #[test]
    fn filenames_with_spaces_and_separators_survive() {
        let st = parse_porcelain_v2(&z(&[
            "1 .M N... 100644 100644 100644 aaa bbb my docs/a file.md",
            "? ssh setup.md",
            "1 .M N... 100644 100644 100644 aaa bbb tab\there.txt",
        ]));
        assert_eq!(st.entries[0].path, "my docs/a file.md");
        assert_eq!(st.entries[1].path, "ssh setup.md");
        assert_eq!(st.entries[2].path, "tab\there.txt");
    }

    #[test]
    fn submodule_dirtiness_is_broken_out() {
        let st = parse_porcelain_v2(&z(&[
            "1 .M S.M. 160000 160000 160000 aaa bbb vendor/lib",
            "1 .M SC.. 160000 160000 160000 aaa bbb vendor/moved",
            "1 .M S..U 160000 160000 160000 aaa bbb vendor/untracked",
            "1 .M N... 100644 100644 100644 aaa bbb normal.txt",
        ]));
        assert!(st.entries[0].is_submodule && st.entries[0].sub_tracked_changes);
        assert!(!st.entries[0].sub_commit_changed);
        assert!(st.entries[1].sub_commit_changed);
        assert!(st.entries[2].sub_untracked);
        assert!(!st.entries[3].is_submodule);
    }

    #[test]
    fn stash_header_is_read_and_defaults_to_zero() {
        assert_eq!(parse_porcelain_v2(&z(&["# stash 4"])).stash_count, 4);
        // Which git names the stashes in its porcelain (2.35 on).
        assert_eq!(git_version_at_least("git version 2.34.1", 2, 35), Some(false));
        assert_eq!(git_version_at_least("git version 2.35.0", 2, 35), Some(true));
        assert_eq!(git_version_at_least("git version 2.45.2.windows.1", 2, 35), Some(true));
        assert_eq!(git_version_at_least("git version 2.39.5 (Apple Git-154)", 2, 40), Some(false));
        assert_eq!(git_version_at_least("git version 3.0.0", 2, 35), Some(true));
        assert_eq!(git_version_at_least("not git at all", 2, 35), None);
        assert_eq!(parse_porcelain_v2(&z(&["# branch.head main"])).stash_count, 0);
    }

    #[test]
    fn unknown_headers_and_garbage_records_never_abort_the_parse() {
        let st = parse_porcelain_v2(&z(&[
            "# branch.head main",
            "# some.future.header value",
            "1 short",
            "!! ignored.txt",
            "",
            "? real.txt",
        ]));
        assert_eq!(st.branch.as_deref(), Some("main"));
        assert_eq!(st.entries.len(), 1);
        assert_eq!(st.entries[0].path, "real.txt");
    }

    #[test]
    fn conflict_markers_are_split_into_sides_and_counted() {
        let text = "a\n<<<<<<< HEAD\nmine 1\nmine 2\n||||||| base\nold\n=======\ntheirs 1\n>>>>>>> origin/main\nb\n<<<<<<< HEAD\nm\n=======\nt\n>>>>>>> theirs\n";
        let (hunks, markers, truncated) = parse_conflict_markers(text, 7);
        assert_eq!(markers, 2);
        assert!(!truncated);
        assert_eq!(hunks.len(), 2);
        assert_eq!(hunks[0].line, 2);
        assert_eq!(hunks[0].mine, vec!["mine 1", "mine 2"]);
        assert_eq!(hunks[0].base, vec!["old"]);
        assert_eq!(hunks[0].theirs, vec!["theirs 1"]);
        assert_eq!(hunks[1].mine, vec!["m"]);
        assert!(hunks[1].base.is_empty());
        assert_eq!(hunks[1].theirs, vec!["t"]);
        // A separator inside normal text is not a marker: it needs exactly seven.
        let (hunks, markers, _) = parse_conflict_markers("========\nplain\n<<<<<<<<\n", 7);
        assert_eq!(markers, 0);
        assert!(hunks.is_empty());
        // Half-edited: an unclosed hunk is still shown.
        let (hunks, markers, _) = parse_conflict_markers("<<<<<<< HEAD\nx\n=======\ny\n", 7);
        assert_eq!(markers, 1);
        assert_eq!(hunks[0].theirs, vec!["y"]);
        // An unclosed hunk followed by another keeps both; an orphan close counts.
        let (hunks, markers, _) = parse_conflict_markers("<<<<<<< HEAD\nx\n=======\ny\n<<<<<<< HEAD\nm\n=======\nt\n>>>>>>> b\n>>>>>>> stray\n", 7);
        assert_eq!(markers, 3);
        assert_eq!(hunks.len(), 2);
        assert_eq!(hunks[0].theirs, vec!["y"]);
        assert_eq!(hunks[1].mine, vec!["m"]);
        // The width follows the attribute; the guard in git_ops agrees line for line.
        let wide = "<<<<<<<<<< HEAD\na\n==========\nb\n>>>>>>>>>> theirs\n";
        assert_eq!(parse_conflict_markers(wide, 10).1, 1);
        assert_eq!(parse_conflict_markers(wide, 7).1, 0);
        assert_eq!(crate::git_ops::conflict_marker_lines(wide, 10), vec![1]);
        // Hunks past the cap are counted once each, as the guard counts them.
        let many: String = (0..45).map(|i| format!("<<<<<<< HEAD\nm{i}\n=======\nt{i}\n>>>>>>> b\n")).collect();
        let (hunks, markers, truncated) = parse_conflict_markers(&many, 7);
        assert_eq!((hunks.len(), markers, truncated), (40, 45, true));
        assert_eq!(crate::git_ops::conflict_marker_lines(&many, 7).len(), 45);
        // A side line is clipped, never a whole minified file.
        let long = format!("<<<<<<< HEAD\n{}\n=======\nb\n>>>>>>> t\n", "x".repeat(2000));
        assert_eq!(parse_conflict_markers(&long, 7).0[0].mine[0].chars().count(), 501);
    }

    #[test]
    fn untracked_files_are_capped_and_the_cap_is_reported() {
        let many: Vec<String> = (0..MAX_UNTRACKED + 5)
            .map(|i| format!("? file{}.txt", i))
            .collect();
        let refs: Vec<&str> = many.iter().map(|s| s.as_str()).collect();
        let st = parse_porcelain_v2(&z(&refs));
        assert_eq!(st.entries.len(), MAX_UNTRACKED);
        assert!(st.untracked_truncated);
    }

    #[test]
    fn numstat_reads_counts_renames_and_binaries() {
        let data = z(&["3\t1\tsrc/app.ts", "10\t0\t", "old.ts", "new.ts", "-\t-\tlogo.png"]);
        let map = parse_numstat(&data);
        assert_eq!(map.get("src/app.ts"), Some(&(Some(3), Some(1), false)));
        // A rename is keyed by its destination, matching status's path.
        assert_eq!(map.get("new.ts"), Some(&(Some(10), Some(0), false)));
        assert!(!map.contains_key("old.ts"));
        assert_eq!(map.get("logo.png"), Some(&(None, None, true)));
    }

    #[test]
    fn conflict_sides_are_named_in_the_users_words_and_swapped_for_a_rebase() {
        let m = sides_for("merge", Some("main"), Some("origin/main"), None);
        assert_eq!(m.mine, "main");
        assert_eq!(m.theirs, "the branch being merged in");
        // During a rebase "mine" is the commit being replayed, "theirs" the base.
        let r = sides_for("rebase", Some("main"), Some("origin/main"), Some("refs/remotes/origin/main"));
        assert_eq!(r.mine, "your commit being replayed");
        assert_eq!(r.theirs, "origin/main");
        // git writes the base as a full id: a known upstream name is preferred,
        // else the id is shortened — never shown whole.
        let oid = "a1e67a9f0b2c3d4e5f60718293a4b5c6d7e8f901";
        assert_eq!(sides_for("rebase", None, Some("origin/main"), Some(oid)).theirs, "origin/main");
        assert_eq!(sides_for("rebase", None, None, Some(oid)).theirs, "a1e67a9");
        assert_eq!(sides_for("rebase", None, None, None).theirs, "the base it is replayed onto");
        // A name resolved for the base wins over the upstream (a `git rebase develop`).
        assert_eq!(sides_for("rebase", Some("main"), Some("origin/main"), Some("develop")).theirs, "develop");
        let c = sides_for("cherry-pick", None, None, None);
        assert_eq!(c.mine, "your branch");
        assert_eq!(c.theirs, "the picked commit");
    }

    #[test]
    fn a_rendered_diff_reports_its_empty_reason_and_binaries() {
        let d = render_diff(Vec::new(), "a.txt", false, "nothing here");
        assert_eq!(d.empty_reason.as_deref(), Some("nothing here"));
        assert_eq!(d.total_lines, 0);
        let b = render_diff(b"Binary files a and b differ\n".to_vec(), "x.png", false, "n/a");
        assert!(b.is_binary);
        let t = render_diff(b"@@ -1 +1 @@\n-old\n+new\n".to_vec(), "a.txt", true, "n/a");
        assert_eq!((t.added, t.removed), (1, 1));
        assert!(t.empty_reason.is_none());
    }

    #[test]
    fn a_diff_cut_by_bytes_still_reports_the_whole_line_count() {
        // Long lines: the byte cap fires well before the line cap, and
        // "first N of M" must count M over the whole diff, not the kept prefix.
        let line = format!("+{}\n", "x".repeat(999));
        let n = MAX_DIFF_BYTES / line.len() + 50;
        let raw: Vec<u8> = line.repeat(n).into_bytes();
        let d = render_diff(raw, "big.txt", false, "n/a");
        assert!(d.truncated);
        assert_eq!(d.total_lines, n);
        assert!(d.lines.len() < d.total_lines, "{} shown of {}", d.lines.len(), d.total_lines);
        // Under the byte cap the count is the text's own.
        let small = render_diff(b"+a\n+b\n+c".to_vec(), "s.txt", false, "n/a");
        assert_eq!(small.total_lines, 3);
        assert_eq!(count_lines(b"a\nb\n"), 2);
        assert_eq!(count_lines(b"a\nb"), 2);
        assert_eq!(count_lines(b""), 0);
    }

    #[test]
    fn a_gitlink_conflict_keeps_its_three_stages() {
        let line = b"u UU S... 160000 160000 160000 160000 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb cccccccccccccccccccccccccccccccccccccccc staging\0";
        let st = parse_porcelain_v2(line);
        let e = &st.entries[0];
        assert!(e.is_submodule);
        assert_eq!(e.kind, "conflicted");
        assert_eq!(e.stage_modes, vec!["160000", "160000", "160000"]);
        assert_eq!(e.stage_oids[1], "b".repeat(40), "stage 2 is ours (upstream during a rebase)");
        assert_eq!(e.stage_oids[2], "c".repeat(40), "stage 3 is theirs (the commit being replayed)");
        // An ordinary tracked entry carries no stages, and serialises none.
        let plain = parse_porcelain_v2(b"1 .M N... 100644 100644 100644 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa file.txt\0");
        assert!(plain.entries[0].stage_oids.is_empty());
        assert!(!serde_json::to_string(&plain.entries[0]).unwrap().contains("stage_oids"));
    }

    #[test]
    fn in_progress_classification_names_the_right_abort_command() {
        let none = OpPresence::default();
        assert!(parse_in_progress(&none).is_none());

        let merge = OpPresence {
            merge_head: true,
            ..Default::default()
        };
        let op = parse_in_progress(&merge).unwrap();
        assert_eq!(op.kind, "merge");
        assert_eq!(op.abort_command, "git merge --abort");

        let rebase = OpPresence {
            rebase_merge: true,
            step: Some((3, 7)),
            head_name: Some("refs/heads/feature".into()),
            onto: Some("main".into()),
            ..Default::default()
        };
        let op = parse_in_progress(&rebase).unwrap();
        assert_eq!(op.kind, "rebase");
        assert_eq!(op.detail, "step 3 of 7, feature onto main");
        assert_eq!(op.abort_command, "git rebase --abort");
        // What git actually writes into rebase-merge/onto is the full id.
        let raw = OpPresence {
            rebase_merge: true,
            step: Some((1, 1)),
            head_name: Some("refs/heads/main".into()),
            onto: Some("a1e67a9f0b2c3d4e5f60718293a4b5c6d7e8f901".into()),
            ..Default::default()
        };
        assert_eq!(parse_in_progress(&raw).unwrap().detail, "step 1 of 1, main onto a1e67a9");

        let interactive = OpPresence {
            rebase_merge: true,
            rebase_interactive: true,
            ..Default::default()
        };
        assert_eq!(parse_in_progress(&interactive).unwrap().kind, "rebase-interactive");

        let am = OpPresence {
            rebase_apply: true,
            rebase_applying: true,
            ..Default::default()
        };
        let op = parse_in_progress(&am).unwrap();
        assert_eq!(op.kind, "am");
        assert_eq!(op.abort_command, "git am --abort");

        let cherry = OpPresence {
            cherry_pick_head: true,
            ..Default::default()
        };
        assert_eq!(
            parse_in_progress(&cherry).unwrap().abort_command,
            "git cherry-pick --abort"
        );

        let revert = OpPresence {
            revert_head: true,
            ..Default::default()
        };
        assert_eq!(parse_in_progress(&revert).unwrap().kind, "revert");

        let bisect = OpPresence {
            bisect_log: true,
            ..Default::default()
        };
        assert_eq!(parse_in_progress(&bisect).unwrap().abort_command, "git bisect reset");
    }

    #[test]
    fn a_merge_outranks_a_leftover_rebase_directory() {
        let both = OpPresence {
            merge_head: true,
            rebase_merge: true,
            ..Default::default()
        };
        assert_eq!(parse_in_progress(&both).unwrap().kind, "merge");
    }

    #[test]
    fn diff_lines_are_classified_for_colouring() {
        assert_eq!(classify_diff_line("@@ -1,3 +1,4 @@"), Some("hunk"));
        assert_eq!(classify_diff_line("+added"), Some("add"));
        assert_eq!(classify_diff_line("-removed"), Some("del"));
        assert_eq!(classify_diff_line(" context"), Some("context"));
        assert_eq!(classify_diff_line("diff --git a/x b/x"), Some("meta"));
        assert_eq!(classify_diff_line("--- a/x"), Some("meta"));
        assert_eq!(classify_diff_line("+++ b/x"), Some("meta"));
        assert_eq!(classify_diff_line("\\ No newline at end of file"), Some("meta"));
    }
}
