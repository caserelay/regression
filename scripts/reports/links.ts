import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readFrontmatter } from '#@@/scripts/frontmatter.ts'
import { reportId } from '#@@/scripts/reports/run.ts'

export function pruneLinks(
  dataRoot: string,
  base: string,
  retained: Record<string, string[]>,
) {
  const url = new URL(base)
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  const root = join(dataRoot, 'docs/reports/env')
  if (!existsSync(root)) return
  for (const env of readdirSync(root, { withFileTypes: true })) {
    if (!env.isDirectory() || !Object.hasOwn(retained, env.name)) continue
    const ids = retained[env.name]
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      !ids.every((id) => typeof id === 'string' && id)
    )
      throw new Error('无效的归档清单')
    const kept = new Set(ids)
    const prefix = new URL(encodeURIComponent(env.name) + '/', url).href
    const folder = join(root, env.name, 'regression')
    if (!existsSync(folder)) continue
    for (const entry of readdirSync(folder, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue
      const file = join(entry.parentPath, entry.name)
      const source = readFileSync(file, 'utf8')
      if (!source.includes(prefix)) continue
      const {
        source: origin,
        tool,
        site,
        environment,
        reportUrl,
      } = readFrontmatter(source)
      if (
        (origin !== undefined && origin !== 'script') ||
        tool !== 'Playwright' ||
        environment !== env.name ||
        typeof site !== 'string' ||
        typeof reportUrl !== 'string' ||
        !reportUrl.startsWith(prefix)
      )
        continue
      // 只处理本导出器生成的单测深链，原样保留正文和其他字段。
      const match = /^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d\.\d{3}Z)-/.exec(
        reportUrl.slice(prefix.length),
      )
      if (!match) continue
      const id = reportId(
        match[1] + ':' + match[2] + ':' + match[3],
        site,
        environment,
      )
      if (
        kept.has(id) ||
        !reportUrl.startsWith(
          prefix + encodeURIComponent(id) + '/index.html#?testId=',
        )
      )
        continue
      const updated = source.replace(
        /^(\uFEFF?---[ \t]*\r?\n)([\s\S]*?)(?=^---[ \t]*\r?$)/m,
        (_, start, header: string) =>
          start + header.replace(/^reportUrl:[^\n]*\n/m, ''),
      )
      if (updated !== source) writeFileSync(file, updated)
    }
  }
}

if (import.meta.main) {
  pruneLinks(
    process.argv[2],
    process.env.CASERELAY_PAGES_URL!,
    JSON.parse(process.env.CASERELAY_RETAINED!),
  )
}
