# A Swift job waited 15 minutes without starting. What should you retry?

[简体中文](retry-drill.zh-CN.md) · [Swift package](https://github.com/Stooooooop/gh-macqueue/tree/92da04ae253cce0cd5adfe66d8bbd03282d165d8/demo/QueueClock) · [Workflow](https://github.com/Stooooooop/gh-macqueue/blob/92da04ae253cce0cd5adfe66d8bbd03282d165d8/.github/workflows/queue-demo.yml) · [Run 52296342717](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717)

**One targeted rerun recovered the macOS job.** On 28 December 2026 we tested the released CLI and Action on a small Swift package. The first attempt never reached checkout. The second ran both tests on the same commit and unlocked the dependent job. A separate Intel job reached a deliberate test failure. MacQueue correctly declined to retry that failure.

## What actually happened

Times are UTC. The Linux check was independent. The smoke check required Swift to pass.

| Time | Observed evidence | Decision |
| --- | --- | --- |
| 12:36:32 | GitHub created [the ARM job](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717/job/161731973889) on `macos-15`. | [Wait](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296808572/job/161733554327). Zero steps while queued are inconclusive. |
| 12:51:33 | GitHub cancelled it after **901 seconds**. Runner ID 0, no steps, a hosted runner acquisition error and a capacity notice. | [CLI and Action preflight](https://github.com/Stooooooop/gh-macqueue/actions/runs/52300026356/job/161744360945) identified one candidate. |
| 13:00:19 | After a separate review, the operator requested one job rerun via GitHub. [Attempt 2](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717/job/161744771028) kept the same [commit](https://github.com/Stooooooop/gh-macqueue/commit/92da04ae253cce0cd5adfe66d8bbd03282d165d8). | Wait for a runner. The gap between cancellation and request is excluded from queue time. |
| 13:10:23–13:11:04 | The second job started 604 seconds after creation and took 41 seconds from start to completion. Apple Swift 6.1.2 on arm64 ran two tests with zero failures. | [Recovered](https://github.com/Stooooooop/gh-macqueue/actions/runs/52302207492/job/161751609235). No further retry was proposed. |
| 13:11:16 | The [downstream smoke check](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717/job/161750890081) passed. | The workflow passed. |

GitHub assigned a new job ID to the Linux check in the second attempt. Its original start time, end time and individual step timestamps were identical across attempts. This is consistent with a reused result. Counting job IDs alone would overstate the work.

## What was simulated

The sample's [first-attempt test fixture](https://github.com/Stooooooop/gh-macqueue/blob/92da04ae253cce0cd5adfe66d8bbd03282d165d8/demo/QueueClock/Tests/QueueClockTests/DurationTests.swift) deliberately omits a completion receipt when `GITHUB_RUN_ATTEMPT=1`. The ARM runner acquisition failure was real and occurred before this code could run. The second attempt supplies the receipt by design.

The [Intel control](https://github.com/Stooooooop/gh-macqueue/actions/runs/52300611856/job/161746287665) used the identical Swift source tree on `macos-15-intel`. It compiled, then failed one of two tests as planned. The [control diagnosis](https://github.com/Stooooooop/gh-macqueue/actions/runs/52302207492/job/161751608743) returned `inspect-steps` with zero confirmed acquisition failures. The control was left at one attempt. This comparison does not measure which architecture has better availability.

The released `gh macqueue rescue` command ran in **read-only preflight** mode. After rechecking the target job, branch head, commit, attempt and downstream jobs, the operator used [GitHub's job rerun endpoint](https://docs.github.com/en/rest/actions/workflow-runs#re-run-a-job-from-a-workflow-run) separately. Neither the Action nor the skill issued a write. This run validates the live diagnosis and GitHub rerun path. It does not demonstrate an unattended retry or guarantee capacity.

## Did the interactive confirmation work?

We also exercised the real `rescue --execute` CLI in a local pseudo-terminal on a synthetic repository. The test replaces `gh` with a local recorder, supplies no GitHub credentials and makes no network calls. A mismatched job number produced zero write requests. The matching answer caused a second branch check and exactly one recorded job rerun request. Run `python3 tests/terminal-retry.py` on macOS or Linux with Node.js on the path.

## Replay both outcomes

With Node.js 18+ in the [source tree](https://github.com/Stooooooop/gh-macqueue/archive/refs/heads/main.zip), run the following commands. Neither command needs GitHub access.

```sh
node macqueue.mjs inspect examples/swift-retry.json --json
node macqueue.mjs inspect examples/swift-assertion.json --json
```

| Saved snapshot | Attempts on macOS | Confirmed acquisition failures | Latest task state |
| --- | ---: | ---: | --- |
| [ARM retry](../examples/swift-retry.json) | 2 | 1 | `recovered` |
| [Intel control](../examples/swift-assertion.json) | 1 | 0 | `failure` |

You can also drag both JSON files into [MacQueue.html](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html). These are exports of [the released tool's live scans](https://github.com/Stooooooop/gh-macqueue/actions/runs/52302207492) with correlation IDs cleared. The files contain metadata and flags only. Live GitHub records can expire. Local snapshots never authorize reruns.
