import { readReportFields } from '#@@/scripts/reports/report-fields.ts'
import { markdown, readFrontmatter } from '#@@/scripts/frontmatter.ts'
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { projectRoot, runnerRoot } from '#@@/config/project.ts'
import type { JSONReport } from '@playwright/test/reporter'
import minimist from 'minimist'
import { validName, validateEnvironment } from '#@@/config/test-target.ts'
import { reportId, type PlaywrightRun } from '#@@/scripts/reports/run.ts'

const usage = '用法：pnpm reports:playwright'

async function run() {
  const args = minimist(process.argv.slice(2), {
    boolean: 'help',
    unknown(argument) {
      throw new Error(`未知参数：${argument}\n${usage}`)
    },
  })
  if (args.help) {
    console.log(usage)
    return
  }
  if (args._.length) throw new Error(usage)

  await exportReport(runnerRoot)
}

function reportBaseUrl() {
  const base = process.env.CASERELAY_REPORT_BASE_URL?.trim()
  if (!base) return
  const url = URL.parse(base)
  if (
    !url ||
    !/^https?:\/\/[^/?#]/i.test(base) ||
    /[\s\\?#]/.test(base) ||
    url.username ||
    url.password
  )
    throw new Error(
      'CASERELAY_REPORT_BASE_URL 必须是 HTTP(S) 目录地址，不能包含凭据、查询参数或片段。',
    )
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url
}

export async function exportReport(root: string) {
  const htmlReport = join(root, 'playwright-report')
  const summary = join(root, 'test-results/playwright-summary.json')

  if (!existsSync(summary) || !existsSync(join(htmlReport, 'index.html'))) {
    throw new Error('找不到完整的 Playwright 产物，请先运行 pnpm test:e2e。')
  }

  const report: JSONReport = JSON.parse(await readFile(summary, 'utf8'))
  const { site, environment, platform } = report.config.metadata
  if (!validName(site) || !validName(environment))
    throw new Error('Playwright 报告缺少有效的站点名称或环境。')
  type Suite = JSONReport['suites'][number]
  function collect(suite: Suite): Suite['specs'] {
    return [...suite.specs, ...(suite.suites ?? []).flatMap(collect)]
  }
  validateEnvironment(environment)
  const cases = report.suites.flatMap(collect).flatMap((spec) =>
    spec.tests.map((test) => {
      const key = test.annotations.find(
        (a) => a.type === 'caseKey',
      )?.description
      if (
        !key ||
        !/^regression(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){2}\/CASE-\d{4,}$/.test(key)
      )
        throw new Error('缺少有效的 caseKey：' + spec.title)
      return {
        key,
        test,
        testId: spec.id,
        testLocation: spec.file.replaceAll('\\', '/') + ':' + spec.line,
      }
    }),
  )
  const startedAt = new Date(report.stats.startTime).toISOString()
  const id = reportId(startedAt, site, environment)
  const reportRun: PlaywrightRun = {
    id,
    stages: ['regression'],
    site,
    environment,
    startedAt,
    passed: report.stats.expected,
    failed: report.stats.unexpected,
    flaky: report.stats.flaky,
    skipped: report.stats.skipped,
    errors: report.errors.length,
  }
  const base = reportBaseUrl()
  const nativeUrl = base
    ? new URL(
        encodeURIComponent(environment) +
          '/' +
          encodeURIComponent(id) +
          '/index.html',
        base,
      )
    : undefined
  // Validate every case and its report before writing either archive or Markdown.
  const details = []
  for (const { key, test, testId, testLocation } of cases) {
    const result = test.results.at(-1)
    if (!result || result.status === 'skipped') continue
    const status =
      test.status === 'flaky'
        ? 'FLAKY'
        : result.status === 'passed'
          ? 'PASS'
          : result.status === 'interrupted'
            ? 'BLOCKED'
            : 'FAIL'
    const folder = join(
      projectRoot,
      'docs/reports/env',
      environment,
      dirname(key),
    )
    const caseId = key.split('/').at(-1)!
    const file = join(projectRoot, 'docs/cases', key + '.md')
    const { title } = readFrontmatter(await readFile(file, 'utf8'))
    if (typeof title !== 'string' || !title.trim())
      throw new Error('缺少用例标题：' + key)
    const time = new Date(result.startTime).toISOString()
    const filename =
      caseId +
      '_' +
      time.slice(0, 10) +
      '_' +
      time.slice(11, 23).replaceAll(':', '').replace('.', '_') +
      '.md'
    const fields = {
      source: 'script',
      title,
      caseKey: key,
      site,
      environment,
      platform: platform === 'pc' || platform === 'mb' ? platform : undefined,
      executedAt: time,
      tool: 'Playwright',
      testLocation,
      failureReason:
        status === 'BLOCKED'
          ? 'Playwright 执行中断'
          : status === 'FAIL'
            ? result.status === 'timedOut'
              ? '执行超时。'
              : '测试未通过。'
            : undefined,
      status,
      attempts: test.results.length,
      duration: result.duration,
      reportUrl: nativeUrl
        ? nativeUrl.href + '#?testId=' + encodeURIComponent(testId)
        : undefined,
    }
    readReportFields(fields, key.slice(0, key.lastIndexOf('/') + 1) + filename)
    details.push({ folder, filename, content: markdown(fields) })
  }

  const archive = join(root, 'report-archive', environment)
  const target = join(archive, id)
  if (existsSync(target)) {
    await access(join(target, 'run.json'))
    await access(join(target, 'index.html'))
  } else {
    await mkdir(archive, { recursive: true })
    const staging = await mkdtemp(join(archive, '.playwright-export-'))
    try {
      await cp(htmlReport, staging, { recursive: true })
      await writeFile(
        join(staging, 'run.json'),
        JSON.stringify(reportRun, null, 2) + '\n',
      )
      await rename(staging, target)
    } finally {
      await rm(staging, { recursive: true, force: true })
    }
  }
  console.log(`原生报告已归档到 ${target}`)

  for (const { folder, filename, content } of details) {
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, filename), content)
  }
}

if (import.meta.main) await run()
