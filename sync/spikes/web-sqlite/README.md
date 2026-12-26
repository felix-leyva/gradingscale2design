# Web SQLite spike: prototype and demo

Results: [`../../spike-web-sqlite.md`](../../spike-web-sqlite.md). This is throwaway code to repeat the measurements and to try other browsers. It is not production code.

## Build

In a clean worktree of `gradingscale2` (the patch was made on `1b28937` and also applies to `37a0051`):

```bash
git apply <this folder>/prototype.patch
export SENTRY_DSN=x SENTRY_ORG=x SENTRY_PROJECT_NAME=x SENTRY_AUTH_TOKEN=x
./gradlew kotlinWasmUpgradeYarnLock :spike:websqlite:wasmJsBrowserDistribution   # test harness
./gradlew :composeApp:wasmJsBrowserDistribution                                  # the whole app on SQLite
```

## Run

```bash
node tests/serve.js <gradingscale2>/spike/websqlite/build/dist/wasmJs/productionExecutable 8095
node tests/chromium-basics.js            # needs Playwright
node tests/chromium-two-tabs.js          # includes the Shared-mode failure
node tests/chromium-closed-mid-write.js  # kills its own Chromium processes
node tests/chromium-20mb.js
node tests/chromium-migration.js
node tests/chromium-incognito.js
node tests/firefox.js <path to firefox>  # needs puppeteer-core
```

`tests/chromium-full-app.js` expects the `composeApp` distribution on port 8096.

## Safari (the part not tested)

Serve the harness folder, then open `http://localhost:8095/selftest.html` in Safari on the same Mac. The results appear in the terminal of `serve.js`, ending with `DONE`. `probe.html` only answers whether OPFS works at all. For an iPhone the folder must be served over HTTPS (OPFS needs a secure context), and `serve.js` then has to listen on more than `127.0.0.1`.
