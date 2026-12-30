# Staged secret checks

Run `bash "$SKILL_DIR/scripts/scan-secrets.sh"` from the target repository
after selecting what to stage. The scanner examines newly added lines in the
staged diff and identifies sensitive filenames. It checks common credential
patterns, including cloud access identifiers, GitHub and Stripe tokens,
password and API-key assignments, private key headers, bearer tokens, and
database URLs with credentials. It reports only the path, line, and rule,
not the value that matched.

This is a heuristic, not proof that a commit contains no secrets. It is not a
full working-tree, branch-history, or PR security scan. Use a dedicated scanner
or manually review the relevant diff when broader coverage is required.
Opening a PR about existing commits requires reviewing the branch diff,
not reusing an empty index scan.

| Status | Meaning |
| --- | --- |
| `clean` | No supported pattern matched the scanned staged additions. |
| `no_content_to_scan` | No added or modified staged content was available. |
| `found` | Keep the commit blocked and inspect the finding locally. |
| `review_required` | The scanner could not inspect some content, such as binaries or submodule references. |
| `error` | The check did not complete; fix the error before relying on it. |

If a match is a real secret, don't print it or include it in a PR, commit
message, or log. Remove it from the changes, review staging again without
disturbing unrelated hunks, and rerun the check. If it was already published,
revoke or rotate it promptly. Discuss any history cleanup with the repository
owner before rewriting shared history.
