# pi-tavily

Private fork of the Tavily extension for the Pi coding agent
(`@tavily/pi-extension`), maintained locally. Installed in Pi from this
git remote instead of npm:

```bash
pi install git+ssh://git@github.com/davclark/pi-tavily.git
```

## What it adds

This extension adds two Tavily-powered tools to Pi:

- `web_search` — search the web with Tavily Search
- `tavily_extract` — extract content from one or more URLs with Tavily Extract
  (renamed from `web_fetch`; the plain `web_fetch` name is reserved for a
  local, dependency-free fetch tool that makes direct HTTP requests)

## Authentication

v1 uses an API key via environment variable:

```bash
export TAVILY_API_KEY=tvly-...
```

OAuth / Pi-native login flow is not included yet.

## Install

### From npm

```bash
pi install npm:@tavily/pi-extension
```

### Local development

From this repo:

```bash
npm install
pi -e ./index.ts
```

### Isolated local testing

To test only this extension without other skills/extensions interfering:

```bash
pi --no-session --no-skills --no-prompt-templates --no-context-files --no-extensions -e ./index.ts
```

## Example prompts

### Search

```text
Search the web for the latest Tavily announcements.
```

```text
Search the web for recent Tavily news from the last month. Use news topic, advanced depth, include an answer, and include favicons.
```

```text
Search the web for the exact phrase "Tavily Search" and exclude reddit.com.
```

### Fetch / extract

```text
Fetch https://docs.tavily.com and summarize it.
```

```text
Fetch these pages and compare them:
https://docs.tavily.com/documentation/api-reference/endpoint/search
https://docs.tavily.com/documentation/api-reference/endpoint/extract
```

```text
Fetch these URLs and extract only content relevant to API credits and pricing:
https://docs.tavily.com/documentation/api-reference/endpoint/search
https://docs.tavily.com/documentation/api-reference/endpoint/extract
```

## Tool behavior

### `web_search`

Backed by Tavily Search.

Supports the full v1 parameter surface defined in `docs/tool-contract.md`, including:
- `search_depth`
- `topic`
- `time_range`
- `start_date` / `end_date`
- `include_domains` / `exclude_domains`
- `include_answer`
- `include_raw_content`
- `include_images`
- `include_favicon`
- `auto_parameters`
- `exact_match`
- `include_usage`

### `tavily_extract`

Backed by Tavily Extract.

Supports the full v1 parameter surface defined in `docs/tool-contract.md`, including:
- `urls` (array of URLs, up to 20)
- `query`
- `chunks_per_source`
- `extract_depth`
- `format`
- `include_images`
- `include_favicon`
- `timeout`
- `include_usage`

## Failure behavior

Both tools turn non-cancellation failures into explicit tool results
(`isError: true`) instead of throwing, so the model can decide what to do:

- **HTTP 5xx from `api.tavily.com`** (e.g., `503 Error: {...}`) — reported as a
  transient upstream failure; the result says to retry the same call or fall
  back to the local `web_fetch` tool.
- **HTTP 4xx** — reported as a rejected request with the Tavily error body;
  the result says to fix the query/URLs or use the local fetch tool.
- **Missing `TAVILY_API_KEY`** — reported with a hint to set the key or use
  the local fetch tool.
- **Cross-field validation errors** (see Validation rules) — reported verbatim.

Cancellation still throws, so pi's abort UX works unchanged.

## Validation rules

The extension currently enforces a few important contract rules:

- `web_search.chunks_per_source` requires `search_depth: "advanced"`
- `web_search.country` is only valid with `topic: "general"`
- `tavily_extract.chunks_per_source` requires `query`
- `tavily_extract` allows a maximum of 20 URLs

## Notes

- Public Pi tool parameters use Tavily-style `snake_case`.
- For deep page extraction, prefer `web_search` to discover URLs first, then
  the local `web_fetch` tool for static pages; use `tavily_extract` only for
  JS-rendered pages or when Tavily's query-reranked chunks are specifically needed.
- Large outputs may be truncated for Pi context safety, with the full output saved to a temp file.

## Releasing

See `RELEASING.md` for the local test, packaging, and npm publish workflow.

## Contract

The public tool contract for v1 lives here:

- `docs/tool-contract.md`

## Repository name vs package name

This repository is named `pi-tavily`, while the published npm package is:

```bash
@tavily/pi-extension
```
