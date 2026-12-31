import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readFrontmatter } from '#@@/scripts/frontmatter.ts'

test('按用例路径导出 Markdown，独立归档原生报告并按配置生成直链', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'caserelay export-'))
  const dataRoot = join(folder, 'project data')
  const runner = join(folder, 'runner')
  const key = 'regression/tasks/remove/CASE-0031'
  const cases = join(dataRoot, 'docs/cases/regression/tasks/remove')
  const env = join(dataRoot, 'config/env')
  const html = join(runner, 'playwright-report')
  const results = join(runner, 'test-results')
  const previous = process.env.CASERELAY_PROJECT
  const previousBase = process.env.CASERELAY_REPORT_BASE_URL
  delete process.env.CASERELAY_REPORT_BASE_URL
  t.after(() => {
    if (previousBase === undefined) delete process.env.CASERELAY_REPORT_BASE_URL
    else process.env.CASERELAY_REPORT_BASE_URL = previousBase
    if (previous === undefined) delete process.env.CASERELAY_PROJECT
    else process.env.CASERELAY_PROJECT = previous
    rmSync(folder, { recursive: true, force: true })
  })
  for (const dir of [env, cases, html, results])
    mkdirSync(dir, { recursive: true })
  writeFileSync(join(env, 'default.json'), '{"site":"example"}')
  writeFileSync(
    join(env, 'development.json'),
    '{"baseURL":"https://example.com/"}',
  )
  writeFileSync(join(html, 'index.html'), 'test report')
  writeFileSync(join(html, 'trace.zip'), 'trace')
  const startTime = '2026-01-02T03:04:05.000Z'
  const spec = {
    id: 'test-123&other=1',
    file: 'tasks.spec.ts',
    line: 10,
    tests: [
      {
        annotations: [{ type: 'caseKey', description: key }],
        status: 'unexpected',
        results: [{ status: 'failed', startTime, duration: 300 }],
      },
    ],
  }
  const summary = {
    config: {
      metadata: { site: 'example', environment: 'development', platform: 'pc' },
    },
    stats: { startTime, expected: 0, unexpected: 1, flaky: 0, skipped: 0 },
    suites: [{ specs: [], suites: [{ specs: [spec] }] }],
    errors: [],
  }
  writeFileSync(
    join(results, 'playwright-summary.json'),
    JSON.stringify(summary),
  )
  process.env.CASERELAY_PROJECT = dataRoot
  const { exportReport } = await import('#@@/scripts/reports/playwright.ts')
  await assert.rejects(exportReport(runner), /CASE-0031/)
  assert.equal(existsSync(join(dataRoot, 'docs/public')), false)
  writeFileSync(join(cases, 'CASE-0031.md'), '---\ntitle: 测试删除\n---\n')
  t.mock.method(console, 'log', () => undefined)
  const archive = join(runner, 'report-archive')
  for (const value of [
    'file:///tmp/test',
    '//example.com/',
    'https://user:key@example.com',
    'https://example.com/?token=secret',
    'https://example.com/a#frag',
  ]) {
    process.env.CASERELAY_REPORT_BASE_URL = value
    await assert.rejects(exportReport(runner), /CASERELAY_REPORT_BASE_URL/)
  }
  assert.equal(existsSync(archive), false)
  assert.equal(existsSync(join(dataRoot, 'docs/reports')), false)
  delete process.env.CASERELAY_REPORT_BASE_URL
  const result = spec.tests[0].results[0]
  result.duration = -1
  writeFileSync(
    join(results, 'playwright-summary.json'),
    JSON.stringify(summary),
  )
  await assert.rejects(exportReport(runner), /duration/)
  assert.equal(existsSync(archive), false)
  assert.equal(existsSync(join(dataRoot, 'docs/reports')), false)
  result.duration = 300
  writeFileSync(
    join(results, 'playwright-summary.json'),
    JSON.stringify(summary),
  )
  await exportReport(runner)
  const folderMD = join(
    dataRoot,
    'docs/reports/env/development/regression/tasks/remove',
  )
  assert.equal(readdirSync(folderMD).length, 1)
  const fields = readFrontmatter(
    readFileSync(join(folderMD, readdirSync(folderMD)[0]), 'utf8'),
  )
  assert.equal(fields.source, 'script')
  assert.equal(fields.testLocation, 'tasks.spec.ts:10')
  assert.equal(fields.attempts, 1)
  assert.equal(fields.duration, 300)
  assert.equal(fields.batchId, undefined)
  assert.equal(fields.reportId, undefined)
  assert.equal(fields.caseKey, key)
  assert.equal(fields.title, '测试删除')
  assert.equal(fields.status, 'FAIL')
  assert.equal(fields.platform, 'pc')
  assert.equal(fields.reportUrl, undefined)
  const id = '2026-01-02T03-04-05.000Z-example-development'
  for (const suffix of ['', '/']) {
    process.env.CASERELAY_REPORT_BASE_URL =
      'https://reports.example.com/sub/path' + suffix
    await exportReport(runner)
    assert.equal(readdirSync(folderMD).length, 1)
    const linked = readFrontmatter(
      readFileSync(join(folderMD, readdirSync(folderMD)[0]), 'utf8'),
    )
    assert.equal(
      linked.reportUrl,
      'https://reports.example.com/sub/path/development/' +
        id +
        '/index.html#?testId=test-123%26other%3D1',
    )
  }
  assert.equal(existsSync(join(dataRoot, 'docs/public')), false)
  assert.deepEqual(readdirSync(join(archive, 'development')), [id])
  const index = join(archive, 'development', id, 'index.html')
  assert.equal(readFileSync(index, 'utf8'), 'test report')
  assert.equal(readFileSync(join(index, '../trace.zip'), 'utf8'), 'trace')
  const run = JSON.parse(readFileSync(join(index, '../run.json'), 'utf8'))
  assert.deepEqual(run.stages, ['regression'])
  assert.equal(run.failed, 1)
  assert.equal(existsSync(join(runner, 'docs')), false)
})
