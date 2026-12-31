import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { reportId, type PlaywrightRun } from '#@@/scripts/reports/run.ts'

const generator = '<meta name="generator" content="CaseRelay Regression">'
const defaultLimit = 10
const envName = /^[a-zA-Z][a-zA-Z0-9_-]*$/

function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new Error('CASERELAY_REPORT_RETENTION 需要正整数')
  return value
}

export function retention(setting = '') {
  if (!setting.trim()) return () => defaultLimit
  let config: unknown
  try {
    config = JSON.parse(setting)
  } catch {
    throw new Error('CASERELAY_REPORT_RETENTION 需要正整数或 JSON 对象')
  }
  if (typeof config === 'number') {
    const count = positive(config)
    return () => count
  }
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw new Error('CASERELAY_REPORT_RETENTION 需要正整数或 JSON 对象')
  const limits = new Map<string, number>()
  for (const [name, count] of Object.entries(config)) {
    if (!envName.test(name)) throw new Error('无效的环境名：' + name)
    limits.set(name, positive(count))
  }
  return (env: string) =>
    limits.get(env) ?? limits.get('default') ?? defaultLimit
}

function checkTree(folder: string) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = join(folder, entry.name)
    if (entry.isDirectory() && entry.name !== '.git') checkTree(file)
    else if (!entry.isFile() || entry.name === '.git')
      throw new Error('不支持的报告附件：' + file)
  }
}

function scan(root: string, history: boolean) {
  if (!lstatSync(root).isDirectory()) throw new Error('无效的归档目录：' + root)
  const result: PlaywrightRun[] = []
  for (const env of readdirSync(root, { withFileTypes: true })) {
    if (history && env.isFile()) {
      if (env.name === '.git') continue
      if (
        ['index.html', '404.html'].includes(env.name) &&
        readFileSync(join(root, env.name), 'utf8').includes(generator)
      )
        continue
    }
    if (!env.isDirectory() || !envName.test(env.name))
      throw new Error('归档目录包含未知内容：' + env.name)
    const folder = join(root, env.name)
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const dir = join(folder, entry.name)
      if (!entry.isDirectory()) throw new Error('无效的批次目录：' + dir)
      checkTree(dir)
      const run: PlaywrightRun = JSON.parse(
        readFileSync(join(dir, 'run.json'), 'utf8'),
      )
      if (
        run.id !== entry.name ||
        run.environment !== env.name ||
        typeof run.site !== 'string' ||
        !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(run.site) ||
        new Date(run.startedAt).toISOString() !== run.startedAt ||
        run.id !== reportId(run.startedAt, run.site, env.name) ||
        ![run.passed, run.failed, run.flaky, run.skipped, run.errors].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) ||
        !lstatSync(join(dir, 'index.html')).isFile()
      )
        throw new Error('批次清单与归档不一致：' + dir)
      result.push(run)
    }
  }
  return result
}

function page(body: string) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
${generator}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>回归报告 · CaseRelay</title>
<style>
:root{color-scheme:light dark;font:15px/1.6 system-ui,sans-serif}
body{max-width:900px;padding:0 20px;margin:48px auto}
h1{font-size:26px}h2{font-size:18px;margin:32px 0 8px}
a{color:light-dark(#2457bc,#92bcff);text-underline-offset:4px}
article{display:flex;align-items:center;justify-content:space-between;gap:6px 20px;flex-wrap:wrap;padding:13px 0;border-top:1px solid #8885}
small{opacity:.75}strong{color:light-dark(#b32424,#ff9a93)}
</style></head><body><main><h1>CaseRelay · 回归报告</h1>${body}</main></body></html>
`
}

function renderIndex(groups: Map<string, PlaywrightRun[]>) {
  const sections = [...groups].map(([env, runs]) => {
    const rows = runs.map((run) => {
      const url =
        encodeURIComponent(env) +
        '/' +
        encodeURIComponent(run.id) +
        '/index.html'
      const time = run.startedAt.slice(0, 19).replace('T', ' ')
      const failed = run.failed + run.errors
      return `<article><a href="${url}">${run.site} · ${time}</a><span>通过 ${run.passed} · ${failed ? '<strong>' : ''}失败 ${run.failed} · 异常 ${run.errors}${failed ? '</strong>' : ''} · 重试通过 ${run.flaky} · 跳过 ${run.skipped}</span></article>`
    })
    return `<section><h2>${env} <small>${runs.length} 批</small></h2>${rows.join('\n')}</section>`
  })
  return page(
    '<small>按开始时间倒序排列，时间为 UTC。点击批次查看原始报告。</small>' +
      sections.join('\n'),
  )
}

export function mergeReports(site: string, incoming: string, setting?: string) {
  const limit = retention(setting)
  const previous = scan(site, true)
  const added = scan(incoming, false)
  if (!added.length) throw new Error('未找到本次原生报告')
  const runs = new Map<string, PlaywrightRun>()
  for (const run of [...added, ...previous])
    runs.set(run.environment + '/' + run.id, run)
  const groups = new Map<string, PlaywrightRun[]>()
  const expired: string[] = []
  for (const run of [...runs.values()].sort(
    (a, b) =>
      a.environment.localeCompare(b.environment) ||
      b.startedAt.localeCompare(a.startedAt) ||
      b.id.localeCompare(a.id),
  )) {
    const group = groups.get(run.environment) ?? []
    if (group.length < limit(run.environment)) group.push(run)
    else expired.push(run.environment + '/' + run.id)
    groups.set(run.environment, group)
  }
  // 只清理临时 Pages 工作树中已校验的批次，保留同一批次的首次归档。
  for (const run of added) {
    const key = run.environment + '/' + run.id
    if (expired.includes(key)) continue
    const dir = join(site, key)
    if (!existsSync(dir)) {
      mkdirSync(join(site, run.environment), { recursive: true })
      cpSync(join(incoming, key), dir, { recursive: true })
    }
  }
  for (const key of expired) {
    const dir = resolve(site, key)
    if (!dir.startsWith(resolve(site) + sep)) throw new Error('无效的清理路径')
    if (existsSync(dir)) rmSync(dir, { recursive: true })
  }
  writeFileSync(join(site, 'index.html'), renderIndex(groups))
  writeFileSync(
    join(site, '404.html'),
    page('<p>该批次已过期或不存在。请返回用例报告查看执行结果。</p>'),
  )
  return Object.fromEntries(
    [...groups].map(([env, list]) => [env, list.map((run) => run.id)]),
  )
}

if (import.meta.main) {
  const [site, incoming] = process.argv.slice(2)
  const kept = mergeReports(
    site,
    incoming,
    process.env.CASERELAY_REPORT_RETENTION,
  )
  console.log(JSON.stringify(kept))
}
