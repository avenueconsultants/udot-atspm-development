import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

export function checkoutRevision() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return 'unknown'
  }
}

export function hasFailures(report) {
  return (
    !report.scans.length ||
    report.errors.length > 0 ||
    report.scans.some((s) => s.violations.length || s.overflowPixels > 0)
  )
}

const esc = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

const group = (items, key) => {
  const m = new Map()
  for (const x of items) {
    const k = key(x)
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(x)
  }
  return [...m]
}

export function routeCoverage(routes) {
  const totals = { scanned: 0, redirect: 0, blocked: 0, partial: 0, error: 0 }
  for (const { checks } of routes) {
    const statuses = new Set(checks.map((c) => c.status))
    if (
      checks.length !== 2 ||
      ![320, 1440].every((width) => checks.some((c) => c.width === width)) ||
      statuses.has('pending') ||
      statuses.has('error')
    )
      totals.error++
    else if (statuses.size > 1) totals.partial++
    else totals[checks[0].status]++
  }
  return totals
}

function inventory(routes) {
  const labels = {
    scanned: 'Scanned',
    blocked: 'Blocked',
    partial: 'Partial',
    redirect: 'Redirect',
    error: 'Error',
    pending: 'Not run',
  }
  return `<h2>Route inventory</h2>
 <p>Scanned means the requested page rendered and was checked. Redirects verify navigation only. Blocked pages could not be scanned with live data at that width. Partial scans cover only the content that loaded.</p>
 <table class="inventory">
 <thead><tr><th scope="col">Path</th><th scope="col">1440 px</th><th scope="col">320 px</th><th scope="col">Notes</th></tr></thead>
 <tbody>${routes
   .map(({ path, checks }) => {
     const cells = [1440, 320].map(
       (w) => labels[checks.find((c) => c.width === w)?.status] ?? 'Not run'
     )
     const notes = [...new Set(checks.map((c) => c.reason).filter(Boolean))]
     return `<tr><th scope="row">${esc(path)}</th><td>${cells[0]}</td><td>${cells[1]}</td><td>${esc(notes.join(' / '))}</td></tr>`
   })
   .join('')}</tbody></table>`
}

