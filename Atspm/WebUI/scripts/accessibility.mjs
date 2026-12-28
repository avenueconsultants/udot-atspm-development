import axe from 'axe-core'
import { chromium } from 'playwright-core'
import {
  checkoutRevision,
  hasFailures,
  routeCoverage,
  writeReports,
} from './accessibility-report.mjs'
import { routePlan, usesSession } from './accessibility-routes.mjs'
import { addSpeedFixtures } from './accessibility-speed-fixtures.mjs'

const base = new URL(process.env.A11Y_URL || 'http://localhost:3000')
const channel = process.env.A11Y_BROWSER || 'chrome'
const routes = await routePlan()
const sampleSpeed = process.env.A11Y_SPEED_FIXTURES === '1'
if (sampleSpeed && !['localhost', '127.0.0.1'].includes(base.hostname))
  throw Error('Sample data requires a local test server')
const browser = await chromium.launch({ channel })
const report = {
  revision: checkoutRevision(),
  channel,
  started: new Date().toISOString(),
  origin: base.origin,
  browser: browser.version(),
  axe: axe.version,
  scans: [],
  keyboardChecks: [],
  errors: [],
}

async function checkReports(page) {
  const trigger = page.getByRole('button', { name: 'Open navigation menu' })
  await trigger.press('Enter')
  const reports = page.getByRole('button', { name: 'Reports', exact: true })
  await reports.waitFor()
  for (
    let i = 0;
    i < 12 && !(await reports.evaluate((el) => el === document.activeElement));
    i++
  ) {
    await page.keyboard.press('Tab')
  }
  if (!(await reports.evaluate((el) => el === document.activeElement)))
    throw new Error('Reports unreachable via Tab')
  await scan(page, '/login navigation')
  const menu = page.getByRole('menu', { name: 'Reports' })
  for (const key of ['Enter', 'Space', 'ArrowRight']) {
    await page.keyboard.press(key)
    await menu
      .getByRole('menuitem', { name: 'Pedestrian Activity' })
      .waitFor({ timeout: 3000 })
    await menu.locator('[role=menuitem]:focus').waitFor({ timeout: 3000 })
    if (key === 'Enter') {
      await scan(page, '/login Reports')
      await page.keyboard.press('ArrowDown')
      await menu
        .getByRole('menuitem', { name: 'Pedestrian Activity' })
        .and(page.locator(':focus'))
        .waitFor({ timeout: 3000 })
    }
    await page.keyboard.press('Escape')
    await reports.and(page.locator(':focus')).waitFor({ timeout: 3000 })
    if ((await reports.getAttribute('aria-expanded')) !== 'false')
      throw new Error('Reports failed to collapse')
    report.keyboardChecks.push({
      menu: 'Reports',
      openedWith: key,
      width: page.viewportSize().width,
    })
  }
  await page.keyboard.press('Escape')
  await trigger.and(page.locator(':focus')).waitFor({ timeout: 3000 })
}

async function scan(page, state, sample = false) {
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const result = await page.evaluate(async () => {
    const { violations, incomplete, passes } = await window.axe.run(
      { exclude: [['nextjs-portal'], ['.ReactQueryDevtools']] },
      {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        },
      }
    )
    const summarize = ({ id, tags, helpUrl, nodes }) => ({
      id,
      tags,
      helpUrl,
      nodes: nodes.map(({ target, failureSummary }) => ({
        target,
        failureSummary,
      })),
    })
    return {
      title: document.title,
      language: document.documentElement.lang,
      overflowPixels:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
      violations: violations.map(summarize),
      incomplete: incomplete.map(summarize),
      passedRules: passes.map(({ id }) => id),
    }
  })
  report.scans.push({ state, sample, viewport: page.viewportSize(), ...result })
  console.log(
    state,
    page.viewportSize().width,
    result.overflowPixels
      ? 'Horizontal overflow: ' + result.overflowPixels + 'px'
      : '',
    result.violations.map((v) => v.id + '=' + v.nodes.length).join(' ') ||
      'No automatic violations'
  )
}

