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

Use a configured English instance with the public Reports menu, a working configuration API and at least one FAQ. Run from this WebUI directory with Chrome installed. Set A11Y_URL to the local web gateway, including its port. The default is http://localhost:3000.

```powershell
npm ci
$env:A11Y_URL = 'http://127.0.0.1:3191'
npm run test:a11y
```

Set A11Y_BROWSER to msedge to use installed Edge. The runner starts fresh signed-out browser contexts at 1440 and 320 CSS pixels wide. It checks login, registration, password reset, FAQ, About, unauthorized access and Performance Measures. It also checks empty login validation, password visibility, the first FAQ disclosure, and focus movement in and out of the Reports menu. It uses an empty login form and creates no account.

Each run replaces three files in `coverage/`, including when a check fails. Open `accessibility.html` for expandable findings and selectors, share `accessibility.pdf` for a printable summary, and use `accessibility.json` for automation. PDF output uses the same headless browser as the tests. The checkout revision identifies the test code. Record the deployed build separately if the target differs. It exits unsuccessfully for axe violations, horizontal page overflow, failed interactions or pages that fail to load. Check `errors` for coverage gaps and review `incomplete` findings manually. Save a copy with the tested commit ID and environment for each release.

Before claiming conformance, verify full workflows with representative data, authenticated roles, assistive technology, zoom, text spacing and supported languages and devices. Include maps, charts, downloaded content and any separately delivered mobile applications. Browser checks cover only the states exercised above.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
