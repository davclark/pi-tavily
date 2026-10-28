import { tavily } from "@tavily/core";
import { StringEnum, Type } from "@earendil-works/pi-ai";
import {
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_LINES,
  formatSize,
  truncateHead,
} from "@earendil-works/pi-coding-agent";
import type {
  AgentToolUpdateCallback,
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLIENT_NAME = "pi-tavily";
const TAVILY_STATUS_KEY = "tavily";
const ABORTED_ERROR_MESSAGE = "Tavily request aborted.";

const SEARCH_DEPTH = ["advanced", "basic", "fast", "ultra-fast"] as const;
const SEARCH_TOPIC = ["general", "news", "finance"] as const;
const TIME_RANGE = ["day", "week", "month", "year", "d", "w", "m", "y"] as const;
const ANSWER_MODE = ["basic", "advanced"] as const;
const RAW_CONTENT_MODE = ["markdown", "text"] as const;
const EXTRACT_DEPTH = ["basic", "advanced"] as const;
const CONTENT_FORMAT = ["markdown", "text"] as const;
const COUNTRIES = [
  "afghanistan",
  "albania",
  "algeria",
  "andorra",
  "angola",
  "argentina",
  "armenia",
  "australia",
  "austria",
  "azerbaijan",
  "bahamas",
  "bahrain",
  "bangladesh",
  "barbados",
  "belarus",
  "belgium",
  "belize",
  "benin",
  "bhutan",
  "bolivia",
  "bosnia and herzegovina",
  "botswana",
  "brazil",
  "brunei",
  "bulgaria",
  "burkina faso",
  "burundi",
  "cambodia",
  "cameroon",
  "canada",
  "cape verde",
  "central african republic",
  "chad",
  "chile",
  "china",
  "colombia",
  "comoros",
  "congo",
  "costa rica",
  "croatia",
  "cuba",
  "cyprus",
  "czech republic",
  "denmark",
  "djibouti",
  "dominican republic",
  "ecuador",
  "egypt",
  "el salvador",
  "equatorial guinea",
  "eritrea",
  "estonia",
  "ethiopia",
  "fiji",
  "finland",
  "france",
  "gabon",
  "gambia",
  "georgia",
  "germany",
  "ghana",
  "greece",
  "guatemala",
  "guinea",
  "haiti",
  "honduras",
  "hungary",
  "iceland",
  "india",
  "indonesia",
  "iran",
  "iraq",
  "ireland",
  "israel",
  "italy",
  "jamaica",
  "japan",
  "jordan",
  "kazakhstan",
  "kenya",
  "kuwait",
  "kyrgyzstan",
  "latvia",
  "lebanon",
  "lesotho",
  "liberia",
  "libya",
  "liechtenstein",
  "lithuania",
  "luxembourg",
  "madagascar",
  "malawi",
  "malaysia",
  "maldives",
  "mali",
  "malta",
  "mauritania",
  "mauritius",
  "mexico",
  "moldova",
  "monaco",
  "mongolia",
  "montenegro",
  "morocco",
  "mozambique",
  "myanmar",
  "namibia",
  "nepal",
  "netherlands",
  "new zealand",
  "nicaragua",
  "niger",
  "nigeria",
  "north korea",
  "north macedonia",
  "norway",
  "oman",
  "pakistan",
  "panama",
  "papua new guinea",
  "paraguay",
  "peru",
  "philippines",
  "poland",
  "portugal",
  "qatar",
  "romania",
  "russia",
  "rwanda",
  "saudi arabia",
  "senegal",
  "serbia",
  "singapore",
  "slovakia",
  "slovenia",
  "somalia",
  "south africa",
  "south korea",
  "south sudan",
  "spain",
  "sri lanka",
  "sudan",
  "sweden",
  "switzerland",
  "syria",
  "taiwan",
  "tajikistan",
  "tanzania",
  "thailand",
  "togo",
  "trinidad and tobago",
  "tunisia",
  "turkey",
  "turkmenistan",
  "uganda",
  "ukraine",
  "united arab emirates",
  "united kingdom",
  "united states",
  "uruguay",
  "uzbekistan",
  "venezuela",
  "vietnam",
  "yemen",
  "zambia",
  "zimbabwe",
] as const;

let cachedClient: ReturnType<typeof tavily> | undefined;
let cachedApiKey: string | undefined;

function getApiKey() {
  return process.env.TAVILY_API_KEY?.trim();
}

function getClient() {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error(
      "Missing TAVILY_API_KEY. Set TAVILY_API_KEY before using Tavily Pi tools.",
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = tavily({ apiKey, clientName: CLIENT_NAME });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

function normalizeUrls(urls: string | string[]): string[] {
  return Array.isArray(urls) ? urls : [urls];
}

function isAborted(error: unknown) {
  return error instanceof Error && error.message === ABORTED_ERROR_MESSAGE;
}

/**
 * @tavily/core throws plain Errors for non-2xx responses in the shape:
 *   `${status} Error: ${JSON.stringify(body)}`
 * (network failures surface as generic fetch/undici errors).
 * Classify the failure and return model-facing text so the model can decide
 * to retry, fix the request, or fall back to the local web_fetch tool,
 * instead of pi surfacing a bare thrown error.
 */
function describeTavilyFailure(toolName: string, error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);

  // Cross-field validation errors are already actionable as-is.
  if (reason.startsWith(`${toolName}:`)) return reason;

  const lines: string[] = [`${toolName} failed.`];
  const statusMatch = reason.match(/^(\d{3}) Error/);

  if (reason.startsWith("Missing TAVILY_API_KEY")) {
    lines.push(`Reason: ${reason}`);
    lines.push("Options: set TAVILY_API_KEY, or use the local web_fetch tool, which makes direct HTTP requests and needs no API key.");
    return lines.join("\n");
  }

  if (statusMatch) {
    const status = Number(statusMatch[1]);
    if (status >= 500) {
      lines.push(
        `Tavily upstream error: HTTP ${status} from api.tavily.com - a transient server-side failure, not a problem with your query or URLs.`,
      );
      lines.push(
        `Options: retry the same call, or fall back to the local web_fetch tool for a direct HTTP fetch. (Details: ${reason})`,
      );
    } else {
      lines.push(`Tavily rejected the request: HTTP ${status}. The query or URLs are likely the problem. (Details: ${reason})`);
      lines.push("Options: fix the query/URLs, or use the local web_fetch tool for a direct HTTP fetch.");
    }
  } else {
    lines.push(`Reason: ${reason}`);
    lines.push(
      "Options: retry the same call (network failures are often transient), or fall back to the local web_fetch tool for a direct HTTP fetch.",
    );
  }

  return lines.join("\n");
}

function setBaseStatus(ctx: ExtensionContext) {
  if (!ctx.hasUI) return;

  const apiKey = getApiKey();
  ctx.ui.setStatus(
    TAVILY_STATUS_KEY,
    apiKey
      ? undefined
      : ctx.ui.theme.fg("warning", "Tavily: missing TAVILY_API_KEY"),
  );
}

function ensureNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new Error(ABORTED_ERROR_MESSAGE);
  }
}

