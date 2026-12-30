import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";

const mode = process.argv[2];
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" };
const git = (cwd, args) => {
  const result = spawnSync("git", ["--literal-pathspecs", ...args], {
    cwd, env, maxBuffer: 32 * 1024 * 1024, timeout: 30_000,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Git could not complete ${args[0]}; verify the repository and index before retrying.`);
  }
  return result.stdout;
};
const nul = (buffer) => {
  if (buffer.length === 0) return [];
  if (buffer.at(-1) !== 0) throw new Error("Incomplete Git path list.");
  return decoder.decode(buffer.subarray(0, -1)).split("\0");
};

function plan(root) {
  const records = nul(git(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-ahead-behind"]));
  const changes = [];
  for (let i = 0; i < records.length; i++) {
    const entry = records[i];
    if (entry.length < 4 || entry[2] !== " ") throw new Error("Unexpected Git status record.");
    const [index, worktree] = entry;
    const untracked = index === "?" && worktree === "?";
    const unmerged = ["DD", "AU", "UD", "UA", "DU", "AA", "UU"].includes(index + worktree);
    const original_path = /[RC]/.test(index + worktree) ? records[++i] : null;
    if (original_path === undefined) throw new Error("Incomplete rename record.");
    changes.push({
      path: entry.slice(3), original_path, index, worktree, untracked, unmerged,
      partially_staged: !untracked && !unmerged && index !== " " && worktree !== " ",
    });
  }
  return {
    status: "planned",
    commits_made: 0,
    changes,
    message: "Read-only inventory. Group by intent, not directories; keep fixes with their tests.",
  };
}

const patterns = [
  ["AWS access key", /AKIA[0-9A-Z]{16}/],
  ["GitHub token", /gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{30,}/],
  ["Stripe secret key", /sk_(?:live|test)_[A-Za-z0-9]{24,}/],
  ["API key assignment", /\bapi[_-]?key["']?\s*[:=]\s*["']?[A-Za-z0-9_-]{16,}/i],
  ["Password assignment", /\bpassword["']?\s*[:=]\s*["']?[A-Za-z0-9!@#$%^&*()_+\-=]{8,}/i],
  ["Private key", /-----BEGIN (?:(?:RSA|EC|OPENSSH|DSA|PGP) )?PRIVATE KEY(?: BLOCK)?-----/],
  ["Bearer token", /\bbearer\s+[A-Za-z0-9._-]{20,}/i],
  ["Connection string credentials", /(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql):\/\/[^\s:/]+:[^\s@]+@/i],
];
const suspiciousPath = /(^|\/)(?:\.env(?:\.[^/]+)?|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]+\.(?:pem|key|keystore))$/i;
const exampleEnv = /(^|\/)\.env(?:\.[^/]+)?\.(?:example|sample|template)$/i;
const staged = ["diff", "--cached", "--no-renames", "--no-ext-diff", "--no-textconv", "--ignore-submodules=none"];
const snapshot = (root) => createHash("sha256")
  .update(git(root, [...staged, "--raw", "--no-abbrev", "-z"]))
  .digest("hex");

function scan(root) {
  const before = snapshot(root);
  if (git(root, ["ls-files", "--unmerged", "-z"]).length > 0) {
    throw new Error("Resolve unmerged paths before scanning the index.");
  }
  const paths = nul(git(root, [...staged, "--name-only", "--diff-filter=ACMT", "-z"]));
  const findings = [];
  const skipped = [];
  for (const file of paths) {
    if (suspiciousPath.test(file) && !exampleEnv.test(file)) {
      findings.push({ file, line: null, pattern: "Sensitive filename" });
    }
    const patch = git(root, [...staged, "--no-color", "--no-relative", "--unified=0", "--submodule=short", "--", file]);
    let nextLine = null;
    let unscanned = null;
    for (const line of patch.toString("utf8").split("\n")) {
      if (line.startsWith("diff --git ")) nextLine = null;
      const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (hunk) {
        nextLine = Number(hunk[1]);
      } else if (nextLine === null) {
        if (line.startsWith("Binary files ") || line === "GIT binary patch") unscanned = "binary";
        if (/^(?:(?:new file|new|old) mode 160000|index .* 160000)$/.test(line)) unscanned = "submodule";
      } else if (line[0] === "+") {
        for (const [pattern, regex] of patterns) {
          if (regex.test(line.slice(1))) findings.push({ file, line: nextLine, pattern });
        }
        nextLine++;
      } else if (line[0] === " ") {
        nextLine++;
      }
    }
    if (unscanned) skipped.push({ file, reason: unscanned });
  }
  if (before !== snapshot(root)) throw new Error("The staged diff changed during scanning; rerun the check.");
  const status = findings.length ? "found"
    : skipped.length ? "review_required"
    : paths.length ? "clean" : "no_content_to_scan";
  if (findings.length || skipped.length) process.exitCode = 1;
  return { status, scope: "staged", snapshot: before, findings, skipped, paths_checked: paths.length };
}

try {
  if (!["plan", "scan"].includes(mode) || process.argv.length !== 3) {
    throw new Error("Expected plan or scan without additional arguments.");
  }
  const root = decoder.decode(git(process.cwd(), ["rev-parse", "--show-toplevel"])).replace(/\n$/, "");
  const result = mode === "plan" ? plan(root) : scan(root);
  console.log(JSON.stringify(result));
} catch (error) {
  console.log(JSON.stringify({ status: "error", message: error.message }));
  process.exitCode = 1;
}
