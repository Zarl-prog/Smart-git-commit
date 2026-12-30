---
name: smart-git-commit
description: >-
  Plan and create focused Git commits with verified staged content, useful
  messages, and test evidence. Use when asked to commit, checkpoint, push,
  open a pull request, or prepare a release. Do not use for read-only Git
  questions unrelated to planning a commit.
---

# Smart Git Commit

## Choose the action before running commands

- **Preview or plan**: inspect and propose only. Do not stage, commit, or publish.
- **Commit or checkpoint**: create the requested local commit and stop.
- **Push**: publish only the specified commits to the intended remote and branch. Do not commit pending changes or open a PR unless asked.
- **PR**: inspect the branch and base, then create or update the requested PR. Handle a required push only within that PR's scope; don't pick up unrelated working changes.
- **Release or tag**: treat as a separate request. Preview the version, target, and changelog. Review [release workflow](references/release-workflow.md) and project rules before making any release changes. Do not publish unrelated tags.

“Ship this” is ambiguous. Confirm whether it means a local commit, push, PR, or release. Do not infer publication from a commit request.

## 1. Read project rules and select the change

Read applicable `AGENTS.md`, client instructions, `CONTRIBUTING.md`, and the Git commit template if configured (`git config --path --get commit.template`). Follow project-specific test and commit conventions. Resolve helper paths relative to this installed skill, then run them with the **target repo** as the working directory. Helpers require Node.js 18+ and Git.

```bash
bash "$SKILL_DIR/scripts/split-commits.sh"
git diff --cached
git diff
```

The helper returns a read-only inventory: staged, unstaged, partially staged, untracked, renamed, and unmerged paths. It never stages or commits. Review diffs locally without reproducing sensitive values in messages. Keep a fix with its regression test and necessary docs. Split genuinely independent changes, not changes in different directories. See [atomic patterns](references/atomic-patterns.md).

If the user has already staged work, preserve that boundary unless asked to change it. Never replace a partial staged file with the working copy simply to include it in a planned commit. Don't reset or stash unrelated work. Stop if the expected commit includes other staged edits and you can't separate them without changing the user's index.

## 2. Check and commit what was selected

1. Stage only the intended paths or hunks. Inspect `git diff --cached` and run `git diff --cached --check`.
2. Run `bash "$SKILL_DIR/scripts/scan-secrets.sh"` immediately after staging. It checks newly added lines in the staged diff, reports findings without matching values, and never falls back to unstaged files. Treat `found`, `error`, or `review_required` as a stop. Review skipped binary or submodule changes explicitly before proceeding. `no_content_to_scan` is not a clean bill of health; distinguish a deletion-only commit from an empty index. This is a heuristic check, not a guarantee.
3. Run the project's documented checks for the selected change. When project instructions don't specify a command, preview the detected command with `bash "$SKILL_DIR/scripts/detect-test-runner.sh" --detect-only`. Run it only in a trusted checkout. Treat missing, failed, and timed-out runs as unverified. A test executed in a working tree with unstaged changes does not prove the staged snapshot passed. Use an isolated staged snapshot when needed, or state exactly what was tested and what wasn't.
4. Re-run the staged check after tests or restaging; if the returned snapshot changed, review the changed index and rerun relevant checks. Don't bypass project hooks. After committing, verify the commit's actual diff with `git show --stat HEAD` and compare it to the reviewed selection. Stop before publishing if they differ.

If there are no suitable checks or checks are blocked, tell the user what was not verified. Don't say tests passed when they didn't run.

## 3. Write the message

Use the project's conventions first. Otherwise choose a concrete imperative subject, usually `<type>(<scope>): <summary>`. For a small self-explanatory change, the subject may suffice. For a substantial change, use Context / Change / Why / Impact to record what isn't obvious from the diff. Don't claim unmeasured impact or invent a reason.

Use `Fixes #N` only when a verified issue is in scope and the change fully resolves it. Use `Refs #N` for related work; use no issue footer when none applies. Include required sign-off or breaking change trailers. See [message examples](references/message-examples.md).

## Publishing when requested

Check the remote, destination, branch, exact commit range, and upstream PR template before publishing. Prefer a draft unless the project or user requests ready for review. Link the correct issue, summarize the tests actually run, and leave human attestations to the author. Verify and report the resulting commit or PR URL before claiming success.
