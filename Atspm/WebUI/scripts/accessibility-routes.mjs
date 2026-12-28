import { readdirSync } from 'node:fs'
import { sep } from 'node:path'
import nextConfig from '../next.config.js'

const markers = {
  '/404': 'text=404 - Page Not Found',
  '/login': '#password',
  '/register': '#firstName',
  '/password-reset': 'form #email',
  '/change-password': 'input[type=password]',
  '/verify-user': '#password',
  '/faq': '.MuiAccordionSummary-root',
  '/about': 'text=About ATSPM',
  '/unauthorized': 'text=Unauthorized Access',
  '/performance-measures': '[role="tab"]',
  '/time-space-diagrams': '[role="tab"]',
  '/speed-management-tool': '[role="tab"]',
  '/watchdog': '[role="tab"]',
  '/user/profile': 'input[name=email]',
  '/admin/measure-defaults': '.MuiAccordionSummary-root',
  '/admin/segments': '[role=combobox]',
  '/data/usage': '.MuiDataGrid-root',
  '/admin/versions': 'text=Manage Data Source & Processing',
}
const editors = {
  '/admin/locations/[[...id]]': [
    'A11Y_LOCATION_ID',
    '[aria-label="Location Tabs"]',
  ],
  '/admin/routes/[id]/edit': ['A11Y_ROUTE_ID', 'label:has-text("Route Name")'],
  '/admin/segments/[id]': ['A11Y_SEGMENT_ID', '#general-tab'],
}

export function pagePaths() {
  return readdirSync('src/pages', { recursive: true })
    .map((file) => file.split(sep).join('/'))
    .filter(
      (file) =>
        !file.startsWith('api/') &&
        !file.startsWith('_') &&
        /\.(jsx?|tsx?)$/.test(file) &&
        !file.endsWith('.d.ts')
    )
    .map(
      (file) =>
        ('/' + file).replace(/\.(jsx?|tsx?)$/, '').replace(/\/index$/, '') ||
        '/'
    )
    .sort()
}

export async function routePlan(env = process.env) {
  const routes = new Map()
  const add = (path, options = {}) => routes.set(path, { path, ...options })
  for (const path of pagePaths()) {
    if (path === '/sso-login') {
      add(path, {
        url: '/sso-login?error=cancelled',
        destination: '/login',
        note: 'SSO cancellation only',
      })
    } else if (editors[path]) {
      const [variable, ready] = editors[path]
      if (path.includes('[[...id]]'))
        add('/admin/locations', { ready: '[role=combobox]' })
      if (path === '/admin/segments/[id]') add('/admin/segments/new', { ready })
      const id = env[variable]
      if (!id)
        add(path, { skip: 'Set ' + variable + ' to an existing test record' })
      else if (
        !/^[a-zA-Z0-9_-]+$/.test(id) ||
        (variable === 'A11Y_SEGMENT_ID' && id === 'new')
      )
        throw Error('Invalid ' + variable)
      else add(path.replace(/\[.*\]/, id), { ready })
    } else if (path.includes('[')) {
      add(path, { skip: 'Needs a dynamic route example' })
    } else {
      const ready =
        markers[path] ?? (path.startsWith('/admin/') ? 'table' : 'h1')
      add(path, { ready })
    }
  }
  for (const { source, destination } of await nextConfig.redirects())
    add(source, { destination })
  return [...routes.values()]
}

export function usesSession(path) {
  return (
    path.startsWith('/admin/') ||
    path.startsWith('/data/') ||
    [
      '/watchdog',
      '/user/profile',
      '/verify-user',
      '/change-password',
      '/reports/left-turn-gap',
      '/left-turn-gap-report',
    ].includes(path)
  )
}
