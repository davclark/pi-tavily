# Tavily Pi Extension — v1 Tool Contract

This document defines the **public Pi tool interface** for the Tavily extension.
It is the v1 source of truth for:
- tool names
- public parameters
- parameter types
- enums
- defaults
- constraints
- backend API mapping

This document intentionally defines the **contract only**.
It does **not** define packaging, auth flow, implementation details, or code structure.

---

## v1 scope

Expose exactly **two** Pi tools:

1. `web_search`
2. `tavily_extract`

Rationale:
- keep the tool surface small for better model tool selection
- still expose the full useful parameter surface of Tavily Search and Extract

Not in v1:
- `crawl`
- `map`
- `research`

---

## Global contract rules

### Naming
All public tool parameters use **Tavily-style snake_case**.

Examples:
- `search_depth`
- `include_raw_content`
- `extract_depth`

Do **not** expose camelCase in the Pi tool contract.

### URL batching
- `tavily_extract` accepts multiple URLs.
- The public parameter is always `urls`, not `url`.

### Output safety
Tool outputs may later be truncated for Pi context safety, but truncation is **not** part of the public parameter contract.

---

# Tool: `web_search`

## Purpose
Search the web using Tavily Search.

## Backend mapping
- Pi tool name: `web_search`
- Tavily backend: `search()`

## Public parameter contract

| Parameter | Type | Required | Default | Allowed values / constraints |
|---|---|---:|---|---|
| `query` | string | yes | none | Search query |
| `search_depth` | enum | no | `basic` | `advanced`, `basic`, `fast`, `ultra-fast` |
| `chunks_per_source` | integer | no | `3` | `1` to `3`; available only when `search_depth` is `advanced` |
| `max_results` | integer | no | `5` | `0` to `20` |
| `topic` | enum | no | `general` | `general`, `news`, `finance` |
| `time_range` | enum | no | `null` | `day`, `week`, `month`, `year`, `d`, `w`, `m`, `y` |
| `start_date` | string | no | `null` | `YYYY-MM-DD` |
| `end_date` | string | no | `null` | `YYYY-MM-DD` |
| `include_answer` | boolean or enum | no | `false` | `false`, `true`, `basic`, `advanced` |
| `include_raw_content` | boolean or enum | no | `false` | `false`, `true`, `markdown`, `text` |
| `include_images` | boolean | no | `false` | Include top-level query images and per-result images |
| `include_image_descriptions` | boolean | no | `false` | Only meaningful when `include_images` is `true` |
| `include_favicon` | boolean | no | `false` | Include favicon URL for each result |
| `include_domains` | string[] | no | `[]` | Maximum `300` domains |
| `exclude_domains` | string[] | no | `[]` | Maximum `150` domains |
| `country` | string enum | no | `null` | Tavily-supported country enum; available only when `topic` is `general` |
| `auto_parameters` | boolean | no | `false` | Tavily auto-configures parameters; explicit values override auto-selected ones |
| `exact_match` | boolean | no | `false` | Requires quoted phrases in `query`; filters to exact quoted phrase matches |
| `include_usage` | boolean | no | `false` | Include credit usage information |

## Semantics

### `query`
Primary search input.

### `search_depth`
Controls the latency vs. relevance tradeoff and how `results[].content` is generated.

Allowed values:
- `advanced`: highest relevance, higher latency, returns multiple semantically relevant snippets per URL, configurable via `chunks_per_source`, costs 2 API credits
- `basic`: balanced relevance/latency, returns one NLP summary per URL, costs 1 API credit
- `fast`: lower latency with good relevance, returns multiple semantically relevant snippets per URL, costs 1 API credit
- `ultra-fast`: lowest latency, returns one NLP summary per URL, costs 1 API credit

### `chunks_per_source`
Short content snippets, maximum 500 characters each.
Returned `content` may look like:
`<chunk 1> [...] <chunk 2> [...] <chunk 3>`

Contract constraints:
- default: `3`
- minimum: `1`
- maximum: `3`
- available only when `search_depth` is `advanced`

### `max_results`
Range:
- minimum: `0`
- maximum: `20`

### `topic`
Allowed values:
- `general`
- `news`
- `finance`

Notes:
- `news` is for real-time updates and major current events
- `general` is for broad general-purpose web search

### `time_range`
Allowed values:
- `day`
- `week`
- `month`
- `year`
- `d`
- `w`
- `m`
- `y`

### `start_date`, `end_date`
Date format:
- `YYYY-MM-DD`

