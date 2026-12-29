# CaseRelay Regression

[English](README.md) · 简体中文

用 Playwright 执行稳定回归，将单条报告、原生 HTML 和失败附件导出到 [CaseRelay Hub](https://github.com/caserelay/hub)。示例覆盖 [TodoMVC](https://demo.playwright.dev/todomvc/#/) 的 17 个回归场景。

## 快速开始

需要 Node.js ≥ 24.24.0 和 pnpm ≥ 12。默认读取相邻的 `../hub/`。也可设置 `CASERELAY_PROJECT` 指向业务项目根目录，相对路径以 Regression 仓库为基准。

```bash
# 在 regression/ 中执行
pnpm install
pnpm exec playwright install chromium
pnpm test:e2e:dev --list
pnpm test:regression:dev
```

只执行一条可追加 `--grep CASE-0031`。已有 Chrome 时可设置 `PLAYWRIGHT_CHANNEL=chrome`。在 Hub 中运行 `pnpm install` 和 `pnpm docs:dev`，从「报告 → 稳定回归」查看结果。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `pnpm test:e2e:dev` | 仅执行脚本并保留本地 HTML 和 JSON |
| `pnpm reports:playwright` | 导出上一次的测试结果 |
| `pnpm test:regression:dev` | 执行脚本并导出报告 |
| `pnpm ci:regression:prod` | 执行回归、导出报告并调用 Hub 正式环境文档构建，需提前安装 Hub 依赖 |
| `pnpm lint` | 使用 ESLint 检查代码和格式 |
| `pnpm format` | 使用 `eslint-plugin-format` 修复格式 |
| `pnpm check` | 代码规范、类型检查和单测 |

执行命令支持 `:dev`、`:ft`、`:pre`、`:prod` 后缀，也可在基础命令上使用 `--env`。先核对目标再执行正式回归。断言失败时只要本轮产物完整，仍会导出报告并保留失败退出码。

## 项目约定

- 项目在 `config/env/default.json` 提供 `site`，在 `config/env/<环境>.json` 提供 `baseURL`。
- 开发人员在 [tests/e2e/](tests/e2e/) 独立维护脚本。每条测试用 `caseKey` 注解关联用例，例如 `regression/tasks/remove/CASE-0031`。导出时从 `docs/cases/<caseKey>.md` 读取标题。
- Markdown 导出到 `docs/reports/env/<环境>/regression/`，原生报告、附件和 `run.json` 写入 `docs/public/playwright-reports/<环境>/`。默认保留失败 Trace，使用 HTTP Basic 认证时关闭 Trace。

## 持续集成

手动触发 [Playwright regression](.github/workflows/regression.yml) 工作流，默认选择开发环境。下载 `caserelay-reports` 产物后，解压到 Hub 根目录。工作流只读取 Hub 项目数据。

| 配置项 | 作用 |
| --- | --- |
| `CASERELAY_HUB_REPOSITORY` | 目标仓库，默认使用 `caserelay/hub` 的 `main` |
| `CASERELAY_HUB_READ_TOKEN` | 私有 Hub 需要配置的只读密钥 |
| `CASERELAY_DAILY=true` | 开启北京时间每天 02:00 的正式环境回归 |
| `CASERELAY_PUBLISH=true` | 允许从 `main` 自动提交报告到 Hub 的 `main`。另需配置对 Hub 有 Contents 写权限的密钥 `CASERELAY_HUB_TOKEN` |

开启自动发布前先核对报告和 Trace 的内容。Hub 通过变量 `CASERELAY_DOCS_ENV` 选择发布环境，默认 `development`。

## 版本发布

将变更提交到 `main`，确认工作区干净后，在仓库根目录执行以下命令。

```bash
pnpm release
```

`pnpm check` 通过后，`changelogen` 更新 `package.json` 中的版本号和 `CHANGELOG.md`，创建发布提交和带注释的 Git 标签，再将两者推送到远程仓库。该命令不会发布到 npm，也不会创建 GitHub Release。发布版本不会运行 Playwright 回归测试，也不会向 Hub 导出报告。

[MIT](LICENSE)
