import test from 'node:test'
import assert from 'node:assert/strict'
import { diagnosticReport, recordDiagnostic, clearDiagnostics, diagnosticCode } from '../src/utils/diagnostics.js'

test('diagnostics never retain exception text, credentials, URLs or extra arguments', () => {
  clearDiagnostics()
  const secret = 'https://name:password@example.org/private?token=secret'
  const error = Object.assign(new Error(secret), { stack: secret, token: secret, responseData: { message: secret } })
  recordDiagnostic('app', 'render', error, secret)
  recordDiagnostic(secret, 'render', error)
  recordDiagnostic('app', secret, error)
  const report = diagnosticReport(secret)
  assert.equal(report.runtime.platform, 'web')
  assert.equal(report.events.length, 1)
  assert.equal(report.events[0].code, 'failed')
  assert.ok(!JSON.stringify(report).includes(secret))
  report.events[0].code = secret
  report.build.revision = secret
  assert.equal(diagnosticReport().events[0].code, 'failed')
  assert.ok(!JSON.stringify(diagnosticReport()).includes(secret))
})
test('diagnostics are bounded, clearable and classify only known errors', () => {
  clearDiagnostics()
  for (let i = 0; i < 70; i++) recordDiagnostic('storage', 'commit', new DOMException('private data', 'QuotaExceededError'))
  assert.equal(diagnosticReport('windows').events.length, 40)
  assert.equal(diagnosticReport().events[0].code, 'quota')
  assert.equal(diagnosticCode(new Error('timeout')), 'timeout')
  assert.equal(diagnosticCode(new Error('timeout containing private data')), 'failed')
  assert.equal(diagnosticCode(new DOMException('private', 'AbortError')), 'cancelled')
  clearDiagnostics()
  assert.equal(diagnosticReport().events.length, 0)
})
