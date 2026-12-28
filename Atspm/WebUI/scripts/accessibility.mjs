import axe from 'axe-core'
import { chromium } from 'playwright-core'
import {
  checkoutRevision,
  hasFailures,
  writeReports,
} from './accessibility-report.mjs'

const base = new URL(process.env.A11Y_URL || 'http://localhost:3000')
const pages = [
  ['/login', '#password'],
  ['/register', '#firstName'],
  ['/password-reset', 'form #email'],
  ['/faq', '.MuiAccordionSummary-root'],
  ['/about', 'text=About ATSPM'],
  ['/unauthorized', 'text=Unauthorized Access'],
  ['/performance-measures', '[role="tab"]'],
]
const channel = process.env.A11Y_BROWSER || 'chrome'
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

async function scan(page, state) {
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
  report.scans.push({ state, viewport: page.viewportSize(), ...result })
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

try {
  for (const [path, ready] of pages) {
    for (const width of [1440, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      page.setDefaultTimeout(20000)
      try {
        const response = await page.goto(new URL(path, base).href, {
          waitUntil: 'domcontentloaded',
          timeout: 120000,
        })
        if (!response?.ok() || new URL(page.url()).pathname !== path)
          throw new Error(
            'Unexpected response or redirect ' + response?.status()
          )
        await page.locator(ready).first().waitFor({ state: 'visible' })
        await page.getByRole('button', { name: 'User Menu' }).waitFor()
        await page.addScriptTag({ content: axe.source })
        await scan(page, path)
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
      } catch (error) {
        report.errors.push({ path, width, message: error.message })
        console.error(path, width, error.message)
      } finally {
        await page.close()
      }
    }
  }
} catch (error) {
  report.errors.push({
    path: 'Browser run',
    width: 'all',
    message: error.message,
  })
  throw error
} finally {
  try {
    await writeReports(browser, report)
  } finally {
    await browser.close()
  }
}
if (hasFailures(report)) process.exitCode = 1
