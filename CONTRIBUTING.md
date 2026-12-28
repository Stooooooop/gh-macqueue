# Contributing

Use Node.js 18+ and a current GitHub CLI for live tests. No dependency installation is required.

1. Edit the canonical source files. Keep acquisition evidence and retry eligibility in `src/core.mjs`. The CLI read commands live in `src/diagnose.mjs`. Keep the interactive write path in `macqueue.mjs` only. The Action adapter lives in `src/action.mjs`.
2. Add a failing test with synthetic records, then make it pass. Include a negative case whenever changing a classifier or a retry gate. Avoid network and real credentials.
3. Build and test from the repository root.

```sh
node build.mjs
node --test tests/*.test.mjs
python3 tests/terminal-retry.py
./gh-macqueue demo --json
node skills/macqueue/scripts/macqueue.mjs inspect examples/synthetic-mixed.json --json
```

The optional interactive CLI tests use Python 3 on macOS or Linux. The pseudo-terminal has an isolated home and a local command recorder. No GitHub token is needed.

Commit generated changes to `MacQueue.html` and `skills/macqueue/scripts/macqueue.mjs` with their source changes. Do not edit those files by hand. The CI workflow checks regeneration and runs offline tests. A push also exercises the local Action against the Linux-only run using a read-only token.

When changing the viewer, open the generated file locally, try both example files and exercise the report and snapshot downloads. DOM tests do not measure browser layout. When changing the skill, check that a project install still works outside this checkout.

Only share synthetic or public, reviewed reproductions. See [Security and privacy](SECURITY.md) for sensitive issues. Contributions are accepted under the [MIT license](LICENSE).

## Maintainer downloads

The separate `Release downloads` workflow runs only on a stable release published by the owner of the upstream repository. It reads the tagged commit and attaches the existing HTML and the skill folder as a ZIP. Its packaging job needs Contents write access to attach files. It never replaces existing assets. The diagnostic Action and the workflow copied by consumers use read access only.