// The current Tavily SDK does not expose AbortSignal plumbing, so cancellation here
// is best-effort: pi stops waiting and surfaces an aborted tool call immediately.
async function waitForAbortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  ensureNotAborted(signal);
  if (!signal) return promise;

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error(ABORTED_ERROR_MESSAGE));

    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) {
          reject(new Error(ABORTED_ERROR_MESSAGE));
          return;
        }
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

function createProgressReporter<TDetails>(
  phase: string,
  ctx: ExtensionContext,
  onUpdate?: AgentToolUpdateCallback<TDetails>,
) {
  const startedAt = Date.now();
  let currentPhase = phase;

  const renderText = () => {
    const elapsedSeconds = Math.floor((Date.now() - startedAt) / 1000);
    return elapsedSeconds > 0
      ? `${currentPhase}... (${elapsedSeconds}s)`
      : `${currentPhase}...`;
  };

  const emit = () => {
    const text = renderText();
    onUpdate?.({ content: [{ type: "text", text }], details: undefined as TDetails });

    if (ctx.hasUI) {
      ctx.ui.setStatus(TAVILY_STATUS_KEY, ctx.ui.theme.fg("accent", text));
    }
  };

  emit();
  const interval = onUpdate || ctx.hasUI ? setInterval(emit, 1000) : undefined;

  return {
    setPhase(nextPhase: string) {
      currentPhase = nextPhase;
      emit();
    },
    stop() {
      if (interval) clearInterval(interval);
      setBaseStatus(ctx);
    },
  };
}

