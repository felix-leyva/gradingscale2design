# Web SQLite spike: prototype and demo

Results: [`../../spike-web-sqlite.md`](../../spike-web-sqlite.md). This is throwaway code to repeat the measurements and to try other browsers. It is not production code.

## Build

In a clean worktree of `gradingscale2` at `1b28937`. `main` has changed the same web module since (#99), so the patch does not apply there:

```bash
git checkout 1b28937
git apply <this folder>/prototype.patch
export SENTRY_DSN=x SENTRY_ORG=x SENTRY_PROJECT_NAME=x SENTRY_AUTH_TOKEN=x
./gradlew kotlinWasmUpgradeYarnLock :spike:websqlite:wasmJsBrowserDistribution   # test harness
./gradlew :composeApp:wasmJsBrowserDistribution                                  # the whole app on SQLite
```

The patch forces `@sqlite.org/sqlite-wasm` 3.54.1-build1 (root `build.gradle.kts`). To see the corruption the driver's own 3.53.0 causes, remove that block, delete `build/wasm/package.json`, build again and run `chromium-crash-large-tx.js`. Whether a run hits it depends on when the tab closes.

## Run

```bash
node tests/serve.js <gradingscale2>/spike/websqlite/build/dist/wasmJs/productionExecutable 8095
node tests/chromium-basics.js                  # needs Playwright
node tests/chromium-one-tab.js                 # the recommended setup: hand-over between tabs
node tests/chromium-closed-mid-write.js        # kills its own Chromium processes
node tests/chromium-crash-large-tx.js          # large transaction, tab closed or browser killed
node tests/chromium-why-not-multi-tab.js       # the two failures of the multi-tab modes
node tests/chromium-20mb.js
node tests/chromium-migration.js
node tests/chromium-incognito.js
node tests/firefox.js <path to firefox>        # needs puppeteer-core
```

`tests/chromium-full-app.js` expects the `composeApp` distribution on port 8096 (serve it with `serve.js` too).

## Safari (the part not tested)

Run `serve.js` as above, then open `http://localhost:8095/selftest.html` in Safari on the same Mac. The results appear in the terminal of `serve.js`, ending with `DONE`. `probe.html` only answers whether OPFS works at all. The self-test does not take the tab lock, switch tabs or cut off a large transaction: check those by hand. For an iPhone the folder must be served over HTTPS (OPFS needs a secure context), and `serve.js` then has to listen on more than `127.0.0.1`.