async function scanGeneratedCharts(page, entry) {
  const location = process.env.A11Y_CHART_LOCATION
  if (!location) return
  const start = process.env.A11Y_CHART_START
  const end = process.env.A11Y_CHART_END
  if (!(Date.parse(start) < Date.parse(end)))
    throw Error('Provide a valid chart start and end')
  report.chartExample = { location, start, end }
  const width = page.viewportSize().width
  for (const [chartType, name, endpoint] of [
    [
      'PurduePhaseTermination',
      'Purdue Phase Termination',
      'PurduePhaseTermination',
    ],
    [
      'YellowAndRedActuations',
      'Yellow and Red Actuations',
      'YellowRedActivations',
    ],
  ]) {
    const state = '/performance-measures ' + name + ' (' + location + ')'
    const target = new URL('/performance-measures', base)
    target.search = new URLSearchParams({
      location,
      chartType,
      start,
      end,
    }).toString()
    try {
      await page.goto(target.href, { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(
        ({ location, chartType }) => {
          const values = Array.from(
            document.querySelectorAll('input'),
            (input) => input.value
          )
          return (
            values.some((value) => value.startsWith(location + ' - ')) &&
            values.includes(chartType)
          )
        },
        { location, chartType }
      )
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname.endsWith(
              '/' + endpoint + '/GetReportData'
            ) && r.request().method() === 'POST',
          { timeout: 60000 }
        ),
        page
          .getByRole('button', { name: 'Generate Charts', exact: true })
          .click(),
      ])
      if (!response.ok()) throw Error('Chart request failed')
      const expected =
        chartType === 'PurduePhaseTermination'
          ? 1
          : (await response.json()).length
      if (!expected) throw Error('No charts returned')
      await page.waitForFunction(
        (n) => document.querySelectorAll('[_echarts_instance_]').length === n,
        expected
      )
      await page.addScriptTag({ content: axe.source })
      await scan(page, state)
      const firstChart = page.getByRole('region', {
        name: 'Chart 1 of ' + expected,
        exact: true,
      })
      if (await firstChart.evaluate((el) => el.scrollWidth > el.clientWidth)) {
        await firstChart.focus()
        await page.keyboard.press('ArrowRight')
        await page.waitForFunction(
          (el) => el.scrollLeft > 0,
          await firstChart.elementHandle()
        )
      }
      const toggle = page.getByRole('button', { name: 'Charts', exact: true })
      if (expected > 1) {
        await toggle.press('Enter')
        const list = page.getByRole('list', { name: 'Charts' })
        await list.waitFor()
        await page.keyboard.press('Tab')
        await list.locator('button:focus').waitFor()
        await scan(page, state + ' controls')
        await page.keyboard.press('Escape')
        await toggle.and(page.locator(':focus')).waitFor()
      }
    } catch {
      entry.status = 'error'
      report.errors.push({
        path: state,
        width,
        message: 'Generated chart or keyboard checks did not complete',
      })
      console.error(state, width, 'Chart check failed')
    }
  }
}

