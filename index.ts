import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { XMLParser } from "fast-xml-parser";

const server = new McpServer({
  name: "universal-market-intelligence",
  version: "1.0.0"
});

const CALENDAR_URL = "https://showmytrades.com/api/public/calendar/v1";
const FRED_BASE = "https://api.stlouisfed.org/fred";
const USER_AGENT = "UniversalMarketIntelligenceMCP/1.0 (read-only; contact: repository owner)";
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

async function getJson(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(`Upstream HTTP ${response.status}: ${url}`);
  return response.json();
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object" && "#text" in value) return String((value as any)["#text"]);
  return "";
}

server.tool(
  "get_economic_calendar",
  "Get scheduled macroeconomic releases, central-bank decisions and speeches. Public source; no API key. Treat missing actual/forecast values as unavailable, not zero.",
  {
    currency: z.string().optional().describe("Optional currency filter, e.g. USD,EUR,GBP,JPY"),
    impact: z.enum(["low", "medium", "high"]).optional().describe("Optional impact filter"),
    days: z.number().int().min(1).max(14).default(7).describe("Calendar horizon in days, maximum 14")
  },
  async ({ currency, impact, days }) => {
    const url = new URL(CALENDAR_URL);
    if (currency) url.searchParams.set("currency", currency);
    if (impact) url.searchParams.set("impact", impact);
    url.searchParams.set("days", String(days));
    const data = await getJson(url.toString());
    return { content: [{ type: "text", text: JSON.stringify({
      source: "ShowMyTrades public economic calendar",
      source_url: CALENDAR_URL,
      retrieved_at: new Date().toISOString(),
      data
    }, null, 2) }] };
  }
);

