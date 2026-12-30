import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scripts = fileURLToPath(new URL("../scripts/", import.meta.url));
const setup = (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "smart-git-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const write = (path, data) => {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  };
  git("init", "-q", "--template=");
  git("config", "user.name", "Test fixture");
  git("config", "user.email", "fixture@example.invalid");
  git("config", "commit.gpgsign", "false");
  const run = (script, directory = cwd, ...args) => {
    const result = spawnSync("bash", [join(scripts, script + ".sh"), ...args], {
      cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 10_000,
    });
    assert.ifError(result.error);
    return { ...result, json: JSON.parse(result.stdout) };
  };
  return { cwd, git, write, run };
};

test("noninteractive plan preserves the index and history, including a partial stage", (t) => {
  const { cwd, git, write, run } = setup(t);
  write("src/auth demo.txt", "before\n");
  write("tests/auth.test.txt", "before\n");
  git("add", "--", "src", "tests");
  git("commit", "-qm", "test: create fixture");
  write("src/auth demo.txt", "staged\n");
  git("add", "--", "src/auth demo.txt");
  write("src/auth demo.txt", "unstaged edit\n");
  write("tests/auth.test.txt", "unstaged test edit\n");
  write("new file.txt", "not selected\n");
  const before = git("rev-parse", "HEAD");
  const index = readFileSync(join(cwd, ".git/index"));
  const result = run("split-commits", join(cwd, "tests"));
  assert.equal(result.status, 0);
  assert.equal(result.json.commits_made, 0);
  assert.deepEqual(result.json.changes.map(({path, index, worktree, partially_staged}) =>
    [path, index, worktree, partially_staged]), [
    ["src/auth demo.txt", "M", "M", true],
    ["tests/auth.test.txt", " ", "M", false],
    ["new file.txt", "?", "?", false],
  ]);
  assert.equal(git("rev-parse", "HEAD"), before);
  assert.deepEqual(readFileSync(join(cwd, ".git/index")), index);
});

test("plan captures both paths of a rename without interpreting whitespace", (t) => {
  const { git, write, run } = setup(t);
  write("before name.txt", "fixture\n");
  git("add", "--", "before name.txt");
  git("commit", "-qm", "test: create fixture");
  git("mv", "--", "before name.txt", "after\nname.txt");
  const result = run("split-commits");
  assert.deepEqual(result.json.changes.map(({ path, original_path }) => [path, original_path]),
    [["after\nname.txt", "before name.txt"]]);
});

test("untracked and unstaged files do not enter the staged scan", (t) => {
  const { git, write, run } = setup(t);
  write("notes.txt", "before\n");
  git("add", "--", "notes.txt");
  git("commit", "-qm", "test: create fixture");
  write(".env", "not a secret\n");
  write("notes.txt", "working tree edit\n");
  assert.equal(run("scan-secrets").json.status, "no_content_to_scan");
  git("add", "--", "notes.txt");
  const first = run("scan-secrets");
  assert.equal(first.json.status, "clean");
  assert.deepEqual(first.json.findings, []);
  write("notes.txt", "further unstaged edit\n");
  assert.equal(run("scan-secrets").json.snapshot, first.json.snapshot);
  git("add", "--", "notes.txt");
  assert.notEqual(run("scan-secrets").json.snapshot, first.json.snapshot);
});

test("first commit scan blocks a sensitive staged filename", (t) => {
  const { git, write, run } = setup(t);
  write('space dir/.env.local', "synthetic example only\n");
  git("add", "--", "space dir/.env.local");
  const result = run("scan-secrets");
  assert.equal(result.status, 1);
  assert.deepEqual(result.json.findings, [
    { file: "space dir/.env.local", line: null, pattern: "Sensitive filename" },
  ]);
});

test("reports the staged line number without including the matched value", (t) => {
  const { git, write, run } = setup(t);
  const path = 'config/"odd\nname".txt';
  write(path, "one\ntwo\n");
  git("add", "--", path);
  git("commit", "-qm", "test: create fixture");
  const synthetic = "FixtureValueNotARealKey";
  write(path, `one\ntwo\napi_key = "${synthetic}"\n`);
  git("add", "--", path);
  write(path, "one\ntwo\nclean working copy\n");
  const result = run("scan-secrets");
  assert.equal(result.status, 1);
  assert.deepEqual(result.json.findings, [
    { file: path, line: 3, pattern: "API key assignment" },
  ]);
  assert.equal((result.stdout + result.stderr).includes(synthetic), false);
});

test("deleting a flagged fixture is not reported as introducing it", (t) => {
  const { git, write, run } = setup(t);
  write(".env", "synthetic example only\n");
  git("add", "--", ".env");
  git("commit", "-qm", "test: create fixture");
  git("rm", "--", ".env");
  const result = run("scan-secrets");
  assert.equal(result.status, 0);
  assert.equal(result.json.status, "no_content_to_scan");
});

test("binary staged changes require review instead of reporting clean", (t) => {
  const { git, write, run } = setup(t);
  write("binary.bin", Buffer.from([0, 254, 255]));
  git("add", "--", "binary.bin");
  const result = run("scan-secrets");
  assert.equal(result.status, 1);
  assert.equal(result.json.status, "review_required");
  assert.deepEqual(result.json.skipped, [{ file: "binary.bin", reason: "binary" }]);
});

test("a Git error is never reported as a clean scan", (t) => {
  const { cwd, run } = setup(t);
  rmSync(join(cwd, ".git"), { recursive: true });
  const result = run("scan-secrets");
  assert.equal(result.status, 1);
  assert.equal(result.json.status, "error");
});

