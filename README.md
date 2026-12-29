# CaseRelay Regression

English · [简体中文](README.zh.md)

Playwright regression tests for [CaseRelay Hub](https://github.com/caserelay/hub). Run the [TodoMVC](https://demo.playwright.dev/todomvc/#/) examples, then open the exported case reports and native Playwright HTML in Hub.

## Quick start

Use Node.js ≥ 24.24.0 and pnpm ≥ 12. Keep `regression/` and `hub/` side by side or set `CASERELAY_PROJECT` to the project root. Relative paths resolve from this repository.

```bash
# Run from regression/
pnpm install
pnpm exec playwright install chromium
pnpm test:e2e:dev --list
pnpm test:regression:dev
```

For a single case, append `--grep CASE-0031`. To view the results, run `pnpm install` and `pnpm docs:dev` in Hub. You can also use an installed Chrome with `PLAYWRIGHT_CHANNEL=chrome`.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm test:e2e:dev` | Run Playwright and keep local HTML and JSON output |
| `pnpm reports:playwright` | Export the last run to the configured project |
| `pnpm test:regression:dev` | Run tests and export reports |
| `pnpm ci:regression:prod` | Run tests, export reports and invoke the project's production docs build. Install Hub dependencies first |
| `pnpm lint` | Check code and formatting with ESLint |
| `pnpm format` | Apply formatting with `eslint-plugin-format` |
| `pnpm check` | Lint, check types and run unit tests |

Test and CI commands accept `:dev`, `:ft`, `:pre` and `:prod` or an explicit `--env` on the base command. Verify the target before running against production. Failed assertions still produce reports when the output is complete. The process preserves a failing exit code.

## Project layout

- The project supplies `config/env/default.json` and `config/env/<environment>.json`. Use `site` and `baseURL` to identify the target.
- Maintain [tests/e2e/](tests/e2e/) independently of Markdown. Each test has a `caseKey` annotation such as `regression/tasks/remove/CASE-0031`. The exporter reads its title from `docs/cases/<caseKey>.md`.
- The exporter writes Markdown to `docs/reports/env/<environment>/regression/` and HTML, attachments and `run.json` to `docs/public/playwright-reports/<environment>/`. Failure traces are disabled when using HTTP Basic authentication.

## GitHub Actions

Run [Playwright regression](.github/workflows/regression.yml) manually. The default target is development. Download the `caserelay-reports` artifact into the Hub root. The workflow only needs Hub's data files.

| Setting | Behavior |
| --- | --- |
| `CASERELAY_HUB_REPOSITORY` | Hub repository, defaults to `caserelay/hub` on `main` |
| `CASERELAY_HUB_READ_TOKEN` | Optional read-only secret for a private Hub |
| `CASERELAY_DAILY=true` | Opt in to production regression at 18:00 UTC daily |
| `CASERELAY_PUBLISH=true` | Enable report commits from `main` to Hub's `main`. Provide a separate `CASERELAY_HUB_TOKEN` secret with Contents write access to Hub |

Review the contents of traces and reports before enabling automatic publication. In Hub, set `CASERELAY_DOCS_ENV` to the environment to publish. It defaults to `development`.

## Release

Commit your changes to `main`, then run the following command from a clean working tree at the repository root.

```bash
pnpm release
```

After `pnpm check` passes, `changelogen` bumps the version in `package.json`, updates `CHANGELOG.md`, creates a release commit and an annotated Git tag, and pushes both to the remote. This command skips npm publication and GitHub Releases. It does not run the Playwright regression suite or export reports to Hub.

[MIT](LICENSE)
