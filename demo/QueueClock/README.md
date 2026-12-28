# QueueClock

This minimal Swift package exercises GitHub's single-job rerun API. The first CI attempt deliberately lacks a test receipt. A later attempt receives the fixture on the same commit. The Linux fixture check runs independently, while the smoke check depends on Swift.

There are no real external service calls, deployment targets or additional secrets. The Swift job runs real steps on macOS, so MacQueue should classify its initial failure as an execution failure and decline a runner-acquisition retry. The operator can request one explicit job-level rerun as a separate test of GitHub's behavior.

Run `swift test` locally. With `GITHUB_RUN_ATTEMPT=1 swift test` one assertion is expected to fail. With `GITHUB_RUN_ATTEMPT=2 swift test` both tests should pass.