### `include_answer`
Expose exactly as Tavily allows:
- `false`
- `true`
- `basic`
- `advanced`

Meaning:
- `true` or `basic` returns a quick answer
- `advanced` returns a more detailed answer

### `include_raw_content`
Expose exactly as Tavily allows:
- `false`
- `true`
- `markdown`
- `text`

Meaning:
- `true` or `markdown` returns cleaned result content in markdown
- `text` returns plain text and may increase latency

### `include_images`
When enabled, response includes:
- a top-level `images` list related to the query
- a per-result `images` array for each source

### `include_image_descriptions`
When `include_images` is `true`, each image may also include a `description`.

### `include_domains`
Constraint:
- maximum `300` domains

### `exclude_domains`
Constraint:
- maximum `150` domains

### `country`
Boosts results from a specific country.

Contract note:
- available only when `topic` is `general`
- implementation should mirror Tavily's full country enum from the Search OpenAPI

### `auto_parameters`
When enabled, Tavily may automatically configure parameters based on query intent.

Notes:
- explicit parameter values override auto-selected ones
- `include_answer`, `include_raw_content`, and `max_results` must still be set manually
- `search_depth` may be auto-upgraded to `advanced`, which can increase request cost to 2 API credits

### `exact_match`
Ensures only results containing exact quoted phrase(s) in the query are returned.

Example query pattern:
- `"John Smith" CEO Acme Corp`

### `include_usage`
Includes credit usage information in the response.

---

# Tool: `tavily_extract`

## Purpose
Fetch content from one or more known URLs using Tavily Extract.

## Backend mapping
- Pi tool name: `tavily_extract`
- Tavily backend: `extract()`

## Public parameter contract

| Parameter | Type | Required | Default | Allowed values / constraints |
|---|---|---:|---|---|
| `urls` | string[] | yes | none | One or more URLs; Tavily docs indicate max `20` |
| `extract_depth` | enum | no | `basic` | `basic`, `advanced` |
| `query` | string | no | none | Focus extraction on relevant content |
| `chunks_per_source` | integer | no | `3` | `1` to `5`; meaningful only with `query` |
| `format` | enum | no | `markdown` | `markdown`, `text` |
| `include_images` | boolean | no | `false` | Include image URLs |
| `include_favicon` | boolean | no | `false` | Include favicon URL |
| `include_usage` | boolean | no | `false` | Include usage metadata |
| `timeout` | number | no | backend default | Expected Tavily range `1.0` to `60.0` |

## Semantics

### `urls`
Always an array in the public contract.
Do not expose a separate singular `url` parameter.

### `extract_depth`
Allowed values:
- `basic`
- `advanced`

### `query`
Optional relevance focus for extraction.

### `chunks_per_source`
Expose for parity with Tavily.
This parameter is only meaningful when `query` is present.
Expected range:
- minimum: `1`
- maximum: `5`

### `format`
Allowed values:
- `markdown`
- `text`

### `timeout`
Expose as a numeric seconds value.
Expected Tavily range:
- minimum: `1.0`
- maximum: `60.0`

---

# Public tool selection intent

This section is part of the contract because it affects how the tools should be described in Pi.

## Use `web_search` when
- the user wants to search the web
- the user wants recent/current information
- the user does not already have a URL
- the task begins from a query

## Use `tavily_extract` when
- the user provides one or more URLs
- the user wants content extracted from known pages
- the task begins from specific URLs instead of a search query

---

# Final v1 contract summary

## Tool list
- `web_search`
- `tavily_extract`

## Naming policy
- public parameters remain in `snake_case`
- public tool names stay stable: `web_search`, `tavily_extract`

## Backend mapping
- `web_search` → Tavily `search()`
- `tavily_extract` → Tavily `extract()`

## v1 exclusions
- no `crawl`
- no `map`
- no `research`

---

# Acceptance criteria

This contract is satisfied only if the eventual implementation:

1. exposes exactly two public Pi tools
2. uses the exact tool names defined here
3. uses snake_case public parameters
4. exposes the parameter surfaces defined here
5. keeps `tavily_extract` as the Pi-facing name even though it maps to Tavily Extract
6. does not introduce extra public tools in v1

## v2 revision (fork)

- `web_fetch` was renamed to `tavily_extract`: the plain `web_fetch` name is
  reserved for a local, dependency-free fetch tool (direct HTTP GET). Keeping a
  generic, collision-free name for the cloud-backed tool makes the
  local/cloud split visible to the model.
- Both tools now return non-cancellation failures as explicit tool results
  (`isError: true`) with retry/fallback guidance, instead of throwing.
