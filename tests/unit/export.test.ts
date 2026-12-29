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

test('跨仓库导出先检查关联用例，保留失败附件并按完整路径关联报告', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'caserelay export-'))
  const hub = join(folder, 'project data')
  const runner = join(folder, 'runner')
  const key = 'regression/tasks/remove/CASE-0031'
  const cases = join(hub, 'docs/cases/regression/tasks/remove')
  const env = join(hub, 'config/env')
  const html = join(runner, 'playwright-report')
  const results = join(runner, 'test-results')
  const previous = process.env.CASERELAY_PROJECT
  t.after(() => {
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
    id: 'test-123',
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
    config: { metadata: { site: 'example', environment: 'development' } },
    stats: { startTime, expected: 0, unexpected: 1, flaky: 0, skipped: 0 },
    suites: [{ specs: [], suites: [{ specs: [spec] }] }],
    errors: [],
  }
  writeFileSync(
    join(results, 'playwright-summary.json'),
    JSON.stringify(summary),
  )
  process.env.CASERELAY_PROJECT = hub
  const { exportReport } = await import('#@@/scripts/reports/playwright.ts')
  await assert.rejects(exportReport(runner), /CASE-0031/)
  assert.equal(existsSync(join(hub, 'docs/public')), false)
  writeFileSync(join(cases, 'CASE-0031.md'), '---\ntitle: 测试删除\n---\n')
  t.mock.method(console, 'log', () => undefined)
  await exportReport(runner)
  await exportReport(runner)
  const folderMD = join(
    hub,
    'docs/reports/env/development/regression/tasks/remove',
  )
  assert.equal(readdirSync(folderMD).length, 1)
  const fields = readFrontmatter(
    readFileSync(join(folderMD, readdirSync(folderMD)[0]), 'utf8'),
  )
  assert.equal(fields.caseKey, key)
  assert.equal(fields.title, '测试删除')
  assert.equal(fields.status, 'FAIL')
  const url = new URL(String(fields.reportUrl), 'https://docs.example.com/')
  assert.equal(url.hash, '#?testId=test-123')
  const index = join(hub, 'docs/public', url.pathname)
  assert.equal(readFileSync(index, 'utf8'), 'test report')
  assert.equal(readFileSync(join(index, '../trace.zip'), 'utf8'), 'trace')
  const run = JSON.parse(readFileSync(join(index, '../run.json'), 'utf8'))
  assert.deepEqual(run.stages, ['regression'])
  assert.equal(run.failed, 1)
  assert.equal(existsSync(join(runner, 'docs')), false)
})
