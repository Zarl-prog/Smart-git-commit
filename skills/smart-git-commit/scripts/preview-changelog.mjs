import { spawnSync } from "node:child_process";

const git = (...args) => {
  const p = spawnSync("git", args, {
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" },
    maxBuffer: 16 * 1024 * 1024, timeout: 30_000, encoding: "utf8",
  });
  if (p.error || p.status !== 0) throw new Error(`Could not read Git ${args[0]}.`);
  return p.stdout;
};
const sections = new Map([
  ["feat", "Features"], ["fix", "Fixes"], ["perf", "Performance"],
  ["security", "Security"], ["docs", "Documentation"], ["refactor", "Refactoring"],
  ["test", "Tests"], ["chore", "Maintenance"], ["ci", "Maintenance"],
]);
const sectionOrder = ["Breaking Changes", ...new Set(sections.values()), "Other"];
const escapeMarkdown = (value) => value.replace(/[\\`*_{}[\]<>]/g, "\\$&");

try {
  const args = process.argv.slice(2);
  if (args.length !== 0 && !(args.length === 2 && args[0] === "--from")) {
    throw new Error("Usage: generate-changelog.sh [--from REF]");
  }
  let from = args[1] ?? null;
  if (from === null && git("tag", "--merged", "HEAD", "--list").trim()) {
    from = git("describe", "--tags", "--abbrev=0").trim();
  }
  if (from === null && git("rev-parse", "--is-shallow-repository").trim() === "true") {
    throw new Error("History is shallow. Fetch the release boundary or pass --from REF.");
  }
  let range = "HEAD";
  if (from !== null) {
    const base = git("rev-parse", "--verify", "--end-of-options", `${from}^{commit}`).trim();
    git("merge-base", "--is-ancestor", base, "HEAD");
    range = `${base}..HEAD`;
  }
  const records = git("log", "--no-merges", "-z", "--format=%s%x00%b", range);
  const fields = records ? records.slice(0, -1).split("\0") : [];
  if (fields.length % 2 !== 0) throw new Error("Incomplete Git history record.");
  const groups = new Map();
  for (let i = 0; i < fields.length; i += 2) {
    const [subject, body] = fields.slice(i, i + 2);
    const header = /^([a-z-]+)(?:\([^)]+\))?(!)?:\s/u.exec(subject);
    const breaking = header?.[2] === "!" || /^BREAKING[ -]CHANGE:\s*\S/m.test(body);
    const section = breaking ? "Breaking Changes" : (sections.get(header?.[1]) ?? "Other");
    if (!groups.has(section)) groups.set(section, []);
    groups.get(section).push(escapeMarkdown(subject));
  }
  const preview = ["## Unreleased"];
  for (const section of sectionOrder) {
    if (groups.has(section)) {
      preview.push("", `### ${section}`, ...groups.get(section).map((subject) => `- ${subject}`));
    }
  }
  console.log(JSON.stringify({
    status: "preview", from, entries: fields.length / 2, markdown: preview.join("\n") + "\n",
  }));
} catch (error) {
  console.log(JSON.stringify({ status: "error", message: error.message }));
  process.exitCode = 1;
}
