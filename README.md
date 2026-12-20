# For Rona

A private cycle tracker in ivory and violet. It's one web page, saved to her phone's home screen.
Her data stays on her phone: there is no server, no account and no tracking.

## Put it online (Vercel, one time)

1. Sign in at vercel.com and choose **Add New → Project**.
2. Import the GitHub repo `johenworkss/ronami-psychol`.
3. Framework preset: **Other**. Leave the build command empty. Output directory: `.`
4. Deploy. Vercel gives you an address like `https://<project>.vercel.app`.

Every push to the main branch redeploys it. Her app picks up the new version the next time she opens it twice.

## Install on her phone

- **iPhone:** open the address in **Safari**, tap **Share**, then **Add to Home Screen**.
  Use the home-screen icon, not the Safari tab: Safari can clear data for tabs that go unused for a week.
- **Android:** open it in **Chrome**, tap the **⋮** menu, then **Install app**.

## No backups

There is no backup or restore, and no "forgot passcode". Her data exists only in this app on this phone.
It is lost if she deletes the home-screen app, changes phones, or the phone clears the site's data.
If she forgets the passcode, the only way in is clearing the site's data in her phone's settings, which erases everything.

## Development

```bash
npm test
```

This runs the logic tests (`tests/cycle.test.mjs`) and the browser tests (`tests/ui.test.mjs`, using Playwright).
When you change a file, bump `CACHE` in `sw.js` (for example to `rona-v2`) so old copies get cleared.