async function maybeTruncateOutput(text: string, prefix: string): Promise<string> {
  const truncation = truncateHead(text, {
    maxLines: DEFAULT_MAX_LINES,
    maxBytes: DEFAULT_MAX_BYTES,
  });
  if (!truncation.truncated) return text;

  const filePath = join(tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
  await writeFile(filePath, text, "utf8");

  return `${truncation.content}\n\n[Output truncated: ${truncation.outputLines} of ${truncation.totalLines} lines (${formatSize(truncation.outputBytes)} of ${formatSize(truncation.totalBytes)}). Full output saved to: ${filePath}]`;
}

function normalizeIncludeRawContent(value?: boolean | typeof RAW_CONTENT_MODE[number]) {
  if (value === true) return "markdown" as const;
  return value;
}

function validateSearchParams(params: Record<string, any>) {
  if (params.chunks_per_source !== undefined && params.search_depth !== "advanced") {
    throw new Error("web_search: chunks_per_source is only available when search_depth is 'advanced'.");
  }

  if (params.country !== undefined && params.topic !== undefined && params.topic !== "general") {
    throw new Error("web_search: country is only available when topic is 'general'.");
  }
}

function validateFetchParams(urls: string[], params: Record<string, any>) {
  if (urls.length > 20) {
    throw new Error("tavily_extract: a maximum of 20 URLs is allowed.");
  }

  if (params.chunks_per_source !== undefined && !params.query) {
    throw new Error("tavily_extract: chunks_per_source is only available when query is provided.");
  }
}

function toSearchOptions(params: Record<string, any>) {
  return {
    searchDepth: params.search_depth,
    topic: params.topic,
    chunksPerSource: params.chunks_per_source,
    maxResults: params.max_results,
    timeRange: params.time_range,
    startDate: params.start_date,
    endDate: params.end_date,
    includeDomains: params.include_domains,
    excludeDomains: params.exclude_domains,
    country: params.country,
    includeAnswer: params.include_answer,
    includeRawContent: normalizeIncludeRawContent(params.include_raw_content),
    includeImages: params.include_images,
    includeImageDescriptions: params.include_image_descriptions,
    includeFavicon: params.include_favicon,
    autoParameters: params.auto_parameters,
    exactMatch: params.exact_match,
    includeUsage: params.include_usage,
  };
}

function toExtractOptions(params: Record<string, any>) {
  return {
    query: params.query,
    chunksPerSource: params.chunks_per_source,
    extractDepth: params.extract_depth,
    includeImages: params.include_images,
    includeFavicon: params.include_favicon,
    format: params.format,
    timeout: params.timeout,
    includeUsage: params.include_usage,
  };
}

function transformSearchResponse(response: any) {
  return {
    query: response.query,
    answer: response.answer,
    images: response.images,
    results: (response.results ?? []).map((result: any) => ({
      title: result.title,
      url: result.url,
      content: result.content,
      score: result.score,
      raw_content: result.rawContent,
      favicon: result.favicon,
      images: result.images,
      published_date: result.publishedDate,
    })),
    auto_parameters: response.autoParameters,
    response_time: response.responseTime,
    usage: response.usage,
    request_id: response.requestId,
  };
}

function transformExtractResponse(response: any) {
  return {
    results: (response.results ?? []).map((result: any) => ({
      url: result.url,
      title: result.title,
      raw_content: result.rawContent,
      images: result.images,
      favicon: result.favicon,
    })),
    failed_results: (response.failedResults ?? []).map((result: any) => ({
      url: result.url,
      error: result.error,
    })),
    response_time: response.responseTime,
    usage: response.usage,
    request_id: response.requestId,
  };
}

async function makeToolOutput(prefix: string, payload: unknown, signal?: AbortSignal) {
  ensureNotAborted(signal);
  const text = JSON.stringify(payload, null, 2);
  const result = await maybeTruncateOutput(text, prefix);
  ensureNotAborted(signal);
  return result;
}

export default function (pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    try {
      if (getApiKey()) {
        getClient();
      }
    } finally {
      setBaseStatus(ctx);
    }
  });

  pi.on("session_shutdown", async (_event, ctx) => {
    if (!ctx.hasUI) return;
    ctx.ui.setStatus(TAVILY_STATUS_KEY, undefined);
  });

  pi.registerTool({
    name: "web_search",
    label: "Web Search",
    description: "Search the web using Tavily Search. Prefer concise focused queries, choose search_depth deliberately, and use filters only when they materially improve relevance.",
    promptSnippet: "Search the web with Tavily for current information, external facts, and sources. Keep queries concise, choose search_depth deliberately, and prefer search-then-fetch for deep extraction.",
    promptGuidelines: [
      "Use web_search when the user wants web search, recent information, external facts, or relevant source discovery.",
      "Keep queries concise and search-like; avoid long prompt-style queries and prefer staying under roughly 400 characters.",
      "Break complex or multi-topic requests into multiple focused web_search calls instead of one overloaded query.",
      "Choose search_depth deliberately: use basic for general-purpose balanced search, advanced for specific high-precision questions, fast for low-latency targeted snippets, and ultra-fast only when latency is critical.",
      "Use advanced when the user needs specific detailed information, and consider chunks_per_source there to surface multiple relevant snippets per source.",
      "Use topic=news for current events and mainstream news coverage; otherwise prefer topic=general unless finance is specifically relevant.",
      "Use time_range or start_date/end_date when freshness matters.",
      "Keep include_domains and exclude_domains short and relevant; use them only when domain constraints improve quality.",
      "Keep max_results modest because setting it too high can lower average result quality.",
      "Use include_raw_content only when full extracted page content is truly needed; otherwise prefer search for discovery and then the local web_fetch tool for deeper extraction from selected URLs.",
      "Use exact_match only for verbatim names or phrases and wrap the target phrase in quotes inside the query.",
      "Use auto_parameters when the user intent is broad or ambiguous, but remember it may choose advanced search depth and increase cost.",
      "After web_search, extract content from specific URLs with the local web_fetch tool; use tavily_extract only when a page needs JavaScript rendering or Tavily's query-reranked chunks.",
    ],
    parameters: Type.Object({
      query: Type.String({ description: "The search query to execute with Tavily." }),
      search_depth: Type.Optional(StringEnum(SEARCH_DEPTH, { description: "Controls the latency vs. relevance tradeoff." })),
      chunks_per_source: Type.Optional(Type.Integer({ minimum: 1, maximum: 3, default: 3, description: "Maximum relevant chunks per source. Available only when search_depth is advanced." })),
      max_results: Type.Optional(Type.Integer({ minimum: 0, maximum: 20, default: 5, description: "Maximum number of search results to return." })),
      topic: Type.Optional(StringEnum(SEARCH_TOPIC, { description: "The category of the search." })),
      time_range: Type.Optional(StringEnum(TIME_RANGE, { description: "Relative time range filter for results." })),
      start_date: Type.Optional(Type.String({ description: "Return results after this date in YYYY-MM-DD format." })),
      end_date: Type.Optional(Type.String({ description: "Return results before this date in YYYY-MM-DD format." })),
      include_answer: Type.Optional(Type.Union([
        Type.Boolean(),
        StringEnum(ANSWER_MODE, { description: "Include an LLM-generated answer." }),
      ])),
      include_raw_content: Type.Optional(Type.Union([
        Type.Boolean(),
        StringEnum(RAW_CONTENT_MODE, { description: "Include cleaned page content as markdown or text." }),
      ])),
      include_images: Type.Optional(Type.Boolean({ description: "Include top-level query images and per-result images." })),
      include_image_descriptions: Type.Optional(Type.Boolean({ description: "When include_images is true, also add image descriptions." })),
      include_favicon: Type.Optional(Type.Boolean({ description: "Whether to include the favicon URL for each result." })),
      include_domains: Type.Optional(Type.Array(Type.String(), { maxItems: 300, description: "A list of domains to specifically include in search results." })),
      exclude_domains: Type.Optional(Type.Array(Type.String(), { maxItems: 150, description: "A list of domains to specifically exclude from search results." })),
      country: Type.Optional(StringEnum(COUNTRIES, { description: "Boost search results from a specific country. Available only when topic is general." })),
      auto_parameters: Type.Optional(Type.Boolean({ description: "Let Tavily automatically configure search parameters based on query intent." })),
      exact_match: Type.Optional(Type.Boolean({ description: "Require exact quoted phrase matches from the query." })),
      include_usage: Type.Optional(Type.Boolean({ description: "Whether to include credit usage information in the response." })),
    }),
    async execute(_toolCallId, params, signal, onUpdate, ctx) {
      ensureNotAborted(signal);

      const progress = createProgressReporter("Searching Tavily", ctx, onUpdate);

      try {
        validateSearchParams(params);
        const client = getClient();
        const response = await waitForAbortable(
          client.search(params.query, {
            ...toSearchOptions(params),
            sessionId: ctx.sessionManager.getSessionId(),
          }),
          signal,
        );
        ensureNotAborted(signal);

        progress.setPhase("Formatting Tavily search results");
        const payload = transformSearchResponse(response);
        const text = await makeToolOutput("tavily-search", payload, signal);

        return {
          content: [{ type: "text", text }],
          details: payload,
        };
      } catch (error) {
        // Cancellation must stay a thrown error so pi aborts the tool call; everything
        // else becomes an explicit result the model can react to (retry / fall back).
        if (isAborted(error)) throw error;
        return {
          content: [{ type: "text", text: describeTavilyFailure("web_search", error) }],
          details: undefined,
          isError: true,
        };
      } finally {
        progress.stop();
      }
    },
  });

  pi.registerTool({
    name: "tavily_extract",
    label: "Tavily Extract",
    description:
      "Extract web page content from one or more specified URLs via Tavily's cloud extraction API (JavaScript rendering, query reranking). Prefer the local web_fetch tool for ordinary pages; use this for JS-heavy pages or when Tavily's reranked chunks are specifically needed. Failures (e.g., upstream 5xx) are returned as explicit results you can react to: retry, or fall back to the local web_fetch tool.",
    promptSnippet:
      "Extract content from known URLs via Tavily's cloud API (JS-rendered pages). Prefer the local web_fetch tool for ordinary static pages.",
    promptGuidelines: [
      "Prefer the local web_fetch tool for extracting page content; use tavily_extract when a page needs JavaScript rendering or Tavily's query-reranked chunks.",
      "Batch multiple URLs into a single tavily_extract call when possible.",
      "If a call fails with an upstream/transport error (e.g., HTTP 503), retry once or fall back to the local web_fetch tool.",
    ],
    parameters: Type.Object({
      urls: Type.Array(Type.String(), { maxItems: 20, description: "A list of URLs to extract content from. Maximum 20 URLs." }),
      query: Type.Optional(Type.String({ description: "User intent for reranking extracted content chunks." })),
      chunks_per_source: Type.Optional(Type.Integer({ minimum: 1, maximum: 5, default: 3, description: "Maximum relevant chunks per source. Available only when query is provided." })),
      extract_depth: Type.Optional(StringEnum(EXTRACT_DEPTH, { description: "The depth of the extraction process." })),
      include_images: Type.Optional(Type.Boolean({ description: "Include image URLs extracted from each page." })),
      include_favicon: Type.Optional(Type.Boolean({ description: "Whether to include the favicon URL for each result." })),
      format: Type.Optional(StringEnum(CONTENT_FORMAT, { description: "Format of extracted web page content." })),
      timeout: Type.Optional(Type.Number({ minimum: 1, maximum: 60, description: "Maximum time in seconds to wait before timing out extraction." })),
      include_usage: Type.Optional(Type.Boolean({ description: "Whether to include credit usage information in the response." })),
    }),
    async execute(_toolCallId, params, signal, onUpdate, ctx) {
      ensureNotAborted(signal);

      const progress = createProgressReporter("Fetching with Tavily", ctx, onUpdate);

      try {
        const client = getClient();
        const urls = normalizeUrls(params.urls);
        validateFetchParams(urls, params);
        const response = await waitForAbortable(
          client.extract(urls, {
            ...toExtractOptions(params),
            sessionId: ctx.sessionManager.getSessionId(),
          }),
          signal,
        );
        ensureNotAborted(signal);

        progress.setPhase("Formatting Tavily extraction results");
        const payload = transformExtractResponse(response);
        const text = await makeToolOutput("tavily-extract", payload, signal);

        return {
          content: [{ type: "text", text }],
          details: payload,
        };
      } catch (error) {
        // Cancellation must stay a thrown error so pi aborts the tool call; everything
        // else becomes an explicit result the model can react to (retry / fall back).
        if (isAborted(error)) throw error;
        return {
          content: [{ type: "text", text: describeTavilyFailure("tavily_extract", error) }],
          details: undefined,
          isError: true,
        };
      } finally {
        progress.stop();
      }
    },
  });
}
