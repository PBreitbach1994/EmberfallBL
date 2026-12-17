# End-to-end checks

These start a throwaway server (its own temporary data folder and port) and drive the real API or a
real browser. Build first: `npm run build`.

- `npm run e2e` — API checks for treks (setting out, travel, events, ambushes, camp, arrival, autonomous parties).
- `npm run e2e:ui` — a Playwright tour of the main screens on desktop and phone; screenshots go to `e2e-shots/`
  and any page error fails the run. Needs Playwright with Chromium installed (set `NODE_PATH` to the
  global `node_modules` that holds it if it isn't a project dependency).
