# CaseRelay Regression

[English](README.md) · 简体中文

用 Playwright 执行 [TodoMVC](https://demo.playwright.dev/todomvc/#/) 的 17 个稳定回归场景。Regression 与 CaseRelay 插件共用团队数据仓库，从中读取环境配置和用例标题，写回 Markdown 报告。原始报告在 Regression 独立归档，团队可用同一份数据单独构建 [CaseRelay Hub](https://github.com/caserelay/hub)。

## 快速开始

需要 Node.js ≥ 24.24.0 和 pnpm ≥ 12。先将团队数据仓库克隆到与 `regression/` 同级的 `data/` 目录。准备好环境配置和脚本关联的 Markdown 用例后，在 `regression/` 中执行以下命令。

```bash
# 在 regression/ 中执行
pnpm install
pnpm exec playwright install chromium
pnpm test:e2e:dev --list
pnpm test:regression:dev
```

如果数据仓库在其他位置，用 `CASERELAY_PROJECT` 指定仓库根目录。相对路径以 Regression 仓库为基准。本地命令直接读写工作副本，Git 拉取和提交由团队自行处理。

```bash
CASERELAY_PROJECT=../shop-testing pnpm ci:regression:dev --grep CASE-0031
```

```powershell
$env:CASERELAY_PROJECT = '../shop-testing'
pnpm ci:regression:dev --grep CASE-0031
```

已有 Chrome 时可设置 `PLAYWRIGHT_CHANNEL=chrome`。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `pnpm test:e2e:dev` | 仅执行脚本并保留本地 HTML 和 JSON |
| `pnpm reports:playwright` | 将上一次的测试结果导出到数据仓库 |
| `pnpm test:regression:dev` | 执行脚本并导出报告 |
| `pnpm ci:regression:prod` | 执行正式环境回归并导出报告，与 `pnpm test:regression:prod` 等效 |
| `pnpm lint` | 使用 ESLint 检查代码和格式 |
| `pnpm format` | 使用 `eslint-plugin-format` 修复格式 |
| `pnpm check` | 代码规范、类型检查和单测 |

执行命令支持 `:dev`、`:ft`、`:pre`、`:prod` 后缀，也可在基础命令上使用 `--env`。先核对目标再执行正式回归。断言失败时只要本轮产物完整，仍会导出报告并保留失败退出码。

`ci:regression` 与 `test:regression` 都只执行测试和导出报告。数据仓库无需安装 Node.js 依赖或提供文档构建脚本。团队可在数据仓库的 CI 中独立构建和发布 Hub 站点。

## 数据仓库约定

- 数据仓库在 `config/env/default.json` 提供 `site`，在 `config/env/<环境>.json` 提供 `baseURL`。
- 开发人员在 [tests/e2e/](tests/e2e/) 独立维护脚本。每条测试用 `caseKey` 注解关联用例，例如 `regression/tasks/remove/CASE-0031`。导出时从 `docs/cases/<caseKey>.md` 读取标题。
- 每条已执行的用例在数据仓库的 `docs/reports/env/<环境>/regression/` 下生成一份 Markdown 明细。跳过的用例不生成明细。

### 报告字段

导出器遵循[统一报告格式](https://github.com/caserelay/hub/blob/main/docs/guide/report-format.md)。每份明细写入 `source: script` 和 `tool: Playwright`。脚本扩展字段 `testLocation` 记录文件和行号，`attempts` 统计包括首次执行在内的总次数。公共字段 `duration` 记录最后一次执行的毫秒数，重试后通过记为 `FLAKY`。可选的 `reportUrl` 指向原始测试。导出时省略插件的批次编号、复测关联和规则快照。

[本地校验器](./scripts/reports/report-fields.ts)与 [Hub 的字段定义](https://github.com/caserelay/hub/blob/main/.vitepress/shared/report-fields.ts)保持同步。导出报告只需接入数据仓库。

## 原始报告

每次导出时，Regression 将原生 HTML、附件和 `run.json` 保存到本仓库的 `report-archive/<环境>/<运行编号>/`。该目录由 Git 忽略。重复导出同一次运行会复用归档并更新对应的 Markdown 文件。默认保留失败 Trace，使用 HTTP Basic 认证时关闭 Trace。

在本地导出或使用自建报告服务器时，可将 `CASERELAY_REPORT_BASE_URL` 设为托管 `report-archive/` **目录内容**的 HTTP(S) 地址。可以包含子路径，不能包含账号密码、查询参数或片段。

```bash
# Bash
CASERELAY_REPORT_BASE_URL=https://reports.example.com/qa/ pnpm test:regression:dev
```

```powershell
# PowerShell
$env:CASERELAY_REPORT_BASE_URL = 'https://reports.example.com/qa/'
pnpm test:regression:dev
```

导出器将 `https://reports.example.com/qa/development/<运行编号>/index.html#?testId=<测试编号>` 写入 `reportUrl`。将本次归档按相同的目录结构发布到报告服务器后，在 Hub 报告详情点击「查看原始报告」即可定位到对应测试。配置地址只生成链接，导出器不会向该地址上传文件。

本地导出时如果未配置此变量，Hub 会展示测试结果并隐藏原始报告按钮。本地可用 `pnpm exec playwright show-report` 查看最近一次运行。想给最近一次结果补上链接，在下一次测试前设置变量并重新运行 `pnpm reports:playwright`。

## 持续集成

### 连接团队数据仓库

首次运行 [Playwright regression](.github/workflows/regression.yml) 前，在 Regression 仓库的 **Settings → Secrets and variables → Actions** 中配置以下变量和密钥。工作流将 Regression 源码检出到 `regression/`，将团队数据仓库的 `main` 分支检出到同级的 `data/` 目录。

| 名称 | 类型 | 用途 |
| --- | --- | --- |
| `CASERELAY_DATA_REPOSITORY` | Variable | 必填，格式为 `组织名/仓库名`，例如 `company/shop-testing` |
| `CASERELAY_DATA_READ_TOKEN` | Secret | 私有数据仓库需要具有 Contents 读取权限的密钥。公开仓库默认使用工作流令牌 |
| `CASERELAY_PUBLISH` | Variable | 设为 `true` 后，允许从 Regression 的 `main` 分支自动回写 Markdown 报告。默认关闭 |
| `CASERELAY_DATA_TOKEN` | Secret | 仅自动回写时需要，单独配置对数据仓库具有 Contents 写权限的密钥 |

从旧配置迁移时，请将 `CASERELAY_HUB_*` 变量和密钥更新为对应的 `CASERELAY_DATA_*` 配置。本地默认目录已改为 `../data`，沿用原目录时请显式设置 `CASERELAY_PROJECT`。

### 启用 GitHub Pages

1. 在 **Regression** 仓库的 **Settings → Pages** 中将发布源设为 **GitHub Actions**。允许 `main` 部署到 `github-pages` 环境，并确保工作流有权写入 `gh-pages` 分支。发布前请确认站点和仓库的访问范围适合共享本次截图、Trace 等数据。
2. 留空 `CASERELAY_REPORT_BASE_URL`，在 `main` 上手动运行 [Playwright regression](.github/workflows/regression.yml)，选择目标环境，默认为 `development`。
3. 从工作流摘要打开部署地址。[默认站点](https://caserelay.github.io/regression/) 按环境展示批次，最新的排在最前。在 Hub 点击「查看原始报告」可通过 `reportUrl` 直达 `<Pages 地址>/<环境>/<运行编号>/index.html#?testId=<测试编号>`。

工作流首次运行时自动创建专用的 `gh-pages` 分支。源码留在 `main`，`gh-pages` 保存索引、原生 HTML、`run.json` 和附件。每次归档后，由 [GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) 部署完整站点。断言失败时仍会发布完整报告，测试任务保留失败状态。任务取消、缺少完整报告或从其他分支运行时跳过部署。

### 保留批次

在 **Settings → Secrets and variables → Actions → Variables** 中设置仓库变量 `CASERELAY_REPORT_RETENTION`。每次部署都按 `run.json` 的开始时间对各环境分别排序和清理。重复发布同一批次只占一个名额。

| 变量值 | 每个环境保留的批次数 |
| --- | --- |
| 不设置 | 各保留最近 10 批 |
| `15` | 各保留最近 15 批 |
| `{"default":10,"development":5,"production":20}` | 开发环境 5 批，正式环境 20 批，其他环境 10 批 |

数量必须是正整数，配置无效时会在清理前停止发布。过期批次会从站点和 `gh-pages` 最新目录中移除，旧提交仍保留文件。Trace 较大时，可根据 [GitHub Pages 容量限制](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) 调低数量。

### 报告回写与其他配置

| 配置项 | 作用 |
| --- | --- |
| `CASERELAY_PAGES=false` | 关闭 Pages 部署，停止更新 `gh-pages` |
| `CASERELAY_REPORT_BASE_URL` | 改用外部报告服务器，跳过 Pages 部署。需自行上传原始报告并管理保留期限 |
| `CASERELAY_DAILY=true` | 开启北京时间每天 02:00 的正式环境回归 |

自动回写会重新检出数据仓库最新的 `main`，只提交稳定回归的 Markdown 报告。启用 Pages 时，工作流等待部署成功后再回写，同时移除旧报告中指向本站过期批次的 `reportUrl`，保留历史结果和其他来源的链接。`CASERELAY_PUBLISH` 只控制报告回写，Pages 部署单独控制。

手动导入时，将工作流产物 `caserelay-reports` 解压到数据仓库根目录，按需清理过期链接。`caserelay-native-reports` 包含本次原始 HTML 报告及附件，请保留环境和运行编号目录。

## 版本发布

将变更提交到 `main`，确认工作区干净后，在仓库根目录执行以下命令。

```bash
pnpm release
```

`changelogen` 更新 `package.json` 中的版本号和 `CHANGELOG.md`，创建发布提交和带注释的 Git 标签，再将两者推送到远程仓库。该命令不会发布到 npm，也不会创建 GitHub Release。发布版本不会运行 Playwright 回归测试，也不会向数据仓库导出报告。

[MIT](LICENSE)