server.tool(
  "get_central_bank_updates",
  "Read recent announcements from configured official central-bank RSS feeds. Set CENTRAL_BANK_FEEDS to official RSS URLs. Items are source headlines, not interpreted policy decisions.",
  {
    limit: z.number().int().min(1).max(50).default(20),
    keywords: z.string().optional().describe("Optional comma-separated filter, e.g. rate,policy,inflation,minutes")
  },
  async ({ limit, keywords }) => {
    const feedUrls = (process.env.CENTRAL_BANK_FEEDS ??
      "https://www.federalreserve.gov/feeds/press_all.xml,https://www.ecb.europa.eu/rss/press.html")
      .split(",").map(s => s.trim()).filter(Boolean);
    const terms = (keywords ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
    const results: any[] = [];
    const errors: string[] = [];

    for (const feedUrl of feedUrls) {
      try {
        const response = await fetch(feedUrl, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
          signal: AbortSignal.timeout(20000)
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const xml = await response.text();
        const parsed = parser.parse(xml);
        const channel = parsed?.rss?.channel;
        const rssItems = asArray(channel?.item).map((item: any) => ({
          title: textOf(item.title),
          link: textOf(item.link),
          published: textOf(item.pubDate),
          summary: textOf(item.description),
          source: feedUrl
        }));
        const atom = parsed?.feed;
        const atomItems = asArray(atom?.entry).map((item: any) => ({
          title: textOf(item.title),
          link: textOf(item.link?.["@_href"] ?? item.link),
          published: textOf(item.updated ?? item.published),
          summary: textOf(item.summary ?? item.content),
          source: feedUrl
        }));
        for (const item of [...rssItems, ...atomItems]) {
          const haystack = `${item.title} ${item.summary}`.toLowerCase();
          if (!terms.length || terms.some(term => haystack.includes(term))) results.push(item);
        }
      } catch (error) {
        errors.push(`${feedUrl}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { content: [{ type: "text", text: JSON.stringify({
      retrieved_at: new Date().toISOString(),
      items: results.slice(0, limit),
      feed_errors: errors,
      note: "Headlines are not proof of causal market impact. Open the linked official source to verify details."
    }, null, 2) }] };
  }
);

server.tool(
  "get_fred_macro_data",
  "Retrieve selected US macroeconomic series from the official FRED API. Requires the user's own free FRED_API_KEY. No key is bundled.",
  {
    series_id: z.string().optional().describe("FRED series ID, e.g. DFF, CPIAUCSL, UNRATE, PAYEMS, DGS10"),
    limit: z.number().int().min(1).max(100).default(12)
  },
  async ({ series_id, limit }) => {
    const apiKey = process.env.FRED_API_KEY;
    if (!apiKey) {
      return { content: [{ type: "text", text: "FRED_API_KEY is not configured. Create a free personal key at https://fred.stlouisfed.org/docs/api/api_key.html, then add it as a GitHub Actions secret or local environment variable. Do not paste it into chat or commit it to the repository." }] };
    }
    const ids = (series_id ?? process.env.FRED_SERIES ?? "DFF,CPIAUCSL,UNRATE,PAYEMS,DGS10,DTWEXBGS")
      .split(",").map(s => s.trim()).filter(Boolean);
    const output = await Promise.all(ids.map(async id => {
      const url = new URL(`${FRED_BASE}/series/observations`);
      url.searchParams.set("series_id", id);
      url.searchParams.set("api_key", apiKey);
      url.searchParams.set("file_type", "json");
      url.searchParams.set("sort_order", "desc");
      url.searchParams.set("limit", String(limit));
      const result: any = await getJson(url.toString());
      return { series_id: id, observations: result.observations ?? [] };
    }));
    return { content: [{ type: "text", text: JSON.stringify({
      source: "Federal Reserve Bank of St. Louis FRED",
      retrieved_at: new Date().toISOString(),
      series: output
    }, null, 2) }] };
  }
);

server.tool(
  "analyze_market_drivers",
  "Create a cautious evidence checklist for a symbol and observed move. This tool does not claim causation; the AI must compare timestamps, market data and verified news.",
  {
    symbol: z.string().describe("Instrument, e.g. XAUUSD, EURUSD, BTCUSD"),
    move: z.enum(["up", "down", "volatile", "unknown"]),
    timeframe: z.string().optional(),
    observed_at_utc: z.string().optional().describe("ISO-8601 timestamp if known"),
    context: z.string().optional().describe("Optional observed details")
  },
  async ({ symbol, move, timeframe, observed_at_utc, context }) => {
    const checklist = [
      "Check TradingView MCP get_news for the symbol and relevant related symbols.",
      "Check TradingView MCP get_economic_calendar for the currencies/countries involved.",
      "Check official central-bank announcements and speeches around the event timestamp.",
      "Compare actual data with consensus and previous values; do not infer surprise without those values.",
      "Cross-check USD, government-bond yields and related instruments where relevant.",
      "Separate confirmed facts, plausible drivers and unknowns; cite source URLs and publication times."
    ];
    return { content: [{ type: "text", text: JSON.stringify({
      symbol, observed_move: move, timeframe: timeframe ?? null,
      observed_at_utc: observed_at_utc ?? null, context: context ?? null,
      required_checks: checklist,
      conclusion: "Not determined: evidence must be retrieved and time-aligned before assigning a likely driver.",
      warning: "Correlation and timing alone do not prove causation."
    }, null, 2) }] };
  }
);

server.tool(
  "get_tradingview_connection_guide",
  "Return the official TradingView MCP endpoint and safe connection instructions. OAuth is completed by the user in their MCP-compatible AI client; this server does not collect TradingView credentials.",
  {},
  async () => ({
    content: [{ type: "text", text: JSON.stringify({
      official_server: "https://mcp.tradingview.com/mcp",
      authentication: "OAuth 2.1 via TradingView sign-in; no separate TradingView API key",
      documentation: "https://www.tradingview.com/mcp/docs",
      important: "Connect the official TradingView MCP directly in the AI client alongside this repository's MCP server. The official service's terms restrict personal use, sharing, bulk collection, AI training and automated trading. Respect account entitlements and rate limits.",
      tools_to_use: ["get_ohlcv", "get_news", "get_economic_calendar"],
      status: "The official TradingView server is a separate remote MCP connection; this repository does not proxy or bypass its OAuth."
    }, null, 2) }]
  })
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
main().catch(error => {
  console.error("MCP server failed:", error);
  process.exit(1);
});
