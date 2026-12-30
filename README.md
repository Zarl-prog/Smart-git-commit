# Smart Git Commit

<img width="1693" height="929" alt="Smart Git Commit project preview" src="https://github.com/user-attachments/assets/c1d37c69-31d4-4d9d-ab25-60ad7cf146ba" />

An agent skill for focused Git commits: see what belongs together, verify the staged changes, and write a message that tells the next person why it matters.

## Install

```bash
npx skills add Zarl-prog/Smart-git-commit
```

The included checks use Git, Bash, and Node.js 18+. The skill instructions apply to any agent that can load an Agent Skill and run those tools.

## Try it

| Ask your agent | What should happen |
| --- | --- |
| “Plan my commits without changing anything.” | Read-only inventory and a proposed grouping. |
| “Commit just the parser fix and its test.” | A local commit with only the selected change. No push. |
| “Open a draft PR for this branch.” | Verify the remote, base, and branch, then open the requested PR. |

The planner distinguishes staged, unstaged, partially staged, renamed, and untracked files. It never changes Git history. The scanner checks added lines in the staged diff immediately before committing, reports matches without including the matched value, and flags binary or submodule changes for separate review. It does not read unrelated files or replace a dedicated security scanner.

For a substantial change, the commit body can capture **Context, Change, Why, and Impact**. For example:

```
fix(import): preserve the last CSV row without a newline

Context: Files from the legacy export omit the final newline.
Change: Emit the pending record at end of input.
Why: The final record is valid without a line terminator.
Impact: The last row no longer disappears during import.
```

A small, obvious fix can use just a precise subject. Project rules always take precedence.

The test helper can preview which command it would run with `--detect-only`
without running project code. It reads `scripts.test` from `package.json`,
honors npm, pnpm, Yarn and Bun, and reports a failed or timed-out run as a
failure. Use it only in a trusted checkout or run the project's documented
test command directly. The default timeout is five minutes.

For release prep, the changelog helper previews grouped notes from a Git range without writing files or creating tags. See the [release workflow](skills/smart-git-commit/references/release-workflow.md).

## Project conventions and contributors

- [Commit template](skills/smart-git-commit/templates/.gitmessage) and [project rules example](skills/smart-git-commit/templates/CLAUDE.md.example) help teams set their own conventions.
- [Contributor workflow](skills/smart-git-commit/contributor/CONTRIBUTOR-SKILL.md) covers selecting issues, preparing PRs, and responding to review. The upstream project's rules take priority.
- [More commit message examples](skills/smart-git-commit/references/message-examples.md) show the longer format for changes that benefit from it.

## Develop and test

```bash
npm test
```

The tests exercise the helper entry points in temporary Git repositories. They do not push, make PRs, or use real credentials.

[Skill instructions](skills/smart-git-commit/SKILL.md) · [Test notes](skills/smart-git-commit/tests/README.md) · [MIT license](LICENSE)

Built by [Zarl-prog](https://github.com/Zarl-prog).
