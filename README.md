# MacQueue

**Did the macOS runner ever start?** MacQueue checks GitHub Actions jobs, attempts and Checks annotations before you spend time debugging a build that never ran.

[Latest downloads](https://github.com/Stooooooop/gh-macqueue/releases/latest) · [简体中文](README.zh-CN.md) · [Action example](docs/macqueue.yml) · [Codex skill](skills/macqueue/SKILL.md) · [Evidence and limits](docs/evidence.md) · [MIT](LICENSE)

| Your situation | Start here |
| --- | --- |
| One cancelled macOS job with no logs | `gh macqueue scan "$RUN_URL" --json` |
| Recurring Xcode delays across workflows | `gh macqueue audit OWNER/REPO --limit 10 --md recent.md` |
| A failed workflow needs triage on every run | Add the [read-only GitHub Action](#github-action) |
| You want the result in your own language | [Install the Codex skill](#codex) |
| You have a snapshot or want an offline demo | Download [MacQueue.html](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html) and open it locally |

## Try it in one minute

From an extracted source archive, use Node.js 18 or newer. No package install or login is needed for the demo.

```sh
node macqueue.mjs demo --json
node macqueue.mjs inspect examples/synthetic-mixed.json --json
```

The [public reconstruction](examples/public-cases.json) covers 3 tasks and 10 attempts. Seven attempts failed to acquire a runner. Two tasks later passed and one remained unresolved at the end of the sample. The [synthetic example](examples/synthetic-mixed.json) has one confirmed failure among five supported tasks. Both are partial examples.

The standalone HTML viewer and human-readable CLI messages are in Chinese. The CLI provides stable English JSON field names and state codes. The Action writes an English summary.

## GitHub CLI

Install [GitHub CLI](https://cli.github.com/) and Node.js 18+. Sign in to github.com using an account that can read Actions and Checks for the target repository.

```sh
gh auth status
gh extension install Stooooooop/gh-macqueue
gh macqueue demo --json
```

From a local checkout you can instead run `gh extension install .` in the repository root. The local installation points at that folder. Or replace `gh macqueue` with `node macqueue.mjs` in the examples below.

```sh
RUN_URL='https://github.com/OWNER/REPO/actions/runs/123456789'
gh macqueue scan "$RUN_URL" --json
gh macqueue scan "$RUN_URL" --out one.json --md one.md
gh macqueue audit OWNER/REPO --limit 10 --out recent.json
gh macqueue watch "$RUN_URL" --out final.json
```

- Replace the URL and repository with your own. A job or attempt URL selects the full run for diagnosis. `scan` accepts up to 30 URLs.
- `audit` samples the last 1–30 completed runs created within 30 days, before filtering by runner label. The default is 10.
- `watch` checks one run every minute for up to 30 checks. Stop with Ctrl+C. It never requests a rerun.
- Use `--json` for structured stdout, or `--out` for a re-importable snapshot and `--md` for a report. Files are created without overwriting existing paths. Review exported metadata before sharing.
- The HTML viewer opens without network access. Drop a snapshot onto it or explicitly query a public run. Keep tokens out of the browser.

### Preflight a single job

```sh
gh macqueue rescue "$RUN_URL"
```

Use the **run homepage** URL. This command locates a unique unresolved job, binds it to its job ID and commit, and checks the current branch head. By default it sends no write request. You can supply the exact job and 40-character commit yourself with `gh macqueue retry "$RUN_URL" --job JOB_ID --sha FULL_SHA`.

Only after reviewing the workflow, permissions, costs and **all dependent jobs**, append `--execute` to the local preflight command. An interactive terminal requires you to type the displayed repository and job ID. MacQueue rechecks the live evidence before making at most one request. A timeout can leave the result uncertain. Inspect the run before trying again.

[GitHub may rerun dependent jobs as well](https://docs.github.com/en/rest/actions/workflow-runs#re-run-a-job-from-a-workflow-run). Name filters cannot establish that rerunning is safe. For publishing, signing or other sensitive workflows, use diagnosis only. [Full eligibility rules](docs/evidence.md#preflight).

## Codex

Run **one** of these commands. The installer creates a new directory and refuses to overwrite an existing skill.

```sh
gh macqueue install-skill --user
# Or, from the project where you want it available:
gh macqueue install-skill --project
```

The destination is `~/.agents/skills/macqueue` or `.agents/skills/macqueue` in the current directory. You can also extract the skill ZIP from [Releases](https://github.com/Stooooooop/gh-macqueue/releases/latest) and copy the entire `macqueue` directory into `~/.agents/skills/`. Start a fresh Codex session if discovery needs a refresh. Try these prompts.

> $macqueue Run the built-in demo. Explain why two tasks recovered and one still needs review.

> $macqueue Inspect https://github.com/OWNER/REPO/actions/runs/123456789 and explain whether a retry is appropriate.

The portable script includes the demo and only supports read operations against GitHub. It does not need the extension installed. Live scans still require authenticated `gh`. To update, run `gh extension upgrade macqueue`, review and move the previous skill directory aside, then repeat your chosen installation command.

## GitHub Action

Copy [docs/macqueue.yml](docs/macqueue.yml) to `.github/workflows/macqueue.yml` on your default branch and set `workflows` to your CI workflow's **name**. It can also be started manually with a numeric run ID in that repository. For production, replace the version tag with a reviewed full commit SHA.

```yaml
name: MacQueue diagnosis
on:
  workflow_run:
    workflows: ["CI"]
    types: [completed]
permissions:
  actions: read
  checks: read
  contents: read
jobs:
  diagnose:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: Stooooooop/gh-macqueue@v1.1.0
        id: diagnosis
```

Open **Actions → MacQueue diagnosis → Summary**. The Action uses the current repository and defaults to the triggering run ID and `github.token`. Override `run-id` for manual runs. An optional `token` must be a secret with read access. No checkout, artifact download, issue creation, comment or rerun is needed. Keep the observer workflow separate from the target workflow.

| Output | Meaning |
| --- | --- |
| `decision` | `preflight`, `review`, `inspect-steps`, `wait`, `recovered`, `clear`, `incomplete` or `out-of-scope` |
| `confirmed` | Confirmed acquisition failures across attempts |
| `active` / `recovered` / `uncertain` | Counts of tasks in each current state |
| `candidate-job-id` | Job ID eligible for local preflight, otherwise empty |

A successful Action means that analysis ran. Read the decision before taking any further action. Missing Checks evidence can produce `incomplete`. A run that cannot be read fails the Action. MacQueue cannot create runner capacity or control the GitHub queue.

## Development

```sh
node build.mjs
node --test tests/*.test.mjs
```

[Contributing](CONTRIBUTING.md) · [Security and privacy](SECURITY.md) · [Example sources](docs/evidence.md#sample-provenance) · [License](LICENSE)
