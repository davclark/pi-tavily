# Releasing `@tavily/pi-extension`

## Prerequisites

- npm account with publish access to `@tavily/pi-extension`
- Pi installed locally
- Tavily API key available for testing

```bash
export TAVILY_API_KEY=tvly-...
```

## 1) Install dependencies

```bash
npm install
```

## 2) Run checks

```bash
npm run check
```

## 3) Test locally in Pi

Normal local run:

```bash
pi -e ./index.ts
```

Isolated run:

```bash
pi --no-session --no-skills --no-prompt-templates --no-context-files --no-extensions -e ./index.ts
```

Recommended smoke tests:

- Search prompt:
  ```text
  Search the web for the latest Tavily announcements.
  ```
- Fetch prompt:
  ```text
  Fetch https://docs.tavily.com and summarize it.
  ```
- Validation errors:
  - `web_search.chunks_per_source` without `search_depth: "advanced"`
  - `web_fetch.chunks_per_source` without `query`
  - more than 20 URLs in `web_fetch`
- Missing API key:
  ```bash
  unset TAVILY_API_KEY
  ```
- Cancellation:
  - start a slow tool call and press `Esc`
- Progress:
  - confirm interim status/partial updates appear during slower requests

## 4) Verify package contents

Dry run:

```bash
npm run pack:check
```

Create tarball:

```bash
npm pack
```

Inspect tarball contents:

```bash
tar -tf tavily-pi-extension-*.tgz
```

Expected published files include:

- `package/package.json`
- `package/index.ts`
- `package/README.md`
- `package/RELEASING.md`
- `package/docs/...`

## 5) Version bump

Choose one:

```bash
npm version patch
npm version minor
npm version major
```

## 6) Publish to npm

First publish for a scoped public package:

```bash
npm publish --access public
```

Subsequent publishes are usually:

```bash
npm publish
```

## 7) Verify published package

```bash
npm view @tavily/pi-extension version
```

Install through Pi:

```bash
pi install npm:@tavily/pi-extension
```

Then run Pi and confirm `web_search` and `web_fetch` are available.

## Suggested release command sequence

```bash
npm install
npm run check
npm run pack:check
pi --no-session --no-skills --no-prompt-templates --no-context-files --no-extensions -e ./index.ts
npm version patch
npm publish --access public
```
