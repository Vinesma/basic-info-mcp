# AGENTS.md

Notes for agents working on **basic-info-mcp** — a small MCP (Model Context
Protocol) server in TypeScript that exposes a few tools to AI agents:
getting the date/time, evaluating arithmetic expressions, converting units, among others.

## Layout

```
src/
  index.ts            HTTP entrypoint (Hono + @hono/node-server), /health + /mcp
  tools/
    index.ts          Tool registry + buildServer() (the single source of tools)
    *.ts              Tools get added here as a new .ts file.
test/                 node:test suites (one per tool + registry)
systemd/              Systemd service file for running the docker compose
.github               Github actions
```

## Concepts

- **Tool** = a pure function (in `src/tools/*.ts`) plus a registry entry in
  `src/tools/index.ts` that describes its name, title, description, input
  schema, and handler.
- **Registry-driven**: `buildServer()` iterates the `tools` array and calls
  `server.registerTool(...)` for each. There is exactly one place to register
  a tool.
- The server is served over HTTP (`/mcp` is the MCP endpoint; `/health` is a
  plain JSON health check). `HOST`/`PORT` come from env (see `.env.example`).

## Setup / run

```bash
npm install
npm run typecheck   # tsc --noEmit
npm test            # node:test via tsx
npm run lint        # eslint .
npm run format      # prettier --write . (normalize formatting)
npm run format:check # prettier --check .
npm run verify       # typecheck + lint + format:check + test (all-in-one)
npm start           # run the server
```

## Linting & formatting

- **ESLint** (flat config in `eslint.config.js`) uses `@babel/eslint-parser`
  with `@babel/preset-typescript` for `**/*.ts`. `typescript-eslint` is **not**
  used because TS 7 has no stable JS compiler API (see Gotchas). Type checking
  is owned entirely by `tsc --noEmit`.
- **Prettier** (`.prettierrc`, `printWidth: 100`) handles formatting. `.prettierignore`
  lists `node_modules` and `package-lock.json`.
- CI (`.github/workflows/node.js.yml`) runs `typecheck`, `lint`, and
  `format:check` before `test`. Keep all three green.
- Convention: run `npm run format` after editing, and fix `npm run lint`
  findings before considering a task as completed. `no-unused-vars` reports type-position
  references as warnings under the babel parser; that is expected.

Copy `.env.example` to `.env` and set `HOST`/`PORT` before running. `.env` is
gitignored.

## Setup / run (Docker)

```bash
docker compose up -d --build
```

## How to add a new tool

1. Write the pure logic in `src/tools/<name>.ts` and export a function. Keep it
   dependency-free and side-effect free where possible.
2. Add an entry to the `tools` array in `src/tools/index.ts`. The handler
   receives the validated input object (per `inputSchema`) and returns a text
   result via the shared `textResult()` helper:

   ```ts
   {
     name: "my-tool",
     title: "My Tool",
     description: "What the agent should use it for and when.",
     inputSchema: z.object({
       arg: z.string().describe("..."),
     }),
     handler: ({ arg }) => textResult(/* string response */),
   },
   ```

   - `inputSchema` is optional; omit it for tools with no arguments
     (e.g. `get-date-time`).
   - Keep `description` agent-facing: describe purpose, when to use it, and any
     constraints (units, allowed characters, etc.).

3. Add a test in `test/<name>.test.ts`.
4. Run `npm run typecheck` and `npm test`.

## How to add a test

- Use `node:test` (`import { test } from "node:test"`) and
  `node:assert/strict`.
- One file per tool or feature under `test/`. Files are auto-discovered by the
  `npm test` script (`node --import tsx --test test/*.test.ts`).
- Prefer deterministic assertions. For conversions, assert exact formatted
  strings (the formatter uses `toPrecision(12)`); for errors, assert that a
  value throws.

## Conventions

- Keep tools pure and unit-testable; put formatting/tables close to the logic.
- ESM only (`"type": "module"`, `NodeNext`); import siblings with `.js`
  extensions.
- `strict` tsconfig — no `any` in `src/` (the registry intentionally uses a
  loose `InputArgs` for handler variance).
- When the MCP SDK updates, check `node_modules/@modelcontextprotocol/server`
  types; `registerTool` expects `(args) => { content: [...] }`.

## Keep AGENTS.md useful

