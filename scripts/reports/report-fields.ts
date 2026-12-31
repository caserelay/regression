// Portable report contract. Canonical source: caserelay/hub/.vitepress/shared/report-fields.ts.
// Plugin and Regression vendor this file so each repository can build independently.
export type ReportSource = 'plugin' | 'script'
export const reportStatuses = new Set([
  'PASS',
  'FAIL',
  'ERROR',
  'BLOCKED',
  'FLAKY',
  'UNKNOWN',
  'CANCELLED',
])

const caseKeyPattern =
  /^(?:jira\/[A-Z][A-Z0-9_]*-\d+|regression(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){2})\/CASE-(?!0000)(?:\d{4}|[1-9]\d{4,})$/
const summaryKeys = [
  'caseKeys',
  'total',
  'completed',
  'remaining',
  'skipped',
  ...reportStatuses,
]
const pluginKeys = [
  'batchId',
  'originalBatchId',
  'reportId',
  'singleCase',
  'caseRevision',
  'plannedSteps',
  'preconditionBlocked',
  'cleanupIssue',
  'ruleSnapshots',
]
const scriptKeys = ['testLocation', 'attempts']

export interface ReportStep {
  action: string
  expected: string
  actual: string
  status: 'PASS' | 'FAIL' | 'BLOCKED' | 'UNKNOWN'
  screenshot?: string
}

function readSteps(
  value: unknown,
  path: string,
  result: unknown,
  cleanupIssue: unknown,
): ReportStep[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.length)
    throw new Error('steps 必须是非空数组：' + path)
  const prefix = './assets/' + path.split('/').at(-1)!.slice(0, -3) + '/'
  const steps = value.map((step, i): ReportStep => {
    const { action, expected, actual, status, screenshot } = step ?? {}
    if (
      [action, expected, actual].some(
        (v) => typeof v !== 'string' || !v.trim(),
      ) ||
      (!['PASS', 'FAIL', 'BLOCKED'].includes(status) &&
        !(
          status === 'UNKNOWN' &&
          ['UNKNOWN', 'CANCELLED', 'FAIL', 'ERROR'].includes(String(result))
        ))
    )
      throw new Error(
        path + ' 第 ' + (i + 1) + ' 步缺少操作、预期、实际结果或有效状态',
      )
    if (
      screenshot !== undefined &&
      (typeof screenshot !== 'string' ||
        !screenshot.startsWith(prefix) ||
        !/^[-\w.\u4e00-\u9fff]+\.(png|jpe?g)$/i.test(
          screenshot.slice(prefix.length),
        ))
    )
      throw new Error('截图应位于 ' + prefix + ' 且使用 PNG 或 JPEG：' + path)
    return { action, expected, actual, status, screenshot }
  })
  const outcome = steps.some(
    (s) => s.status === 'FAIL' || (result === 'FAIL' && s.status === 'UNKNOWN'),
  )
    ? 'FAIL'
    : cleanupIssue || steps.some((s) => s.status === 'BLOCKED')
      ? 'BLOCKED'
      : 'PASS'
  if (
    result === 'ERROR'
      ? steps.some((s) => s.status !== 'UNKNOWN')
      : result !== 'CANCELLED' &&
        result !== 'UNKNOWN' &&
        (result === 'FLAKY' ? outcome !== 'PASS' : result !== outcome)
  )
    throw new Error('报告与步骤状态不一致：' + path)
  return steps
}

