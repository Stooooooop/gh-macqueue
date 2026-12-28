# MacQueue 1.1

[下载最新版本](https://github.com/Stooooooop/gh-macqueue/releases/latest) · [English](README.md) · [完整工作流示例](docs/macqueue.yml) · [判断规则及案例来源](docs/evidence.md) · [MIT](LICENSE)

面向 GitHub Actions 的本地 macOS 构建诊断工具。它读取作业和检查批注，把未分配机器、实际执行异常、其他取消和证据不足的任务分开。无需安装服务或申请大模型密钥。

| 使用场景 | 入口 |
| --- | --- |
| 打开就看，不想安装 | 下载 [MacQueue.html](https://github.com/Stooooooop/gh-macqueue/releases/latest/download/MacQueue.html) 后双击打开 |
| 日常排查自己的构建 | 安装 GitHub CLI 扩展，运行 `gh macqueue scan` |
| 在对话中排查 | 安装 [Codex Skill](skills/macqueue/SKILL.md) 后调用 `$macqueue` |
| 每次 CI 结束后自动给建议 | 复制 [Action 工作流](docs/macqueue.yml) |
| 一个作业未分配，想判断能否重试 | 执行 `gh macqueue rescue` 做只读预检 |

## 先用一分钟试一下

1. 双击 **MacQueue.html**，也可以用近期版本的 Chrome、Edge、Firefox 或 Safari 打开。不要在仅显示源码的文本预览器里操作。页面启动时不访问网络。
2. 默认示例是 3 个公开案例的节选。点第二行 orca，逐项展开尝试，第三次缺少那次明确报错的完整证据，第四次已经通过。试用「标签对比」「生成工单」「导出报告」。
3. 把 `examples/synthetic-mixed.json` 拖到页面。它是虚构的混合故障样例，有 6 个作业，其中 5 个符合 Mac 标签，恰好 1 个确认未分配。示例仓库和作业链接不指向真实项目。点「返回案例」可重置。
4. 分析实际任务时，粘贴公开仓库的 GitHub Actions 运行链接，点「开始诊断」。例如 [公开运行](https://github.com/gnawbit/tabretake/actions/runs/49755664546)。链接即使指向某次尝试或某个作业，也会查询整条运行。远端记录可能被修改、过期或删除。

页面只向 api.github.com 发送匿名 GET 请求，不要粘贴令牌。离线导入、分析、报告和工单预览不上传数据。导出在浏览器下载目录。工单是可供核对、复制的英文草稿，程序不会发帖或联系支持团队。请先核查是否包含不宜公开的仓库名、作业名、提交 ID、关联 ID 及时间。

## 安装命令行扩展

已安装 Node.js 18+ 和 [GitHub CLI](https://cli.github.com/) 时，可在终端执行以下命令。

```sh
gh auth status
gh extension install Stooooooop/gh-macqueue
gh macqueue demo --json
```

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
2. 将 `workflows: ["CI"]` 中的 CI 改成需要监控的工作流顶层 `name`。正式使用时建议将 `@v1.1.0` 固定为审核过的完整提交 SHA。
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
node macqueue.mjs scan "https://github.com/gnawbit/tabretake/actions/runs/49755664546" --out one.json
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

## 开发和复测

```sh
node build.mjs
node --test tests/*.test.mjs
```

`src/core.mjs` 是共同的判断逻辑。`build.mjs` 生成单文件页面和 Skill 所需的独立脚本。测试使用模拟网络、临时目录和 DOM 替身，不会发起真实重试。详见[贡献指南](CONTRIBUTING.md)和[数据与安全说明](SECURITY.md)。

采用 [MIT 许可证](LICENSE)，允许使用、修改和再分发，请保留版权声明和许可文本。