- This file is written for future agents, not just the current one. When you
  learn something non-obvious while working here — a gotcha, a convention that
  works, a dependency quirk, an env-var you discovered — add it so the next
  agent doesn't have to rediscover it. Prefer concrete, actionable notes over
  prose.
- If you are unsure whether something belongs here, err toward adding it; the
  file is a living log of hard-won context.

## Gotchas

- `no-unused-vars` reports type-position references as warnings under the babel
  parser (e.g. `UndiciInit`, `buildConnector` are used but flagged). Expected,
  not a real unused var; lint still exits 0.
- `calculate()` validates with a regex then uses `new Function`. It is safe
  against arbitrary code but not a full parser — document that trade-off.
- `registerTool`'s handler type accepts a sync or async return, so an `async`
  handler that `await`s `fetch` typechecks fine. If you define a local
  `handler: (input) => TextResult` shape, remember a `Promise<TextResult>` is
  not assignable to it.
- Tests import sibling modules with `.js` extensions (ESM resolution maps them
  to `.ts` via `tsx`). Add one `test/<name>.test.ts` per tool and keep the
  tool list in `test/tools.test.ts` in sync when registering a new tool.
- The Web tools are (`fetch-json`, `fetch-page`, `fetch-markdown`, `download-file`, `rss-feed`, `web-search`). The relevant gotchas while building them:
  - jsdom parses HTML by default, so void elements like RSS
    `<link>text</link>` lose their text content. For XML feeds, use
    `new DOMParser().parseFromString(xml, "application/xml")`.
  - `DOMParser` is a constructor, not a static method — call
    `new DOMParser().parseFromString(...)`. jsdom's `window.DOMParser` type also
    omits `parseFromString`, so cast the constructor.
  - `Node` is a browser global, not in Node's runtime. Use numeric `nodeType`
    constants (element `1`, text `3`).
  - `||` and `??` cannot be mixed without parentheses (TS5076).
  - `string.length` is characters, not bytes; use
    `new TextEncoder().encode(s).length` for a byte count.
  - `fetch-json`'s handler must `await` the fetch call — a sync handler that
    returns `textResult(fetchJson(...))` fails typecheck.
- SSRF guard (`src/tools/ssrf.ts`): `resolveAndValidate()` runs before every
  URL fetch. It strips brackets from IPv6 hostnames (`URL.hostname` returns
  `[::1]`) and calls `resolver.lookup()` (a small mutable holder around
  `dns.lookup`) so DNS is mocked in tests.
  - `net.IPv4Is*` helpers (`IPv4IsPrivate`, etc.) do NOT exist on the `net`
    module in this Node version — only `net.isIPv4`/`net.isIPv6`. Classify the
    ranges explicitly in `isPublicIp()`.
  - `dns.lookup` is writable but non-configurable on the ESM namespace, so
    `mock.method` (which uses `defineProperty`) throws "Cannot redefine
    property". Reassign the exported `resolver.lookup` in tests instead.
  - IPv6 `/7` mask is `0xfe80` (compare `0xfc00`), `/10` is `0xffc0` (compare
    `0xfe80`), `/8` is `0xff00` — don't eyeball the bit masks.
  - Tests that stub `globalThis.fetch` must also stub DNS (see
    `test/dns-mock.ts` + `before`/`after` hooks) or they fail on real DNS.
  - `web-search`'s handler must `await` the fetch call — a sync handler that
    returns `textResult(webSearch(...))` fails typecheck.
  - `fetch-markdown` returns the raw body verbatim (no HTML parsing). It accepts any `text/*` content type, which covers `text/markdown` and the `text/plain` that raw.githubusercontent.com serves for `.md` files; it rejects everything else with a hint pointing at `fetch-page`/`fetch-json`/`download-file`. The body has a UTF-8 BOM stripped. HTML-rendered markdown (e.g. GitHub README pages) is out of scope — that's `fetch-page`'s job.
  - `notify` (Gotify): auth is the `X-Gotify-Key` header with the app token (not
    Bearer, not a query param). Extras like `client::display` are only honored on
    `POST /message` with an `application/json` body, so always send JSON. The base
    URL comes from `GOTIFY_URL`/`GOTIFY_TOKEN` env (no SSRF guard, like
    `web-search`). `priority` is 0-10 (0=silent, 1-3=icon, 4-7=+sound, 8-10=+vib);
    omit it to use the app default. Failures throw `status <code>: <body excerpt>`.
    The handler reads both env vars and returns a friendly `textResult` (no throw)
    when either is missing.