function readReportUrl(value: unknown, path: string) {
  if (value == null) return undefined
  if (typeof value === 'string' && !/[\s\\\p{Cc}]/u.test(value)) {
    if (/^\/(?!\/)/.test(value)) return value
    if (/^https?:\/\/[^/?#]/i.test(value) && URL.canParse(value)) {
      const url = new URL(value)
      if (!url.username && !url.password) return url.href
    }
  }
  throw new Error('无效的原始报告地址 reportUrl：' + path)
}

// path is relative to docs/reports/env/<environment>/.
export function readReportFields(f: Record<string, unknown>, path: string) {
  function invalid(key: string): never {
    throw new Error('无效的报告字段 ' + key + '：' + path)
  }
  function string(value: unknown, key: string) {
    if (typeof value !== 'string' || !value.trim()) return invalid(key)
    return value
  }
  function optional(key: string) {
    return f[key] === undefined ? undefined : string(f[key], key)
  }
  const batch = path.startsWith('batches/')
  // Older reports predate source. Only infer their origin when reading.
  const source =
    f.source ??
    (batch || f.reportId || f.batchId || f.tool === 'Ego Lite'
      ? 'plugin'
      : 'script')
  if (
    (source !== 'script' && source !== 'plugin') ||
    f.source === null ||
    (batch && source !== 'plugin')
  )
    return invalid('source')
  if (f.source !== undefined) {
    for (const key of source === 'plugin' ? scriptKeys : pluginKeys)
      if (f[key] !== undefined) invalid(key)
    const excluded = batch
      ? [
          'caseKey',
          'tool',
          'status',
          'reportId',
          'singleCase',
          'caseRevision',
          'steps',
          'plannedSteps',
          'preconditionBlocked',
          'cleanupIssue',
          'ruleSnapshots',
        ]
      : summaryKeys
    for (const key of excluded) if (f[key] !== undefined) invalid(key)
  }
  const title = string(f.title, 'title')
  const environment = string(f.environment, 'environment')
  const site = string(f.site, 'site')
  const executedAt =
    f.executedAt instanceof Date
      ? f.executedAt.toISOString()
      : string(f.executedAt, 'executedAt')
  if (!Number.isFinite(Date.parse(executedAt))) invalid('executedAt')
  const { platform, duration, attempts, singleCase } = f
  if (platform !== undefined && platform !== 'pc' && platform !== 'mb')
    return invalid('platform')
  if (
    duration !== undefined &&
    (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0)
  )
    return invalid('duration')
  if (
    attempts !== undefined &&
    (typeof attempts !== 'number' ||
      !Number.isSafeInteger(attempts) ||
      attempts < 1)
  )
    return invalid('attempts')
  if (singleCase !== undefined && typeof singleCase !== 'boolean')
    return invalid('singleCase')
  const caseKey = optional('caseKey')
  const tool = optional('tool')
  const status = optional('status')
  if (!batch) {
    const key = string(f.caseKey, 'caseKey')
    if (
      !caseKeyPattern.test(key) ||
      !path.startsWith(key + '_') ||
      !path.endsWith('.md')
    )
      invalid('caseKey')
    if (!tool) invalid('tool')
    if (!status || !reportStatuses.has(status)) invalid('status')
  }
  const batchId = optional('batchId')
  const originalBatchId = optional('originalBatchId')
  if (originalBatchId && (!batchId || batchId === originalBatchId))
    invalid('originalBatchId')
  if (f.source === 'plugin') {
    for (const id of [batchId, originalBatchId])
      if (id && !/^\d{4}-\d\d-\d\d_\d{6}_[a-f0-9]{8}$/.test(id))
        invalid('batchId')
    if (
      batchId &&
      path !== (batch ? 'batches/' : f.caseKey + '_') + batchId + '.md'
    )
      invalid('batchId')
    if (
      f.reportId !== undefined &&
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(
        string(f.reportId, 'reportId'),
      )
    )
      invalid('reportId')
  }
  if (batch && f.source !== undefined) {
    const counts = [...reportStatuses].map((name) => f[name] ?? 0)
    const { total, completed, remaining, skipped, caseKeys } = f
    if (
      !batchId ||
      !Array.isArray(caseKeys) ||
      !caseKeys.length ||
      caseKeys.some(
        (key) => typeof key !== 'string' || !caseKeyPattern.test(key),
      ) ||
      total !== caseKeys.length ||
      new Set(caseKeys).size !== caseKeys.length ||
      [...counts, skipped ?? 0, completed, remaining].some(
        (n) => typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0,
      ) ||
      completed !== counts.reduce<number>((sum, n) => sum + Number(n), 0) ||
      remaining !== caseKeys.length - Number(completed)
    )
      invalid('batches')
  }
  const preconditionBlocked = optional('preconditionBlocked')
  if (
    preconditionBlocked &&
    (f.status !== 'BLOCKED' ||
      !Array.isArray(f.steps) ||
      f.steps.length !== 1 ||
      f.steps[0]?.status !== 'BLOCKED')
  )
    invalid('preconditionBlocked')
  const cleanupIssue = optional('cleanupIssue')
  if (cleanupIssue && f.status !== 'FAIL' && f.status !== 'BLOCKED')
    invalid('cleanupIssue')
  const plannedSteps = f.plannedSteps
  if (plannedSteps !== undefined && !Array.isArray(plannedSteps))
    return invalid('plannedSteps')
  const plan = plannedSteps?.map((step) => ({
    action: string(step?.action, 'plannedSteps.action'),
    expected: string(step?.expected, 'plannedSteps.expected'),
  }))
  const steps = readSteps(f.steps, path, status, cleanupIssue)
  if (plan && !preconditionBlocked && plan.length < steps.length)
    invalid('plannedSteps')
  const entries = f.ruleSnapshots
  if (entries !== undefined && !Array.isArray(entries))
    return invalid('ruleSnapshots')
  const snapshots =
    entries?.map((entry) => ({
      key: string(entry?.key, 'ruleSnapshots.key'),
      title: string(entry?.title, 'ruleSnapshots.title'),
      body: string(entry?.body, 'ruleSnapshots.body'),
    })) ?? []
  if (new Set(snapshots.map((entry) => entry.key)).size !== snapshots.length)
    invalid('ruleSnapshots')
  const replayUrl = optional('replayUrl')
  if (
    replayUrl &&
    (!replayUrl.startsWith('/midscene-reports/' + environment + '/') ||
      replayUrl.includes('..') ||
      replayUrl.includes('\\'))
  )
    invalid('replayUrl')
  // Legacy plugin transport errors never included a confirmed business assertion.
  const failureReason = optional('failureReason')
  const transportError =
    f.source === undefined &&
    status === 'FAIL' &&
    f.reportId &&
    tool === 'Ego Lite' &&
    !cleanupIssue &&
    failureReason === 'DeepSeek Messages transport failed' &&
    steps.every((step) => step.status === 'UNKNOWN')
  return {
    caseKey,
    tool,
    status: transportError ? 'ERROR' : status,
    steps,
    ruleSnapshots: snapshots,
    replayUrl,
    source,
    title,
    environment,
    site,
    executedAt,
    platform,
    duration,
    actualResult: optional('actualResult'),
    failureReason,
    evidence: optional('evidence'),
    reportUrl: readReportUrl(f.reportUrl, path),
    batchId,
    originalBatchId,
    plannedSteps: plan,
    preconditionBlocked,
    cleanupIssue,
    caseRevision: optional('caseRevision'),
    reportId: optional('reportId'),
    singleCase,
    testLocation: optional('testLocation'),
    attempts,
  } as const
}
