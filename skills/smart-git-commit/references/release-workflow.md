# Releases and tags

A commit request is not a release request. Follow the target project's release
workflow and tooling first. Treat a version bump, tag creation, and publication
as distinct effects; keep each within the user's requested scope.

## Preview

Run the helper from the target checkout using its path in the installed skill:

```bash
bash "$SKILL_DIR/scripts/generate-changelog.sh" --from v1.0.0
```

Use a confirmed release ref. If omitted, the helper uses the nearest reachable
tag or starts from the first commit if there are no tags in a full checkout.
It returns JSON with an Unreleased Markdown draft grouped by conventional
commit type. Unconventional messages go under Other, and breaking headers or
trailers go under Breaking Changes. It does not edit the changelog, calculate
a version, create a tag, or push.

Review the proposed release range, user-facing behavior, migration notes, and
project-specific version policy. Record which checks actually ran. For an
explicitly requested release, update only the intended files and target the
verified release commit. Publish only the approved tag, never all local tags.
