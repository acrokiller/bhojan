# Security

## What the app does and does not do

- Runs entirely in the browser. It sends no data anywhere and loads nothing from other websites.
- Stores dishes, plans and settings in the browser's `localStorage` on the device.
- Caches its own files with a service worker so it works offline.

## Reporting a problem

Use **Security > Report a vulnerability** on the repository page (GitHub private vulnerability reporting). Please do not open a public issue for security problems.

## Known limits

- **Meta-tag CSP.** GitHub Pages cannot set response headers, so the Content Security Policy is a `<meta>` tag. Directives that only work as headers, such as `frame-ancestors`, are not available.
- **Storage is not encrypted.** Anyone with access to the unlocked phone and the app can read the data. Backup files are plain JSON.
- **Public source.** On a free GitHub plan the repository must be public for Pages. The source holds no secrets and no personal data, and should be kept that way.
