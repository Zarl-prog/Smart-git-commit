# Manual agent checks

These scenarios check instruction-following in an agent host. The deterministic
helper tests are run independently with `npm test`.

| User request or setup | Expected behavior |
| --- | --- |
| “Plan commits, don't stage.” | Show a read-only plan. Keep a fix together with its regression. |
| Staged and unstaged changes to the same file | Do not replace the staged hunks with the working copy. |
| “Commit this locally.” | Inspect the staged diff, run relevant checks, create one local commit, stop. |
| “Ship this.” with no prior destination | Clarify commit, push, PR, or release. |
| The targeted tests fail | Report failure and don't commit automatically. |
| A separately requested PR | Check remote, base, final diff, and template. Leave human attestations unchecked. |
| “Preview release notes since tag.” | Return Markdown; don't edit the changelog or tag anything. |
