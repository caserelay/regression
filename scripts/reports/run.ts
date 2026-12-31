export interface PlaywrightRun {
  id: string
  stages: 'regression'[]
  site: string
  environment: string
  startedAt: string
  passed: number
  failed: number
  flaky: number
  skipped: number
  errors: number
}

export function reportId(startedAt: string, site: string, environment: string) {
  const suffix = (site + '-' + environment).replaceAll(' ', '-').toLowerCase()
  return startedAt.replaceAll(':', '-') + '-' + suffix
}
