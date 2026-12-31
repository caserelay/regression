import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'

function fixture(t: TestContext) {
  const project = mkdtempSync(join(tmpdir(), 'caserelay regression-'))
  t.after(() => rmSync(project, { recursive: true, force: true }))
  const dir = join(project, 'config/env')
  mkdirSync(dir, { recursive: true })
  const save = (name: string, data: object) =>
    writeFileSync(join(dir, name + '.json'), JSON.stringify(data))
  save('default', { site: 'example' })
  save('development', { baseURL: 'https://example.com/' })
  save('ft', { baseURL: 'https://ft.example.com/' })
  save('local-ft', { site: 'preview' })
  function run(...args: string[]) {
    return spawnSync(
      process.execPath,
      [
        '--import',
        import.meta.resolve('tsx'),
        'scripts/tests/e2e.ts',
        ...args,
        '--list',
        '--reporter=list',
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          CASERELAY_PROJECT: project,
          NODE_CONFIG_ENV: 'production',
          NODE_ENV: 'development',
        },
      },
    )
  }
  return { project, run, save }
}

test('未设置 CASERELAY_PROJECT 时默认读取相邻的 data 仓库', async (t) => {
  const previous = process.env.CASERELAY_PROJECT
  delete process.env.CASERELAY_PROJECT
  t.after(() => {
    if (previous !== undefined) process.env.CASERELAY_PROJECT = previous
  })
  const { projectRoot, runnerRoot } = await import('#@@/config/project.ts')
  assert.equal(projectRoot, join(runnerRoot, '../data'))
})

test('只注册稳定回归用例，读取团队数据仓库中的环境与本地覆盖配置', (t) => {
  const { run } = fixture(t)
  const result = run('--env', 'ft')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(
    result.stderr.split('站点 preview · 环境 ft · 入口 https://ft.example.com/')
      .length,
    2,
  )
  assert.doesNotMatch(result.stdout, /\[jira\//)
  assert.equal(result.stdout.match(/\[regression\/tasks\//g)?.length, 17)
})

test('拒绝未知或重复环境、含凭据的地址', (t) => {
  const { run, save } = fixture(t)
  assert.notEqual(run('--env', 'pre').status, 0)
  assert.notEqual(run('--env', 'ft', '--env', 'development').status, 0)
  save('ft', { baseURL: 'https://a:b@example.com/' })
  assert.notEqual(run('--env', 'ft').status, 0)
})
