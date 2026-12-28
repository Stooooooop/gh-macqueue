# How MacQueue decides

## Evidence

A confirmed acquisition failure requires all of the following.

1. A supported versioned `macos-*` or `xcode-*` label, or `macos-latest`, and no explicit `self-hosted` label.
2. A completed job with a failure, cancellation or timeout and an explicitly empty steps array.
3. No recorded runner assignment, with a zero runner ID or an empty runner name. Completely missing runner evidence is inconclusive.
4. A readable Checks annotation explicitly stating that a hosted runner did not acquire the job after multiple attempts. A warning about capacity alone is insufficient. Conflicting billing, cancellation, concurrency, approval or permission messages rule out confirmation.

GitHub may change its annotations. Localized or unfamiliar messages may stay unconfirmed. A steps array lists records and does not prove each step actually ran. Explicitly self-hosted runners are excluded. A custom runner that reuses standard labels without a self-hosted label can be misidentified.

## Reading the results

The tool groups jobs by run, job name and sorted labels. It splits repeated names within an attempt and groups with missing attempt numbers when matching is ambiguous. The latest observation determines the task state.

| State | Recommended next step |
| --- | --- |
| `lost` | Review the run and the retry gates below. |
| `recovered` | A subsequent attempt passed. Preserve the evidence if failures recur. |
| `suspect`, `unknown` | Inspect the runner, steps and Checks fields. A missing annotation may reflect access limits. |
| `failure`, `interrupted` | Inspect the step records and any cancellation reason. |
| `waiting`, `running` | Check approvals, dependencies, concurrency and capacity. |
| `other`, `skip`, `ok` | Check conflicting evidence, upstream jobs or the passing result as appropriate. |

The JSON summary schema is `macqueue-summary/1`. Snapshots use `macqueue/1`. Only snapshots can be re-imported. The sum of elapsed seconds covers confirmed attempts with both timestamps, measured from job creation to completion. Intervals can overlap. They do not establish billed minutes, developer time lost or the platform failure rate.

## Preflight

The local CLI requires a complete, failed, first-attempt push run less than or equal to 30 days old. It refuses another failing, cancelled or unfinished job, ambiguous names, common release or deployment names and stale branch heads. Source and target repositories must match. The branch must be identifiable, with no same-named tag. Checks and commit identity are fetched again after terminal confirmation. There is still a race between the final GET and POST.

The Action only proposes a local preflight. The CLI checks branch and tag state using Contents read permission. Only explicit, interactive execution needs Actions write permission. It calls the [job rerun endpoint](https://docs.github.com/en/rest/actions/workflow-runs#re-run-a-job-from-a-workflow-run) once. Review [GitHub's rerun behavior](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs) before using it. Never infer permission to execute from a snapshot, an Action output or a model response.

## Bounds

- GitHub.com only. The CLI and Action read up to 5,000 job records per run and check annotations for up to 100 candidate jobs. Preflight and browser scans check up to 30 candidates. A full 100-annotation page is considered incomplete.
- The browser can import up to 30 files totaling 16 MB and up to 100 runs. A bare jobs response needs a repository, run ID and per-job annotations for meaningful classification. See [the synthetic fixture](../examples/synthetic-mixed.json).
- A public API quota, an expired run or a permissions restriction can prevent analysis. Try an authenticated CLI scan if the browser fails. The CLI uses [workflow jobs](https://docs.github.com/en/rest/actions/workflow-jobs) and [Checks annotations](https://docs.github.com/en/rest/checks/runs#list-check-run-annotations). The tool never requests build log archives.

## Sample provenance

The [demo](../examples/public-cases.json) is a reconstructed subset of publicly reported job facts. It omits unrelated jobs and private information. It cannot be used to authorize a retry. Live records may change or expire.

| Repository | Run | Public report |
| --- | --- | --- |
| mo-lin-yuan/webcodex | [49347871134](https://github.com/mo-lin-yuan/webcodex/actions/runs/49347871134) | [Report 1](https://github.com/actions/runner-images/issues/15291#issuecomment-7730405483) |
| gentslava/orca | [50160034936](https://github.com/gentslava/orca/actions/runs/50160034936) | [Report 2](https://github.com/actions/runner-images/issues/15291#issuecomment-7823222833) |
| linksplatform/Collections.Methods | [47393290327](https://github.com/linksplatform/Collections.Methods/actions/runs/47393290327) | [Report 3](https://github.com/actions/runner-images/issues/15291#issuecomment-7420316234) |

A reproducible check is `node macqueue.mjs demo --json`. Expect 3 tasks, 10 attempts, 7 confirmed attempts, 2 recovered tasks, and 1 unresolved task. Only 4 of 7 confirmed attempts have usable timestamps, totaling 3,656 seconds. The separate synthetic fixture contains invented IDs and workflow data.
