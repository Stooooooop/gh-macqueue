[![MacQueue · Did your macOS job ever start?](docs/assets/macqueue-cover.jpg)](https://stooooooop.github.io/gh-macqueue/?lang=en)

[![CI](https://github.com/Stooooooop/gh-macqueue/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Stooooooop/gh-macqueue/actions/workflows/ci.yml?query=branch%3Amain) · [简体中文](README.zh-CN.md) · [**Live demo**](https://stooooooop.github.io/gh-macqueue/?lang=en) · [Download viewer](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html) · [Try the CLI](#github-cli) · [Codex skill](#codex) · [GitHub Action](#github-action) · [MIT](LICENSE)

**MacQueue diagnoses macOS runner failures in GitHub Actions.** When an Xcode build sits in the queue and gets cancelled with no logs, paste the run URL. MacQueue checks runner assignment, steps and Checks annotations across attempts, then tells you whether to wait, inspect a step or consider a single retry.

[![Swift case replay. The first attempt waited 15m 01s without a runner. A manual rerun passed. A separate test failed by design.](docs/assets/macqueue-en.gif)](https://stooooooop.github.io/gh-macqueue/?lang=en&case=retry)

[**Replay the Swift retry**](https://stooooooop.github.io/gh-macqueue/?lang=en&case=retry) · [Compare a failed test](https://stooooooop.github.io/gh-macqueue/?lang=en&case=test) · [See the run timeline](docs/retry-drill.md)

## Try it in one minute

1. [Open MacQueue](https://stooooooop.github.io/gh-macqueue/?lang=en) without installing anything or signing in. Select **Swift retry** and expand attempt 1. GitHub recorded zero steps and a runner acquisition error after 15m 01s. A manual rerun passed both tests on the same commit.
2. Select **Failed test**. The Intel Mac recorded six steps and hit a deliberate assertion failure. Inspect the failed step first. These replays never trigger CI.
3. To check your own public job, open **Actions** in a repository and select a run. Paste the URL containing `/actions/runs/` and click **Diagnose**. You can also copy [our public run URL](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717).
4. For private repositories or rate limits, [create a local snapshot](#github-cli) and drop it into the page. [Download the viewer](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html) to work offline. Switch between English and Chinese in the header.

| What you see | What MacQueue checks | Next step |
| --- | --- | --- |
| A job is still queued | The latest attempt is waiting | Check concurrency, labels and approvals. |
| “The job was not acquired by Runner of type hosted even after multiple attempts” | Empty steps, no assigned runner and a matching Checks annotation | Review [one job and its dependents](#preflight-a-single-job). |
| Xcode or a test step appears in the log | A runner recorded steps | Inspect the first failing step. |
| Cancelled with no readable annotation | The evidence is incomplete | Check permissions and the Checks tab. |
| The same job passed later | An earlier acquisition failure was followed by success | Stop retrying and keep the timeline. |

No build log uploads, hosted dashboard or model API keys. The viewer, skill and Action only read from GitHub. The CLI requires explicit terminal confirmation for a rerun.

## GitHub CLI

Install [GitHub CLI](https://cli.github.com/) and Node.js 18+. Sign in to github.com using an account that can read Actions and Checks for the target repository. Check `gh auth status` and run `gh auth login` if needed.

```sh
gh extension install Stooooooop/gh-macqueue
gh macqueue demo --lang en
```

Expect 3 jobs across 10 attempts, with 7 acquisition failures and 2 recovered jobs. To produce a snapshot for the viewer, replace this example URL with your own run.

```sh
gh macqueue scan "https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717" --out run.json
```

Use `--lang en` or `--lang zh` to override the system locale. Set `MACQUEUE_LANG=en` for a persistent default. JSON fields and state codes stay the same. Upgrade an existing install with `gh extension upgrade macqueue`.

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
      - uses: Stooooooop/gh-macqueue@v1.2.0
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

## More examples

- [Public case replay](examples/public-cases.json) covers 3 tasks and 10 attempts. Seven attempts failed to acquire a runner and two tasks later passed. [Sources and limits](docs/evidence.md#sample-provenance).
- [Mixed synthetic fixture](examples/synthetic-mixed.json) includes five supported tasks, one confirmed acquisition failure and several lookalikes.

If MacQueue helped you decide whether to rerun a build, **star the repository** to find it again. If it misclassified a job, [open an issue](https://github.com/Stooooooop/gh-macqueue/issues/new) with a public run or a redacted example. Please omit private logs and credentials.

## Development

```sh
node build.mjs
node --test tests/*.test.mjs
```

[Contributing](CONTRIBUTING.md) · [Security and privacy](SECURITY.md) · [Example sources](docs/evidence.md#sample-provenance) · [License](LICENSE)
