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
