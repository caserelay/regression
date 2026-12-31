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
import { test, type TestContext } from 'node:test'
import { markdown } from '#@@/scripts/frontmatter.ts'
import { pruneLinks } from '#@@/scripts/reports/links.ts'
import { mergeReports, retention } from '#@@/scripts/reports/pages.ts'
import { reportId, type PlaywrightRun } from '#@@/scripts/reports/run.ts'

function workspace(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'caserelay pages-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const site = join(root, 'site')
  const incoming = join(root, 'incoming')
  mkdirSync(site)
  mkdirSync(incoming)
  return { root, site, incoming }
}

function batch(root: string, environment: string, day: number) {
  const startedAt = new Date(Date.UTC(2026, 0, day)).toISOString()
  const site = 'Todo MVC'
  const id = reportId(startedAt, site, environment)
  const run: PlaywrightRun = {
    id,
    site,
    environment,
    startedAt,
    stages: ['regression'],
    passed: 1,
    failed: 1,
    flaky: 0,
    skipped: 0,
    errors: 0,
  }
  const dir = join(root, environment, id)
  mkdirSync(join(dir, 'data'), { recursive: true })
  writeFileSync(join(dir, 'index.html'), 'report')
  writeFileSync(join(dir, 'data/trace.zip'), 'trace')
  writeFileSync(join(dir, 'run.json'), JSON.stringify(run))
  return id
}

test('Pages 按环境保留最新 10 批，失败批次可访问，重复归档不改写历史', (t) => {
  const { site, incoming } = workspace(t)
  const first = batch(incoming, 'ft', 1)
  const prod = batch(incoming, 'production', 1)
  mergeReports(site, incoming)
  const ids = Array.from({ length: 10 }, (_, i) =>
    batch(incoming, 'ft', i + 2),
  ).reverse()
  const kept = mergeReports(site, incoming)
  assert.deepEqual(kept, { ft: ids, production: [prod] })
  assert.equal(existsSync(join(site, 'ft', first)), false)
  assert.equal(
    readFileSync(join(site, 'ft', ids[0], 'data/trace.zip'), 'utf8'),
    'trace',
  )
  const html = readFileSync(join(site, 'index.html'), 'utf8')
  assert(html.includes('href="ft/' + ids[0] + '/index.html"'))
  assert(html.indexOf(ids[0]) < html.indexOf(ids[1]))
  assert(!html.includes(first))
  writeFileSync(join(incoming, 'ft', ids[0], 'index.html'), 'replacement')
  assert.deepEqual(mergeReports(site, incoming), kept)
  assert.equal(
    readFileSync(join(site, 'ft', ids[0], 'index.html'), 'utf8'),
    'report',
  )
  const overrides = mergeReports(site, incoming, '{"default":1,"ft":2}')
  assert.deepEqual(overrides, { ft: ids.slice(0, 2), production: [prod] })
  assert.equal(readdirSync(join(site, 'ft')).length, 2)
})

test('保留策略支持统一上限和按环境覆盖，配置或批次无效时不清理历史', (t) => {
  const { site, incoming } = workspace(t)
  assert.equal(retention('5')('ft'), 5)
  assert.equal(retention('{"ft":1}')('pre'), 10)
  assert.equal(retention('{"default":2}')('pre'), 2)
  for (const input of [
    '0',
    '-1',
    '1.2',
    '[]',
    'abc',
    '{"ft":0}',
    '{"pre":"2"}',
  ])
    assert.throws(() => retention(input))
  const old = batch(site, 'ft', 1)
  const next = batch(incoming, 'ft', 2)
  writeFileSync(join(site, 'index.html'), 'unrelated page')
  assert.throws(() => mergeReports(site, incoming, '1'), /未知内容/)
  assert.equal(readFileSync(join(site, 'index.html'), 'utf8'), 'unrelated page')
  rmSync(join(site, 'index.html'))
  writeFileSync(join(incoming, 'ft', next, 'run.json'), '{}')
  assert.throws(() => mergeReports(site, incoming, '1'), /不一致/)
  assert.deepEqual(readdirSync(join(site, 'ft')), [old])
})

test('同步数据仓库时只移除本站过期的 Playwright 链接，保留 Markdown 结果和其他来源', (t) => {
  const { root, site, incoming } = workspace(t)
  const old = batch(site, 'ft', 1)
  const current = batch(incoming, 'ft', 2)
  const retained = mergeReports(site, incoming, '1')
  const base = 'https://example.org/regression'
  const folder = join(root, 'docs/reports/env/ft/regression/tasks/filter')
  mkdirSync(folder, { recursive: true })
  const fields = {
    site: 'Todo MVC',
    environment: 'ft',
    tool: 'Playwright',
    status: 'FAIL',
  }
  const body = 'reportUrl: keep this text\n'
  const url = (id: string) => base + '/ft/' + id + '/index.html#?testId=test-1'
  const examples = [
    { reportUrl: url(old) },
    { reportUrl: url(old), source: 'script' },
    { reportUrl: url(old), source: 'plugin' },
    { reportUrl: url(current) },
    { reportUrl: url(old).replace('example.org', 'other.example.org') },
    { reportUrl: url(old), tool: 'Other' },
    { reportUrl: base + '/ft/manual' },
  ]
  const file = (i: number) => join(folder, i + '.md')
  const reports = examples.map((entry) =>
    markdown({ ...fields, ...entry }, body).replaceAll('\n', '\r\n'),
  )
  reports.forEach((source, i) => writeFileSync(file(i), source))
  pruneLinks(root, base, retained)
  reports[1] = markdown({ ...fields, source: 'script' }, body).replaceAll(
    '\n',
    '\r\n',
  )
  reports[0] = markdown(fields, body).replaceAll('\n', '\r\n')
  reports.forEach((source, i) =>
    assert.equal(readFileSync(file(i), 'utf8'), source),
  )
})