function renderHtml(r, css) {
  const totals = routeCoverage(r.routes)
  const sampleCount = r.scans.filter((scan) => scan.sample).length
  const gaps = totals.partial + totals.blocked + totals.error
  const failed = hasFailures(r)
  const scans = r.scans,
    rows = group(scans, (s) => s.state)

  const rules = (k) =>
    group(
      scans.flatMap((s) =>
        s[k].map((v) => ({ ...v, state: s.state, width: s.viewport.width }))
      ),
      (v) => v.id
    )
  const review = rules('incomplete'),
    failures = rules('violations')
  const count = (a) => a.reduce((n, x) => n + x.nodes.length, 0)
  const instructions = {
    'color-contrast':
      'Check text against its actual background, including hover and focus states. Overlapping layers can prevent a reliable automated reading.',
    'aria-hidden-focus':
      'Tab and Shift+Tab through the open drawer. Check that focus stays inside and returns to the trigger when closed.',
    'aria-valid-attr-value':
      'Open the flagged control and verify that aria-controls references its visible listbox or menu.',
    'label-content-name-mismatch':
      'Compare the map zoom controls with their spoken names and test voice activation.',
  }
  function renderScan(item) {
    const issues = group(item.nodes, (node) => node.failureSummary)
    return `<h4>${esc(item.state)} · ${item.width} px</h4>
    ${issues
      .map(
        ([reason, nodes]) => `
      <p>${esc(reason)}</p>
      <ul>${nodes.map((node) => '<li><code>' + esc(node.target.join(' → ')) + '</code></li>').join('')}</ul>
    `
      )
      .join('')}`
  }

  function detail(groups) {
    return groups
      .map(([id, items]) => {
        const states = [...new Set(items.map((item) => item.state))]
        const guidance =
          instructions[id] ||
          items[0].nodes[0]?.failureSummary ||
          'Inspect the affected elements in the HTML report.'
        return `<article>
        <h3>${esc(id)} · ${count(items)} ${count(items) === 1 ? 'occurrence' : 'occurrences'}</h3>
        <p>${esc(guidance)}</p>
        <p>${esc(states.join(', '))}</p>
        <details><summary>Inspect affected elements</summary>${items.map(renderScan).join('')}</details>
      </article>`
      })
      .join('')
  }
  const overflow = scans.filter((s) => s.overflowPixels > 0)

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ATSPM | WCAG 2.1 accessibility test report</title>
<style>${css}</style><main><header><small>ATSPM WEBUI &nbsp; / &nbsp; INTERNAL TEST REPORT</small><h1>WCAG 2.1 accessibility results</h1>
<p>Level A and AA automated checks · ${esc(r.started.slice(0, 19).replace('T', ' '))} UTC · Test checkout ${esc(r.revision)}</p></header>
<section>${[
    [scans.length, 'Browser scans'],
    [failures.reduce((n, [, a]) => n + count(a), 0), 'Axe violations'],
    [r.errors.length, 'Test errors'],
    [review.length, 'Rules to review'],
  ]
    .map(([n, t]) => '<div><b>' + n + '</b>' + t + '</div>')
    .join('')}</section>
<p><strong>${r.routes.length} route targets</strong> · ${totals.scanned} scanned at both widths · ${totals.redirect} redirects · ${totals.blocked} blocked · ${totals.partial} partial · ${totals.error} with errors</p>
${sampleCount ? '<p>Of these scans, ' + (scans.length - sampleCount) + ' used the local application and ' + sampleCount + ' used sample speed records. Sample checks cover interface behavior only and leave live coverage gaps open.</p>' : ''}
${r.chartExample ? '<p>Generated charts for location ' + esc(r.chartExample.location) + ' from ' + esc(r.chartExample.start) + ' to ' + esc(r.chartExample.end) + '. Narrow charts are checked for keyboard scrolling. Multi-chart controls are checked with Enter, Tab and Escape.</p>' : ''}
<aside><strong>${failed ? 'Automated checks failed.' : gaps ? 'Route coverage is incomplete.' : 'Automated checks passed.'} Manual review remains open.</strong> Session mode — ${esc(r.session)}. Only the listed states were tested. They cannot establish full conformance or replace an independent assessment. Review occurrences may repeat across widths and states.</aside>
<p>${esc(r.channel)} ${esc(r.browser)} · axe-core ${esc(r.axe)} · ${esc(r.origin)}</p>
${r.errors.length ? '<h2>Test errors</h2>' : ''}
${r.errors.map((e) => '<p><strong>' + esc(e.path) + ' · ' + esc(e.width) + ' px</strong> ' + esc(e.message) + '</p>').join('')}
${failures.length ? '<h2>Automated violations</h2>' + detail(failures) : ''}
${scans.length ? '' : '<p><strong>No scans completed. Check the test errors before interpreting the counts.</strong></p>'}
<h2>Scanned pages and states</h2>
<p>Counts show flagged elements. Review counts flag uncertainty. Values follow the width order in each row.</p>
<table><thead><tr><th scope="col">Page or state</th><th scope="col">Width (px)</th><th scope="col">Violations</th><th scope="col">Review</th><th scope="col">Overflow (px)</th></tr></thead><tbody>
${rows.map(([key, a]) => '<tr><th scope="row">' + esc(key) + '</th>' + [(s) => s.viewport.width, (s) => count(s.violations), (s) => count(s.incomplete), (s) => s.overflowPixels].map((fn) => '<td>' + a.map(fn).join(' / ') + '</td>').join('') + '</tr>').join('')}
</tbody></table>
<h2>Keyboard and reflow</h2>
<p>${r.keyboardChecks.length} Reports menu keyboard checks completed. ${
    r.keyboardChecks.length
      ? group(r.keyboardChecks, (k) => k.width)
          .map(
            ([w, a]) =>
              esc(a.map((x) => x.openedWith).join(', ')) + ' at ' + w + ' px'
          )
          .join('. ') + '.'
      : ''
  } Horizontal overflow occurred in ${overflow.length} scans.</p>

${review.length ? '<h2>Manual review queue</h2>' + detail(review) : ''}
${inventory(r.routes)}
<h2>Before contract sign-off</h2><p>Test complete authenticated workflows, assistive technology, zoom, text spacing, map and chart alternatives, exports, all supported languages and covered mobile apps. Record evidence, owners, remedies and retest dates for each applicable criterion.</p>
<p class="screen-only">Expand each rule for element selectors. The PDF summarizes the results.</p></main></html>`
}
export async function writeReports(browser, report, output = 'coverage') {
  await mkdir(output, { recursive: true })
  await writeFile(
    output + '/accessibility.json',
    JSON.stringify(report, null, 2)
  )
  const css = await readFile(
    new URL('./accessibility-report.css', import.meta.url),
    'utf8'
  )
  const html = renderHtml(report, css)
  await writeFile(output + '/accessibility.html', html)
  const page = await browser.newPage()
  try {
    await page.setContent(html)
    await page.pdf({
      path: output + '/accessibility.pdf',
      format: 'Letter',
      tagged: true,
      outline: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="font:9px Arial;color:#405467;width:100%;margin:0 0.55in">ATSPM · WCAG 2.1 A and AA <span style="float:right">Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',
      margin: {
        top: '0.5in',
        left: '0.55in',
        right: '0.55in',
        bottom: '0.6in',
      },
    })
  } finally {
    await page.close()
  }
  console.log(
    'Reports written to ' +
      output +
      ' (accessibility.html, accessibility.pdf, accessibility.json)'
  )
}
