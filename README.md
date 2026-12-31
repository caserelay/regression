# CaseRelay Regression

English · [Simplified Chinese](README.zh.md)

Run [TodoMVC](https://demo.playwright.dev/todomvc/#/) tests with Playwright using the same data repository as the CaseRelay plugin. Regression reads environment settings and case titles, writes Markdown results back to the data repository and keeps native reports in Regression. The team can build [CaseRelay Hub](https://github.com/caserelay/hub) separately from that data.

## Quick start

Use Node.js ≥ 24.24.0 and pnpm ≥ 12. Check out the team's data repository alongside `regression/` as `../data`. It needs only environment settings and the Markdown cases referenced by the tests. All commands run in `regression/`.

```bash
# Run from regression/
pnpm install
pnpm exec playwright install chromium
pnpm test:e2e:dev --list
pnpm test:regression:dev
```

For another checkout location, set `CASERELAY_PROJECT` to its root. Relative paths resolve from Regression. These commands use the local checkout and leave Git operations to you.

```bash
CASERELAY_PROJECT=../shop-testing pnpm ci:regression:dev --grep CASE-0031
```

```powershell
$env:CASERELAY_PROJECT = '../shop-testing'
pnpm ci:regression:dev --grep CASE-0031
```

Use `PLAYWRIGHT_CHANNEL=chrome` to run with an installed Chrome.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm test:e2e:dev` | Run Playwright and keep local HTML and JSON output |
| `pnpm reports:playwright` | Export the last run to the data repository |
| `pnpm test:regression:dev` | Run tests and export reports |
| `pnpm ci:regression:prod` | Run production regression and export reports, just like `pnpm test:regression:prod` |
| `pnpm lint` | Check code and formatting with ESLint |
| `pnpm format` | Apply formatting with `eslint-plugin-format` |
| `pnpm check` | Lint, check types and run unit tests |

Test and CI commands accept `:dev`, `:ft`, `:pre` and `:prod` or an explicit `--env` on the base command. Verify the target before running against production. Failed assertions still produce reports when the output is complete. The process preserves a failing exit code.

Both `ci:regression` and `test:regression` run tests and export reports. The data repository needs no Node.js dependencies or documentation build scripts. Its CI can build and publish the team site independently.

## Data repository

- The data repository supplies `config/env/default.json` and `config/env/<environment>.json`. Use `site` and `baseURL` to identify the target.
- Maintain [tests/e2e/](tests/e2e/) independently of Markdown. Each test has a `caseKey` annotation such as `regression/tasks/remove/CASE-0031`. The exporter reads its title from `docs/cases/<caseKey>.md`.
- Each completed test writes a Markdown result under `docs/reports/env/<environment>/regression/` in the data repository. Skipped tests have no detail file.

### Report fields

The exporter follows the [shared report format](https://github.com/caserelay/hub/blob/main/docs/guide/report-format.md). Each detail uses `source: script` and `tool: Playwright`. The script fields are `testLocation` (file and line) and `attempts` (including the initial run). The shared `duration` is the final attempt's time in milliseconds. A success after retries is `FLAKY`. The optional `reportUrl` opens the original test. Plugin batch IDs, retest links, and rule snapshots are omitted.

Keep [the local validator](./scripts/reports/report-fields.ts) in sync with [Hub's canonical copy](https://github.com/caserelay/hub/blob/main/.vitepress/shared/report-fields.ts). Exporting reports requires only the data repository.

## Native reports

Each export saves a snapshot of the HTML report, attachments and `run.json` under `report-archive/<environment>/<run-id>/` in Regression. The directory is ignored by Git. Repeating an export for the same run reuses its archive and updates the same Markdown files. The runner keeps traces on failure unless HTTP Basic authentication is enabled.

For local exports or an external report server, set `CASERELAY_REPORT_BASE_URL` to the HTTP(S) directory serving the **contents** of `report-archive/`. The address may include a path prefix. Omit credentials, query parameters and fragments.

```bash
# Bash
CASERELAY_REPORT_BASE_URL=https://reports.example.com/qa/ pnpm test:regression:dev
```

```powershell
# PowerShell
$env:CASERELAY_REPORT_BASE_URL = 'https://reports.example.com/qa/'
pnpm test:regression:dev
```

The exporter sets `reportUrl` to `https://reports.example.com/qa/development/<run-id>/index.html#?testId=<test-id>`. Host each run on your report server with its directory structure intact. The exporter only writes files and links. It never uploads to the configured URL.

For local exports without this setting, Hub displays the result without a native report link. You can still open the latest local run with `pnpm exec playwright show-report`. To add links to the latest run, set the variable and repeat `pnpm reports:playwright` before running another test.

## GitHub Actions

### Connect the team repository

In the Regression repository, open **Settings → Secrets and variables → Actions**. Set the data repository before running [Playwright regression](.github/workflows/regression.yml). The workflow checks out Regression and the data repository's `main` branch side by side.

| Name | Type | Purpose |
| --- | --- | --- |
| `CASERELAY_DATA_REPOSITORY` | Variable | Required `owner/repository`, for example `company/shop-testing` |
| `CASERELAY_DATA_READ_TOKEN` | Secret | Contents read access to a private data repository. Public repositories use the workflow token by default |
| `CASERELAY_PUBLISH` | Variable | Set to `true` to push Markdown reports from Regression's `main` branch. Off by default |
| `CASERELAY_DATA_TOKEN` | Secret | Separate token with Contents write access to the data repository, required only for automatic publishing |

For existing workflows, replace the old `CASERELAY_HUB_*` settings with the corresponding `CASERELAY_DATA_*` settings. Local checkouts now default to `../data`. Set `CASERELAY_PROJECT` explicitly to keep an existing path.

### Set up GitHub Pages

1. In the **Regression** repository, open **Settings → Pages** and choose **GitHub Actions** as the source. Allow `main` to deploy to the `github-pages` environment and the workflow token to write to `gh-pages`. Review who can access the site and repository before publishing screenshots and traces.
2. Leave `CASERELAY_REPORT_BASE_URL` unset. Run [Playwright regression](.github/workflows/regression.yml) from `main` and select an environment. The default is `development`.
3. Open the deployment URL in the workflow summary. The [default site](https://caserelay.github.io/regression/) groups runs by environment, newest first. Hub's `reportUrl` opens the individual test at `<pages-url>/<environment>/<run-id>/index.html#?testId=<test-id>`.

The workflow creates a dedicated `gh-pages` branch on first use, merges each batch into the archive and deploys the complete snapshot through [GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). Keep source code on `main`. The archive includes the index, HTML reports, `run.json` and attachments. A failed assertion still publishes a complete report and leaves the test job failed. Cancelled runs, missing reports and runs on other branches skip deployment.

### Retention

Set `CASERELAY_REPORT_RETENTION` under **Settings → Secrets and variables → Actions → Variables**. Each deployment applies the policy to every environment, ordered by the start time in `run.json`. Repeating a run ID reuses its archive.

| Value | Batches kept per environment |
| --- | --- |
| Unset | Latest 10 in each environment |
| `15` | Latest 15 in each environment |
| `{"default":10,"development":5,"production":20}` | 5 in development, 20 in production and 10 elsewhere |

Use positive integers. Invalid settings stop publication before pruning. Expired directories disappear from the published site and the latest `gh-pages` tree. Earlier Git commits still contain the files. Reduce the limits if large traces approach the [GitHub Pages size limit](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

### Publishing results

| Setting | Behavior |
| --- | --- |
| `CASERELAY_PAGES=false` | Disable Pages deployment and archive updates |
| `CASERELAY_REPORT_BASE_URL` | Use an external report server instead of Pages. Upload the archive separately and manage retention there |
| `CASERELAY_DAILY=true` | Opt in to production regression at 18:00 UTC daily |

Automatic publishing checks out the latest data repository `main` and commits only regression Markdown reports. With Pages enabled it waits for deployment, then removes expired `reportUrl` links to this archive while preserving results and other report sources. Pages deployment is independent of `CASERELAY_PUBLISH`.

For manual import, extract the `caserelay-reports` artifact into the data repository root and remove expired links as needed. The `caserelay-native-reports` artifact contains the current HTML report and attachments under the environment and run directories.

## Release

Commit your changes to `main`, then run the following command from a clean working tree at the repository root.

```bash
pnpm release
```

`changelogen` bumps the version in `package.json`, updates `CHANGELOG.md`, creates a release commit and an annotated Git tag, and pushes both to the remote. This command skips npm publication and GitHub Releases. It does not run the Playwright regression suite or export reports to the data repository.

[MIT](LICENSE)
