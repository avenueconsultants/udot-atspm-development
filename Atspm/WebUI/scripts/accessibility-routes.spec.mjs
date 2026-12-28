import assert from 'node:assert/strict'
import nodeTest from 'node:test'
import { hasFailures, routeCoverage } from './accessibility-report.mjs'
import { pagePaths, routePlan, usesSession } from './accessibility-routes.mjs'

// Run under Jest as well as the standalone Node test runner.
const test = globalThis.test ?? nodeTest

test('all static pages are inventoried and aliases are explicit', async () => {
  const plan = await routePlan({})
  const byPath = new Map(plan.map((r) => [r.path, r]))
  assert.equal(byPath.size, plan.length)
  for (const path of pagePaths().filter((path) => !path.includes('[')))
    assert.ok(byPath.has(path), path)
  assert.ok(
    !plan.some((r) => r.path.startsWith('/api/') || r.path.startsWith('/_'))
  )
  for (const alias of ['/', '/locations', '/signals'])
    assert.equal(byPath.get(alias).destination, '/performance-measures')
  assert.equal(byPath.get('/sso-login').destination, '/login')
  assert.equal(usesSession('/login'), false)
  assert.equal(usesSession('/admin/locations/12'), true)
})
test('dynamic routes require examples and preserve list and create screens', async () => {
  const missing = await routePlan({})
  for (const path of [
    '/admin/locations/[[...id]]',
    '/admin/routes/[id]/edit',
    '/admin/segments/[id]',
  ])
    assert.ok(missing.find((r) => r.path === path)?.skip)
  const examples = await routePlan({
    A11Y_ROUTE_ID: '7',
    A11Y_LOCATION_ID: '12',
    A11Y_SEGMENT_ID: 'abc-123',
  })
  for (const path of [
    '/admin/locations',
    '/admin/locations/12',
    '/admin/routes/7/edit',
    '/admin/segments/new',
    '/admin/segments/abc-123',
  ])
    assert.ok(examples.find((r) => r.path === path)?.ready, path)
  await assert.rejects(routePlan({ A11Y_ROUTE_ID: '../login' }))
  await assert.rejects(routePlan({ A11Y_SEGMENT_ID: 'new' }))
})
test('only two successful page scans count as covered', () => {
  const row = (...states) => ({
    checks: states.map((status, index) => ({
      status,
      width: [1440, 320][index],
    })),
  })
  assert.deepEqual(
    routeCoverage([
      row('scanned', 'scanned'),
      row('blocked', 'blocked'),
      row('redirect', 'redirect'),
      row('partial', 'partial'),
      row('scanned', 'blocked'),
      row('error', 'scanned'),
      row(),
    ]),
    { scanned: 1, blocked: 1, redirect: 1, partial: 2, error: 2 }
  )
})

test('sample findings fail the run without changing live route coverage', () => {
  const report = {
    routes: [
      {
        path: '/admin/impacts',
        checks: [320, 1440].map((width) => ({ width, status: 'blocked' })),
      },
    ],
    errors: [],
    scans: [{ sample: true, violations: [], overflowPixels: 0 }],
  }
  assert.equal(hasFailures(report), false)
  assert.equal(routeCoverage(report.routes).blocked, 1)
  report.scans[0].violations.push({ id: 'button-name' })
  assert.equal(hasFailures(report), true)
  report.scans[0].violations = []
  report.scans[0].overflowPixels = 1
  assert.equal(hasFailures(report), true)
})
