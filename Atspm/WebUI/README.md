This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `pages/index.tsx`. The page auto-updates as you edit the file.

[API routes](https://nextjs.org/docs/api-routes/introduction) can be accessed on [http://localhost:3000/api/hello](http://localhost:3000/api/hello). This endpoint can be edited in `pages/api/hello.ts`.

The `pages/api` directory is mapped to `/api/*`. Files in this directory are treated as [API routes](https://nextjs.org/docs/api-routes/introduction) instead of React pages.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## WCAG 2.1 A and AA browser checks

Use a configured English WebUI with Chrome installed, working local APIs, the public Reports menu and at least one FAQ. Run from this directory. Set A11Y_BROWSER to msedge to use installed Edge. The default target is http://localhost:3000.

```powershell
npm ci
$env:A11Y_URL = 'http://localhost:3191'
npm run test:a11y
```

### Signed-in coverage

Set the following options before the test command for a second run. Use valid existing records from the target instance. Omit any ID you do not have. The report marks the corresponding editor as blocked.

```powershell
$env:A11Y_SIGN_IN = '1'
$env:A11Y_LOCATION_ID = '<location database ID>'
$env:A11Y_ROUTE_ID = '<route ID>'
$env:A11Y_SEGMENT_ID = '<segment ID>'
npm run test:a11y
```

In the separate test window, sign in with an authorized test account. The runner waits up to ten minutes for the app to return to Performance Measures. It copies the local session cookies into memory and closes the window. Alternatively, unset A11Y_SIGN_IN and point A11Y_STORAGE_STATE to an authorized Playwright storage state file kept outside the repository. Treat that file as a secret. Use a dedicated test instance and repeat for each relevant role. Only account, administration, data, watchdog and restricted report pages receive this session. A password change page requires a valid reset session with username and resetToken cookies. The test does not request a reset or submit a password change.

### Interpreting results

The runner discovers Next.js pages from `src/pages`, excluding API handlers and framework files beginning with an underscore. The inventory includes Next.js redirect aliases, location selection and detail, and new and existing segment views. Unmapped dynamic pages remain visible as coverage gaps. Add their examples and page readiness markers in `scripts/accessibility-routes.mjs`. New ordinary pages default to a visible h1. Check that your gateway serves /data/export and /data/usage from the frontend.

Each target is checked at 1440 and 320 CSS pixels. A redirect to login or unauthorized access does not count as a completed scan. SSO checks the cancellation redirect only. Additional scans include the first FAQ disclosure, login validation, navigation, the Reports menu, the 50th percentile view, profile editing, location tabs and watchdog tabs. Initial page scans do not cover every data state, modal, chart, role or complete workflow.

To scan generated Purdue Phase Termination and Yellow and Red Actuations charts, set `A11Y_CHART_LOCATION` to a location identifier with event data and `A11Y_CHART_START` and `A11Y_CHART_END` to local ISO date-times before running `npm run test:a11y`. The runner checks the rendered charts at both widths and tests the Charts disclosure for multi-chart results.

If the local speed service is unavailable, set `$env:A11Y_SPEED_FIXTURES = '1'` to run additional browser-local sample checks on impact and segment pages. The runner labels these scans and keeps live coverage gaps open. Sample data is limited to localhost and 127.0.0.1 and is skipped when SPEED_URL is configured.

Set A11Y_OUTPUT to a separate directory for each role if you want to keep reports side by side. By default, each run replaces `coverage/accessibility.html` (expandable details), `coverage/accessibility.pdf` (print summary) and `coverage/accessibility.json` (machine-readable results). The inventory shows both widths, reasons for blocked pages, and which routes were only partially checked. Review reports for sensitive content before sharing. The checkout revision identifies the test code. Record the deployed build separately if it differs.

- Exit 0 means all planned scans and redirects completed without detected violations, errors or horizontal overflow.
- Exit 1 indicates an automated violation, overflow, no scans or a test error.
- Exit 2 indicates incomplete coverage when the completed checks otherwise passed.

Review inconclusive axe results manually. Verify full workflows with representative data, assistive technology, zoom, text spacing and supported languages and devices. Include maps, charts, downloaded content and any separately delivered mobile apps before claiming conformance.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