async function visit(page, route, entry) {
  const { path, ready, destination } = route
  const target = new URL(route.url ?? path, base)
  const response = await page.goto(target.href, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  })
  if (!response?.ok() && !(path === '/404' && response?.status() === 404))
    throw Error('HTTP ' + response?.status())
  if (destination) {
    await page.waitForURL(
      (url) => url.origin === base.origin && url.pathname === destination,
      { timeout: 12000 }
    )
    entry.status = 'redirect'
    entry.reason =
      'To ' + destination + (route.note ? ' (' + route.note + ')' : '')
    return
  }
  const redirected = (url) =>
    url.origin === base.origin &&
    ['/login', '/unauthorized'].includes(url.pathname) &&
    url.pathname !== path
  const deviceError = page
    .getByRole('alert')
    .filter({ hasText: 'Error returning data' })
  const devicePage = path === '/admin/device-configurations'
  const marker = devicePage
    ? page.locator(ready).or(deviceError).first()
    : page.locator(ready).first()
  // Only count the requested page after hydration. A permission check can navigate
  // away even when the server returned 200 for the original URL.
  if (usesSession(path)) {
    const outcome = await Promise.race([
      page.waitForURL(redirected, { waitUntil: 'commit' }).then(() => 'denied'),
      marker.waitFor({ state: 'visible' }).then(() => 'ready'),
    ])
    if (outcome === 'denied') {
      entry.status = 'blocked'
      entry.reason = 'Access redirected to ' + new URL(page.url()).pathname
      return
    }
  } else await marker.waitFor({ state: 'visible' })
  await page.getByRole('button', { name: 'User Menu' }).waitFor()
  const current = new URL(page.url())
  if (current.origin !== base.origin || current.pathname !== path)
    throw Error('Unexpected navigation')
  if (devicePage && (await deviceError.isVisible())) {
    entry.status = 'error'
    entry.reason =
      'The device table was unavailable. Only the error screen was scanned.'
    report.errors.push({
      path,
      width: page.viewportSize().width,
      message: entry.reason,
    })
    await page.addScriptTag({ content: axe.source })
    await scan(page, path + ' (error state)')
    return
  }
  // The map is dynamically imported after the segment form renders.
  if (path === '/admin/segments/new') {
    await page.getByText('Freeform', { exact: true }).waitFor()
  }
  if (path === '/user/profile' && storageState) {
    // A profile can render before its account request finishes.
    await page
      .waitForFunction(
        () => Boolean(document.querySelector('input[name=email]')?.value),
        null,
        { timeout: 5000 }
      )
      .catch((error) => {
        if (error.name !== 'TimeoutError') throw error
      })
  }
  if (path === '/user/profile' && !(await marker.inputValue())) {
    entry.status = 'partial'
    entry.reason = 'Profile form without loaded account details'
  }
  await page.addScriptTag({ content: axe.source })
  await scan(page, path + (route.sample ? ' (sample data)' : ''), route.sample)
  if (entry.status !== 'partial') entry.status = 'scanned'
  if (path === '/user/profile' && entry.status === 'scanned') {
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByRole('button', { name: 'Cancel', exact: true }).waitFor()
    await scan(page, path + ' edit')
  }
  const tabs = path.startsWith('/admin/locations/')
    ? ['Devices', 'Approaches', 'Watchdog']
    : path === '/watchdog'
      ? ['Summary Report', 'Ignored Events']
      : []
  for (const name of tabs) {
    const tab = page.getByRole('tab', { name, exact: true })
    await tab.click()
    await page.getByRole('tab', { name, exact: true, selected: true }).waitFor()
    await page.waitForTimeout(600)
    await scan(page, path + ' ' + name)
  }
  if (path === '/performance-measures') await scanGeneratedCharts(page, entry)
  if (path === '/time-space-diagrams') {
    await page.getByRole('tab', { name: '50th Percentile' }).click()
    await page
      .getByRole('tab', { name: '50th Percentile', selected: true })
      .waitFor()
    await scan(page, path + ' 50th percentile')
  }
  if (path === '/faq') {
    const question = page.locator('.MuiAccordionSummary-root').first()
    await question.press('Enter')
    await page.getByRole('region').first().waitFor()
    await scan(page, path + ' expanded')
  }
  if (path === '/register') {
    await page.getByRole('button', { name: 'Show password' }).click()
    await page.getByRole('button', { name: 'Hide password' }).click()
    await page.locator('#password[type=password]').waitFor()
  }
  if (path === '/login') {
    await page.locator('form button[type=submit]').click()
    await page.getByText('Email is required').waitFor()
    await page.getByText('Password is required').waitFor()
    await scan(page, path + ' empty submission')
    await checkReports(page)
  }
}
async function interactiveSession() {
  const loginBrowser = await chromium.launch({ channel, headless: false })
  try {
    const page = await loginBrowser.newPage()
    await page.goto(new URL('/login', base).href, {
      waitUntil: 'domcontentloaded',
    })
    await page.locator('#password').waitFor()
    console.log('Waiting for local sign-in in the separate test window...')
    await page.waitForURL(
      (url) =>
        url.origin === base.origin && url.pathname === '/performance-measures',
      { timeout: 600000, waitUntil: 'domcontentloaded' }
    )
    const cookies = await page.context().cookies(base.origin)
    if (
      !['loggedIn', 'token'].every((name) =>
        cookies.some((c) => c.name === name && c.value)
      )
    )
      throw Error('No signed-in test session detected')
    console.log('Sign-in completed. Starting protected route checks.')
    return { cookies, origins: [] }
  } finally {
    await loginBrowser.close()
  }
}

