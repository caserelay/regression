import { createRequire } from 'node:module'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { projectRoot } from '#@@/config/project.ts'

// node-config 在首次导入时读取目录和 NODE_ENV。
const directory = join(projectRoot, 'config', 'env')
if (!existsSync(join(directory, 'default.json')))
  throw new Error(
    '找不到 config/env/default.json，请将 CASERELAY_PROJECT 指向团队数据仓库根目录。当前路径：' +
      projectRoot,
  )
process.env.NODE_CONFIG_DIR = directory
const config: typeof import('config') = createRequire(import.meta.url)('config')

export default config
