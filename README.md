# Bhojan

A small app for planning the week's dinners. Keep a bank of dishes with their ingredients, pick a dinner for each night on Sunday, and get a shopping list of what to buy.

It is a static web app (no server, no account, no tracking). It installs on Android from Chrome and works offline. Your dishes and plans are stored on the phone only.

## Put it on GitHub Pages

1. Create a new repository on GitHub (public is fine: the code holds no personal data, and free accounts need a public repo for Pages).
2. Push this folder to it:

   ```sh
   git init -b main
   git add .
   git commit -m "Bhojan"
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```

3. In the repository go to **Settings > Pages** and set **Source** to **GitHub Actions**.
4. The **Deploy to GitHub Pages** workflow runs on every push to `main`. When it finishes, the site is at `https://<you>.github.io/<repo>/`.

## Install on Android

1. Open the Pages address in Chrome on the phone.
2. Open the Chrome menu and choose **Install app** (or **Add to Home screen**).
3. Open it from the home screen icon. It runs full screen and works without a connection.

## Your data

Everything lives in the browser's storage on that phone.

- Use **Recipes > Download backup** now and then. The file is plain JSON.
- Use **Restore from backup** to bring it back, or to move to a new phone. Restoring merges into what is already there.
- Clearing Chrome's site data for the app deletes your dishes. A backup is the only copy.

## Security design

- **No third-party requests.** Fonts are self-hosted. There are no analytics, ads, CDNs or APIs.
- **Strict Content Security Policy** (a `<meta>` tag in `site/index.html`): everything is limited to the app's own files. No inline scripts or styles, no `eval`, no form posts, no plugins, no base-tag tricks.
- **Output is escaped.** Every value that reaches the page goes through one escaping function. Dish names and ingredients are shown as text.
- **Input is validated.** Anything read from storage or a backup file is checked against a schema with size limits, safe ids and cleaned text. Objects have no prototype, so keys like `__proto__` cannot do harm. Backup files over 1 MB are refused.
- **Offline cache is scoped.** The service worker only answers same-origin GET requests from its own versioned cache. Each deploy replaces the cache.
- **Tests run before every deploy** (`node --test "test/*.test.mjs"`). They check the CSP, that no inline code or external URL has crept in, and the data validation.
- **Locked-down pipeline.** The workflow has read-only repository access plus the two permissions Pages needs. Actions are pinned to commit SHAs and Dependabot proposes updates weekly.

Limits worth knowing: GitHub Pages cannot send custom HTTP headers, so the CSP is delivered by `<meta>` and cannot include `frame-ancestors` (anti-framing). Data in browser storage is not encrypted; anyone who can unlock the phone and open the app can read it. See `SECURITY.md`.

### Settings to switch on in the repository

- Your GitHub account: two-factor authentication, preferably with a passkey.
- **Settings > Branches:** protect `main` (require a pull request, block force pushes).
- **Settings > Code security:** enable Dependabot alerts, secret scanning and private vulnerability reporting.
- **Settings > Pages:** turn on **Enforce HTTPS**.

## Develop

```sh
node --test "test/*.test.mjs"      # tests
python3 -m http.server -d site     # run locally at http://localhost:8000
```

Files: `site/index.html` (page and CSP), `site/logic.js` (parsing, shopping list, validation), `site/app.js` (interface), `site/sw.js` (offline cache), `site/manifest.webmanifest` (install details).

Fonts: Bricolage Grotesque, DM Sans and DM Mono, under the SIL Open Font License (licenses in `site/fonts/`).
