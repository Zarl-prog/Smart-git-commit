# Smart Git Commit tests

Run `npm test` from the repository root with Git, Bash, and Node.js 18+.
The tests create temporary Git repositories, run the packaged helper entry
points, then remove the fixtures. No external accounts or credentials are needed.

Coverage includes read-only planning, partially staged files, renames and
unusual paths, scans before the first commit, deleted files, finding redaction,
binary review, Git errors, test runner detection and timeouts, and changelog previews. `test-scenarios.md` contains additional manual
agent prompts; those are not included in the automated test count.