let storageState = process.env.A11Y_STORAGE_STATE
report.routes = routes.map(({ path }) => ({ path, checks: [] }))
report.session = storageState
  ? 'Session supplied for restricted pages'
  : 'Signed out'
try {
  if (process.env.A11Y_SIGN_IN === '1') {
    storageState = await interactiveSession()
    report.session = 'Interactive session for restricted pages'
  }
  for (const [index, route] of routes.entries()) {
    const { path } = route
    const row = report.routes[index]
    for (const width of [1440, 320]) {
      const entry = { width, status: 'pending' }
      row.checks.push(entry)
      const authenticated = storageState && usesSession(path)
      const skip =
        (sampleSpeed && path === '/admin/segments/[id]'
          ? undefined
          : route.skip) ||
        (path === '/change-password' &&
          !authenticated &&
          'Requires a valid password reset session')
      if (skip) {
        entry.status = 'blocked'
        entry.reason = skip
        continue
      }
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        storageState: authenticated ? storageState : undefined,
      })
      page.setDefaultTimeout(15000)
      try {
        if (path === '/change-password') {
          const cookies = await page.context().cookies(base.href)
          if (
            !['resetToken', 'username'].every((key) =>
              cookies.some((c) => c.name === key && c.value)
            )
          ) {
            entry.status = 'blocked'
            entry.reason = 'Requires a valid password reset session'
            continue
          }
        }
        const speedPage =
          /^\/(admin\/(impact-types|impacts|segments(\/.*)?)|speed-management-tool)$/.test(
            path
          )
        if (
          speedPage &&
          !(
            await (
              await page.request.get(new URL('/api/get-env', base).href)
            ).json()
          ).SPEED_URL
        ) {
          const existingSegment =
            path.startsWith('/admin/segments/') &&
            path !== '/admin/segments/new'
          const samplePath = existingSegment ? '/admin/segments/101' : path
          const requiresData =
            existingSegment ||
            ['/admin/impacts', '/admin/impact-types'].includes(path)
          if (!requiresData) {
            await visit(page, route, entry)
            if (entry.status === 'blocked') continue
          }
          entry.status = requiresData ? 'blocked' : 'partial'
          entry.reason = 'Speed service unavailable'
          if (sampleSpeed && path.startsWith('/admin/')) {
            await addSpeedFixtures(page, base.origin)
            const sampleEntry = {}
            await visit(
              page,
              {
                ...route,
                path: samplePath,
                ready: path.includes('impact')
                  ? 'tbody tr'
                  : route.ready || '#general-tab',
                sample: true,
              },
              sampleEntry
            )
            if (sampleEntry.status !== 'scanned') {
              entry.reason += ' and sample screen inaccessible'
              continue
            }
            entry.reason += '. Sample data checked separately'
          }
        } else if (route.skip) {
          entry.status = 'blocked'
          entry.reason = route.skip
        } else await visit(page, route, entry)
      } catch (error) {
        entry.status = 'error'
        const message = authenticated
          ? 'Session page failed to render or complete its checks'
          : error.message.split('\n')[0]
        report.errors.push({ path, width, message })
        console.error(path, width, message)
      } finally {
        await page.close()
      }
    }
  }
} catch (error) {
  report.errors.push({
    path: 'Browser run',
    width: 'all',
    message:
      process.env.A11Y_SIGN_IN === '1' || storageState
        ? 'Could not start or complete the session checks'
        : error.message,
  })
  throw error
} finally {
  try {
    await writeReports(browser, report, process.env.A11Y_OUTPUT || 'coverage')
  } finally {
    await browser.close()
  }
}
const totals = routeCoverage(report.routes)
console.log('Route coverage', totals)
if (hasFailures(report)) process.exitCode = 1
else if (totals.blocked || totals.partial || totals.error) process.exitCode = 2
