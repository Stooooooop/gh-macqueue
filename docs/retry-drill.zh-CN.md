# Swift 作业排了 15 分钟，值得重试吗？

[English](retry-drill.md) · [Swift 示例源码](https://github.com/Stooooooop/gh-macqueue/tree/92da04ae253cce0cd5adfe66d8bbd03282d165d8/demo/QueueClock) · [演练工作流](https://github.com/Stooooooop/gh-macqueue/blob/92da04ae253cce0cd5adfe66d8bbd03282d165d8/.github/workflows/queue-demo.yml) · [GitHub 运行记录](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717)

**这次值得。** 2026 年 12 月 28 日，我们在 GitHub Actions 上运行了一个 Swift 包。首次尝试等了 15 分 01 秒，没有执行任何步骤。对该作业发起一次定向重试后，同一提交的两项 Swift 测试全部通过，依赖它的下游检查也通过了。

## 怎样判断

下表使用北京时间。独立的 Linux 检查与 Swift 并行，下游检查依赖 Swift 测试通过。

| 时间 | 发生了什么 | 处理方式 |
| --- | --- | --- |
| 20:36:32 | GitHub 创建了 [macOS ARM 作业](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717/job/161731973889)，标签为 `macos-15`。 | [继续等待](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296808572/job/161733554327)。排队中出现零步骤还不能判定故障。 |
| 20:51:33 | GitHub 在 901 秒后取消作业。Runner ID 为 0，步骤数为 0，Checks 明确报告托管机器没有领取作业，并给出容量提示。 | [CLI 预检与 Action 诊断](https://github.com/Stooooooop/gh-macqueue/actions/runs/52300026356/job/161744360945) 找到唯一候选。 |
| 21:00:19 | 核对工作流和下游影响后，通过 GitHub 单作业接口提交一次重试。[第二次尝试](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717/job/161744771028) 指向[相同提交](https://github.com/Stooooooop/gh-macqueue/commit/92da04ae253cce0cd5adfe66d8bbd03282d165d8)。 | 等待机器。两轮之间核查与操作的时间不计入排队。 |
| 21:10:23 至 21:11:04 | 第二次尝试从创建到启动用时 10 分 04 秒，之后用 41 秒完成。Apple Swift 6.1.2 在 arm64 上执行两项测试，全部通过。 | [标记为已恢复](https://github.com/Stooooooop/gh-macqueue/actions/runs/52302207492/job/161751609235)，没有给出新的重试候选。 |
| 21:11:16 | [下游检查](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717/job/161750890081)通过。 | 整条工作流成功。 |

独立的 Linux 检查在第二次尝试中有了新的作业 ID，但起止时间和每一步的时间都与首轮相同，符合复用原结果的情况。只统计作业 ID 会高估实际执行次数。

## 哪些是模拟的

[Swift 测试夹具](https://github.com/Stooooooop/gh-macqueue/blob/92da04ae253cce0cd5adfe66d8bbd03282d165d8/demo/QueueClock/Tests/QueueClockTests/DurationTests.swift)在 `GITHUB_RUN_ATTEMPT=1` 时故意缺少一条回执。ARM 首轮真实遇到了分配故障，代码根本没有运行。第二次尝试按设计提供回执，再次执行相同提交。

我们把完全相同的 Swift 源码放到 [Intel Mac 对照作业](https://github.com/Stooooooop/gh-macqueue/actions/runs/52300611856/job/161746287665) 上。它拿到机器并编译成功，随后按预设触发断言错误，两项测试中有一项失败。[对照诊断](https://github.com/Stooooooop/gh-macqueue/actions/runs/52302207492/job/161751608743) 返回 `inspect-steps`，确认未分配次数为 0。该作业只运行一次。两条记录无法用来比较 ARM 和 Intel 的可用率。

线上执行了已发布的 `gh macqueue rescue` 只读预检。核对目标作业、分支头、提交、尝试次数和依赖关系后，单独调用 [GitHub 单作业重试接口](https://docs.github.com/en/rest/actions/workflow-runs#re-run-a-job-from-a-workflow-run)。Action 和 Skill 都没有写入权限需求。本次未使用命令行的交互式 `--execute` 发起线上请求，也无法保证每次重试都能分配机器。

## 终端确认有没有生效

我们另外在本地伪终端中运行真实的 `rescue --execute` 命令。测试使用虚构的仓库和作业，将 `gh` 替换为本地请求记录器，不继承账号凭据，也不访问网络。输入错误编号时记录到 0 次写请求。正确确认后，程序复查分支头，只记录到 1 次单作业重试请求。在 macOS 或 Linux 上安装 Node.js 和 Python 3 后，执行 `python3 tests/terminal-retry.py` 即可复现。

## 离线复查

下载[当前源码包](https://github.com/Stooooooop/gh-macqueue/archive/refs/heads/main.zip)后，使用 Node.js 18+ 在项目根目录执行下列命令，无需登录 GitHub。

```sh
node macqueue.mjs inspect examples/swift-retry.json --json
node macqueue.mjs inspect examples/swift-assertion.json --json
```

| 快照 | macOS 尝试次数 | 确认未分配 | 最终任务状态 |
| --- | ---: | ---: | --- |
| [ARM 定向重试](../examples/swift-retry.json) | 2 | 1 | 已恢复 |
| [Intel 断言错误](../examples/swift-assertion.json) | 1 | 0 | 执行后失败 |

也可将两份 JSON 同时拖入[离线网页](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html)。快照由[公开工作流](https://github.com/Stooooooop/gh-macqueue/actions/runs/52302207492)使用已发布版本导出，清除了故障关联 ID，保留诊断所需的元数据和标志位。线上记录可能过期，快照仅供复查。