test("changelog preview handles short, plain, and multiline commit messages without writing", (t) => {
  const { cwd, git, write, run } = setup(t);
  for (const [n, msg, body] of [
    [1, "docs: update short notes", ""],
    [2, "plain subject | untouched", "first line\nsecond line"],
    [3, "feat(api)!: replace the interface", "Context: unused\n\nBREAKING CHANGE: old argument removed"],
  ]) {
    write("fixture", `${n}\n`);
    git("add", "--", "fixture");
    git("commit", "-qm", msg, "-m", body);
    if (n === 1) git("tag", "v1.0.0");
  }
  write("CHANGELOG.md", "# Previous notes\n");
  const r = run("generate-changelog");
  assert.equal(r.status, 0);
  assert.equal(r.json.from, "v1.0.0");
  assert.equal(r.json.entries, 2);
  assert.match(r.json.markdown, /### Breaking Changes\n- feat\(api\)!: replace the interface/);
  assert.match(r.json.markdown, /### Other\n- plain subject \| untouched/);
  assert.equal(readFileSync(join(cwd, "CHANGELOG.md"), "utf8"), "# Previous notes\n");
});

test("changelog preview supports a short unscoped subject before the first tag", (t) => {
  const { git, write, run } = setup(t);
  write("fixture", "ordinary\n");
  git("add", "--", "fixture");
  git("commit", "-qm", "docs: add short notes");
  const r = run("generate-changelog");
  assert.equal(r.status, 0);
  assert.equal(r.json.from, null);
  assert.equal(r.json.entries, 1);
  assert.match(r.json.markdown, /### Documentation\n- docs: add short notes/);
});

test("submodule pointers are marked for review without reading another repository", (t) => {
  const { git, write, run } = setup(t);
  write("fixture", "base\n");
  git("add", "--", "fixture");
  git("commit", "-qm", "test: create fixture");
  const id = git("rev-parse", "HEAD").trim();
  git("update-index", "--add", "--cacheinfo", `160000,${id},vendor/sample`);
  const r = run("scan-secrets");
  assert.equal(r.status, 1);
  assert.equal(r.json.status, "review_required");
  assert.deepEqual(r.json.skipped, [{ file: "vendor/sample", reason: "submodule" }]);
});

test("a conflicted index is surfaced in planning and blocks the staged scan", (t) => {
  const { git, write, run } = setup(t);
  write("fixture", "base\n");
  git("add", "--", "fixture");
  git("commit", "-qm", "test: create fixture");
  const base = git("branch", "--show-current").trim();
  git("checkout", "-qb", "fixture-side");
  write("fixture", "side\n");
  git("add", "--", "fixture");
  git("commit", "-qm", "test: add side");
  git("checkout", "-q", base);
  write("fixture", "main\n");
  git("add", "--", "fixture");
  git("commit", "-qm", "test: add main");
  assert.throws(() => git("merge", "--no-edit", "fixture-side"));
  assert.equal(run("split-commits").json.changes[0].unmerged, true);
  const r = run("scan-secrets");
  assert.equal(r.status, 1);
  assert.equal(r.json.status, "error");
  assert.match(r.json.message, /unmerged/);
});

test("test detection selects the declared package manager without running project code", (t) => {
  const { cwd, write, run } = setup(t);
  write("package.json", JSON.stringify({
    packageManager: "pnpm@9.15.0",
    scripts: { test: "node would-not-run.js" },
  }));
  const result = run("detect-test-runner", cwd, "--detect-only");
  assert.equal(result.status, 0);
  assert.deepEqual(result.json, { status: "detected", command: ["pnpm", "test"] });
});

test("dependency names and keywords do not masquerade as npm test scripts", (t) => {
  const { write, run } = setup(t);
  write("package.json", '{"keywords":["test"],"dependencies":{"test":"1.0.0"}}');
  assert.deepEqual(run("detect-test-runner").json, { status: "not_found", command: null });
});

test("malformed package configuration does not silently skip verification", (t) => {
  const { write, run } = setup(t);
  write("package.json", '{"scripts":');
  const r = run("detect-test-runner");
  assert.equal(r.status, 1);
  assert.equal(r.json.status, "error");
});

test("npm gate reports real success and failure without printing the test output", (t) => {
  const { write, run } = setup(t);
  const marker = "synthetic-log-marker";
  write("package.json", JSON.stringify({
    scripts: { test: `node -e "console.log('${marker}')"` },
  }));
  const passed = run("detect-test-runner");
  assert.equal(passed.status, 0);
  assert.equal(passed.json.status, "pass");
  assert.equal(passed.json.exit_code, 0);
  assert.equal((passed.stdout + passed.stderr).includes(marker), false);
  write("package.json", JSON.stringify({ scripts: { test: 'node -e "process.exit(7)"' } }));
  const failed = run("detect-test-runner");
  assert.equal(failed.status, 1);
  assert.equal(failed.json.status, "fail");
  assert.equal(failed.json.exit_code, 7);
  assert.equal(failed.json.reason, "test_failed");
});

test("running tests past the deadline fails closed", (t) => {
  const { cwd, write, run } = setup(t);
  write("package.json", JSON.stringify({ scripts: { test: 'node -e "setTimeout(() => {}, 30000)"' } }));
  const r = run("detect-test-runner", cwd, "--timeout-ms", "100");
  assert.equal(r.status, 1);
  assert.equal(r.json.status, "fail");
  assert.equal(r.json.reason, "timeout");
});
