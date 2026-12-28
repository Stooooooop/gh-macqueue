[![MacQueue 如何判断 macOS 构建是否真正启动](docs/assets/macqueue-cover.jpg)](https://stooooooop.github.io/gh-macqueue/?lang=zh)

[![CI](https://github.com/Stooooooop/gh-macqueue/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Stooooooop/gh-macqueue/actions/workflows/ci.yml?query=branch%3Amain) · [English](README.md) · [**在线体验**](https://stooooooop.github.io/gh-macqueue/?lang=zh) · [下载离线版](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html) · [命令行](#安装命令行扩展) · [Codex Skill](#安装-codex-skill) · [GitHub Action](#接入-github-action) · [MIT](LICENSE)

**Xcode 构建排了很久，最后被取消，连一行编译日志都没有。还值得重跑吗？**

MacQueue 帮你排查 GitHub Actions 上的 macOS 构建。粘贴运行链接，它会逐次核对 Runner 分配情况、执行步骤和 Checks 批注，告诉你该继续等、检查哪次运行，还是值得预检一次重试。

[![实测回放。首次等待 15 分 01 秒仍未拿到机器，手动重试后通过。对照组已运行测试并触发断言失败。](docs/assets/macqueue-zh.gif)](https://stooooooop.github.io/gh-macqueue/?lang=zh&case=retry)

[**回放 Swift 重试**](https://stooooooop.github.io/gh-macqueue/?lang=zh&case=retry) · [对比测试失败](https://stooooooop.github.io/gh-macqueue/?lang=zh&case=test) · [查看运行记录与判断依据](docs/retry-drill.zh-CN.md)

## 先用一分钟试一下

1. 打开[在线诊断页](https://stooooooop.github.io/gh-macqueue/?lang=zh)，无需注册或安装。点「Swift 重试成功」，展开第 1 次尝试，可看到等待 15 分 01 秒、步骤为零和未分配报错。同一提交手动重试后，两项测试均通过。
2. 点「测试失败」看对照实验。这台 Intel Mac 有 6 个步骤记录，测试按设计触发断言失败，应先检查失败步骤。所有案例都是本地回放，不会重新运行 CI。
3. 要查自己的公开项目，从 GitHub 仓库的 **Actions** 打开一次具体运行，复制带有 `/actions/runs/数字` 的链接，粘贴后点「开始诊断」。也可以用[演练运行链接](https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717)。
4. 私有项目或遇到 API 限流时，用 [GitHub CLI](#安装命令行扩展) 在本机生成快照，再拖入页面。可[下载单文件网页](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html)离线查看。右上角可切换中文和英文。

| 看到的情况 | 建议 |
| --- | --- |
| 任务仍在排队 | 查看并发、审批和 Runner 标签，等待最终结果。 |
| 没有分配机器、步骤为零，且 Checks 明确报告领取失败 | [预检一次重试](#手工重试的边界)，先核对下游影响。 |
| 已记录编译或测试步骤 | 检查第一个出错的步骤。 |
| 步骤为空，但缺少 Checks 证据 | 核对读取权限和取消原因，暂不重试。 |
| 同一任务后来通过 | 已恢复，保留时间记录即可。 |

网页只在你主动查询时向 GitHub 发送匿名读取请求。无需上传日志或提供大模型密钥。分享导出文件前，请先检查仓库名、作业名、提交 ID 和关联 ID。

## 安装命令行扩展

安装 Node.js 18+ 和 [GitHub CLI](https://cli.github.com/)。先执行 `gh auth status`，若尚未登录，请运行 `gh auth login` 并选择 github.com。

```sh
gh extension install Stooooooop/gh-macqueue
gh macqueue demo --lang zh
```

示例中共有 3 个任务、10 次尝试，7 次未分配，2 个任务后来恢复。把下面的网址换成自己的运行链接，可以生成网页可读的快照。

```sh
gh macqueue scan "https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717" --out run.json --lang zh
```

命令行跟随系统语言。用 `--lang en` 或 `--lang zh` 指定本次语言，也可设置 `MACQUEUE_LANG=zh`。JSON 字段与状态码保持不变。已有扩展可执行 `gh extension upgrade macqueue`。

也可以直接在解压后的项目根目录执行 `gh extension install .`，安装后需保留该目录。下文中的 `node macqueue.mjs` 均可换成 `gh macqueue`。首次使用可离线运行 `node macqueue.mjs demo`，无需安装扩展。

## 安装 Codex Skill

以下命令二选一。第一条安装到个人目录 `~/.agents/skills/macqueue`。第二条安装到当前目录的 `.agents/skills/macqueue`，需要先进入目标项目。同名目录已存在时会退出，避免覆盖本地改动。

```sh
gh macqueue install-skill --user
gh macqueue install-skill --project
```

也可以在[版本发布页](https://github.com/Stooooooop/gh-macqueue/releases/latest)单独下载 Skill 压缩包，将解压出的 `macqueue` 目录复制到 `~/.agents/skills/`。安装后若没有自动识别，重新打开 Codex 会话。可以这样试用。

> $macqueue 回放内置案例，解释哪些任务后来恢复了，哪些还需要人工核对。

> $macqueue 检查 https://github.com/OWNER/REPO/actions/runs/123456789 ，告诉我是机器未分配还是代码执行异常，能否重试。

Skill 自带只读脚本，联网时仍需登录 GitHub CLI。它会给出证据和预检命令。需要更新时先执行 `gh extension upgrade macqueue`，核查并移走原有的 Skill 目录，再重新安装。

## 接入 GitHub Action

1. 将 [docs/macqueue.yml](docs/macqueue.yml) 复制到目标仓库默认分支的 `.github/workflows/macqueue.yml`。
2. 将 `workflows: ["CI"]` 中的 CI 改成需要监控的工作流顶层 `name`。正式使用时建议将 `@v1.2.0` 固定为审核过的完整提交 SHA。
3. 等待目标工作流结束，也可在 Actions 页手动启动诊断，填入本仓库的运行 ID。
4. 打开 MacQueue diagnosis 的 Summary，查看当前结论、作业链接、步骤数和 Checks 覆盖情况。

Action 在 Linux 上运行，不拉取被检查工作流的源码或产物，无需配置额外令牌。示例只申请 Actions、Checks 和 Contents 读取权限，使用内置 `github.token`。Action 本身成功仅表示分析已完成。输出字段如下。

| 输出 | 含义 |
| --- | --- |
| `decision` | `preflight` 可做本地预检，`review` 需人工核查，`inspect-steps` 查执行步骤，`wait` 等待，`recovered` 已恢复，`clear` 无待处理的确认故障，`incomplete` 证据不足，`out-of-scope` 无目标作业 |
| `confirmed` | 确认未分配的尝试次数 |
| `active`、`recovered`、`uncertain` | 最近一次仍未分配、已恢复、待核实的任务数 |
| `candidate-job-id` | 可做本地预检的作业 ID，其他情况留空 |

## 私有仓库、近期抽查和监看

命令行需要 Node.js 18+。本地演示与快照分析零依赖。联网采集需要安装 [GitHub CLI](https://cli.github.com/) 并用有权访问相应仓库的身份登录 github.com。读取作业需要 Actions 读取权限，读取批注还需要 Checks 读取权限。当前只支持 github.com。网页和命令行使用同一份诊断规则。

在解压目录的终端执行。所有占位符替换成实际值。用引号包住含查询串的 URL。输出文件若已存在会拒绝覆盖。

```sh
node macqueue.mjs demo
node macqueue.mjs inspect examples/synthetic-mixed.json --md mixed.md
gh auth status
node macqueue.mjs scan "https://github.com/Stooooooop/gh-macqueue/actions/runs/52296342717" --out one.json
node macqueue.mjs audit OWNER/REPO --limit 10 --out recent.json --md recent.md
node macqueue.mjs watch RUN_URL --out final.json
```

- `scan` 接收 1–30 个运行链接，按运行去重。多个链接用空格隔开。
- `audit` 取最近 30 天内已结束的最新 1–30 条运行，默认 10 条。抽样先按运行时间选取，再看是否包含 macOS。不会扫描所有历史。
- `watch` 在前台每分钟检查一条运行，最多 30 次，结束或到达上限时抓取快照。按 Ctrl+C 停止。监看不触发重试。
- `--json` 单独使用，输出给程序读取的结构化诊断摘要。此摘要不能作为快照导入。
- `--out` 生成精简 JSON。可在页面导入多个文件，总大小上限 16 MB、最多 30 个文件、合计最多 100 条运行。同一运行的不同快照请分开查看。可在本地查看原始 JSON 结构样例，只有 `repo`、`id` 和 `jobs` 的组合才有足够的归属信息，裸 Jobs 响应需补上前两项以及每项对应的 `annotations` 数组。
- `--md` 导出 Markdown，包含标签汇总与每次尝试的证据。快照不会保存令牌、Runner 名称、步骤正文或批注全文。会保留仓库和作业标识、时间、错误标记与符合格式的 GitHub Correlation ID。

## 手工重试的边界

网页、Skill 和 Action 对 GitHub 均为只读。在本地终端可用 `rescue` 自动选择唯一候选，仅接受运行主页链接，去掉 job 和 attempts 后缀。也可用 `retry` 指定 API 返回的作业 ID 和 40 位提交 SHA。

```sh
node macqueue.mjs rescue RUN_URL
node macqueue.mjs retry RUN_URL --job JOB_ID --sha FULL_SHA
```

默认只做预检。只有确认工作流可重复执行、了解费用和所有下游影响后，才可在该命令末尾加入 `--execute`，并在交互终端输入屏幕要求的仓库及作业编号。还需要读取分支/标签和写入 Actions 的权限。程序会在确认后重新查询，最多调用一次指定作业的重试接口，不会自动重复提交，也不接受本地快照授权。

只放行首次尝试、最近 30 天、当前仓库分支 push、提交仍在分支头、检查证据完整且其他作业无异常的候选。存在同名标签、其他失败、状态变化、常见发布或部署字样时会拒绝。**GitHub 也可能运行该作业的下游，并使用最初触发者的权限。** 名称筛查无法识别任意脚本的副作用，最终核查至发送请求之间仍有并发变化的可能。仓库存在高风险下游时只使用只读功能。网络超时后先查看 Actions，不要直接重试。

## 读懂结果

- 确认未分配需要符合 macOS 或 Xcode 版本标签、作业已终止、机器字段显示未分配、步骤数组为空且检查批注明确指向 hosted runner 未领取作业。只见容量警告、步骤字段缺失或批注读取受阻时不会确认。显式 self-hosted 标签被排除。
- 按同一运行、作业名和标签集合匹配尝试，遇到尝试号缺失或同一轮重名则拆开。已恢复表示该次运行中此前出现过确认未分配，而最后一次观察到的作业已通过。没有执行线程级追踪，不承诺推断平台故障根因。
- 每条运行最多 5,000 条作业。网页和重试预检最多检查 30 个候选，命令行采集和 Action 最多 100 个。单作业只读取前 100 条批注，达到上限时保守降级。遇到 GitHub 匿名限流、CORS 限制或私有仓库，请使用已登录的命令行采集。没有网络时仍可查看自带案例和已有快照。
- 工具不会分配新机器、缩短 GitHub 队列、绕过质量检查或计算实际账单。

## 案例与反馈

- [三个公开案例](examples/public-cases.json)展示了 10 次尝试中的 7 次分配失败，有 2 个任务在后续尝试中通过。[查看数据来源和限制](docs/evidence.md#sample-provenance)。
- [混合故障示例](examples/synthetic-mixed.json)中有 5 个符合条件的任务，只有 1 个确认未分配，适合练习如何区分相似故障。

如果它帮你判断了该不该重跑，可以点个 **Star**，方便下次找到。有误判时欢迎带着公开运行链接或脱敏示例[提交 Issue](https://github.com/Stooooooop/gh-macqueue/issues/new)。请勿上传私有日志和访问令牌。

## 开发和复测

```sh
node build.mjs
node --test tests/*.test.mjs
```

`src/core.mjs` 是共同的判断逻辑。`build.mjs` 生成单文件页面和 Skill 所需的独立脚本。测试使用模拟网络、临时目录和 DOM 替身，不会发起真实重试。详见[贡献指南](CONTRIBUTING.md)和[数据与安全说明](SECURITY.md)。

采用 [MIT 许可证](LICENSE)，允许使用、修改和再分发，请保留版权声明和许可文本。
