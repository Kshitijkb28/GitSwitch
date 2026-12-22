/**
 * Library checks that do not need a browser or the desktop app.
 * Paths are synthetic. Nothing here reads the machine's real folders.
 */
import { baseName, canonicalJoin, isWithin, normPath } from "./paths.ts";
import { formatWhen } from "./time.ts";

let failed = 0;

function eq(actual: unknown, expected: unknown, label: string): void {
  const got = JSON.stringify(actual);
  const want = JSON.stringify(expected);
  if (got !== want) {
    failed++;
    console.error(`FAIL ${label}\n  got  ${got}\n  want ${want}`);
  } else {
    console.log(`PASS ${label}`);
  }
}

eq(normPath("C:\\Users\\me\\Work\\"), "C:/Users/me/Work", "a Windows path is compared with forward slashes");
eq(normPath("/home/me/work/"), "/home/me/work", "a Unix path loses its trailing slash");
eq(baseName("C:\\Users\\me\\Work"), "Work", "the last component survives either separator");
eq(canonicalJoin("C:\\src\\app", "vendor\\lib"), "C:/src/app/vendor/lib", "a submodule path joins with one spelling");
eq(canonicalJoin("/src/app", ""), "/src/app", "no submodule path leaves the repository path");
eq(isWithin("C:\\src\\app\\repo", "C:/src/app"), true, "a Windows child is inside its parent");
eq(isWithin("C:/src/application", "C:/src/app"), false, "a shared prefix is not a child");
eq(isWithin("/dev/workshop/repo", "/dev/work"), false, "the same rule on Unix");
eq(isWithin("/dev/work/repo", "/dev/work/"), true, "a trailing slash on the parent still matches");

const now = new Date("2026-10-05T18:40:00");
eq(formatWhen("not-a-date", now), { text: "not-a-date", title: "not-a-date" }, "a value that is not a date is shown as given");
eq(formatWhen("", now), { text: "", title: "" }, "an empty stamp is left empty");
eq(
  formatWhen("2026-10-05T18:10:00", now),
  { text: "2026-10-05 18:10", title: "2026-10-05T18:10:00 · 30 min ago" },
  "a stamp without a zone is local, and the title says how long ago",
);

if (failed) {
  console.error(`${failed} failed`);
  throw new Error(`${failed} failed`);
}
console.log("frontend library tests passed");
