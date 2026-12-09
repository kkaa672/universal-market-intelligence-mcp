# Universal Market Intelligence MCP

Read-only MCP server for AI assistants. It provides:
- Economic calendar from a public JSON endpoint.
- Official central-bank RSS headlines.
- US macroeconomic observations from FRED (optional personal API key).
- A market-driver evidence checklist.
- A safe connection guide for the **official TradingView MCP**.

> This repository does not execute trades, manage broker accounts, or generate guaranteed predictions.

## Important TradingView design decision

TradingView provides its own official MCP server at `https://mcp.tradingview.com/mcp`. It uses OAuth 2.1 with your own TradingView account; no separate TradingView API key is needed. For security and compliance, connect that official server **directly in your AI client**, alongside this repository's MCP server. This project intentionally does not collect your TradingView password/token or proxy the official service.

Official docs: https://www.tradingview.com/mcp/docs

The official TradingView MCP is subject to TradingView's own plan entitlements, rate limits and terms. Its current terms describe personal-use restrictions and prohibit sharing its data, bulk collection, model training and automated trading. Read the terms before use.

## Data providers

| Feature | Provider | Key needed? | Notes |
|---|---|---:|---|
| Economic calendar | ShowMyTrades public calendar | No | Public endpoint; cached/updated periodically, not tick-level live data |
| Central-bank headlines | Official Fed and ECB RSS feeds | No | Headlines and links; add more official feeds with `CENTRAL_BANK_FEEDS` |
| US macro series | FRED API | Yes, free personal key | Optional; user obtains their own key |
| TradingView candles/news/calendar | Official TradingView MCP | OAuth login in AI client | Separate remote MCP connection |

The calendar provider documents a 15-minute cache/update cadence and a public endpoint. Do not treat it as a tick-by-tick news terminal. For richer calendar values/history, a paid provider may be required.

## Tools

- `get_economic_calendar`
- `get_central_bank_updates`
- `get_fred_macro_data`
- `analyze_market_drivers`
- `get_tradingview_connection_guide`

TradingView tools such as `get_ohlcv`, `get_news`, and `get_economic_calendar` are provided by TradingView's official remote MCP, not duplicated here.

## Run locally

Requirements: Node.js 20+

```bash
npm install
cp .env.example .env
# Edit .env only if you want FRED or custom RSS feeds
npm run build
npm start
```

This server uses MCP stdio transport. Keep stdout reserved for MCP messages; logs go to stderr.

## Connect an MCP client

### Generic MCP client configuration

Add this repository server as a local stdio MCP server (adjust the absolute path to your clone):

```json
{
  "mcpServers": {
    "universal-market-intelligence": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/universal-market-intelligence-mcp/dist/index.js"],
      "env": {
        "FRED_API_KEY": "YOUR_PERSONAL_FRED_KEY"
      }
    },
    "tradingview": {
      "url": "https://mcp.tradingview.com/mcp"
    }
  }
}
```

Some clients use a different configuration format or do not support remote OAuth MCP servers. In that case, add each server using the client's MCP settings UI. Sign in to TradingView when the OAuth prompt appears.

### Codex / Claude / Cursor / other clients

MCP support and remote-server configuration differ by client/version. Use the client's official MCP settings and add:
1. This repository as a local stdio server.
2. `https://mcp.tradingview.com/mcp` as a remote MCP server, with OAuth.

Do not put TradingView passwords or OAuth tokens in `.env`, GitHub Secrets, source code, or chat.

## Optional FRED key

1. Create/sign in to a FRED account.
2. Request your own API key: https://fred.stlouisfed.org/docs/api/api_key.html
3. Store it as `FRED_API_KEY` in your local environment or private deployment secret.
4. Never commit `.env` or a real key.

Suggested series:
- `DFF`: Effective Federal Funds Rate
- `CPIAUCSL`: CPI
- `UNRATE`: Unemployment rate
- `PAYEMS`: Total nonfarm payrolls
- `DGS10`: 10-year Treasury constant maturity yield
- `DTWEXBGS`: Trade-weighted US dollar index

FRED API documentation: https://fred.stlouisfed.org/docs/api/fred/

## GitHub setup (simple path)

1. Create a **public** repository named `universal-market-intelligence-mcp`.
2. Upload the contents of this ZIP (not the ZIP file itself) to the repository root.
3. In the repository, open **Settings → Secrets and variables → Actions → New repository secret**.
4. If using FRED, add `FRED_API_KEY` with your own key. If not, skip this step.
5. The project can be run locally by an MCP client. GitHub itself does not host a persistent MCP stdio process; for a remotely hosted server you need a hosting provider that supports long-running Node.js services and secure environment variables.

## Security

- No API keys are hardcoded.
- `.env` is ignored by Git.
- Use your own API credentials.
- Never expose a local stdio MCP server to the public internet without a proper authenticated transport/gateway.
- Read-only tools only; no order placement or broker access.

## Limitations

- A GitHub repository is source-code storage, not an always-on server.
- TradingView OAuth is completed in each compatible AI client; this project cannot create an OAuth token on your behalf.
- Free calendar data may have delays, limited coverage, or missing consensus/actual fields.
- Central-bank RSS feeds are headlines; always open official source links for the full statement.
- FRED requires a personal API key for API requests.
- Market-driver analysis is evidence-based assistance, not proof of causality or financial advice.

## Sources

- TradingView MCP: https://www.tradingview.com/mcp/docs
- ShowMyTrades calendar API: https://showmytrades.com/docs/api/economic-calendar
- Federal Reserve RSS: https://www.federalreserve.gov/feeds/feeds.htm
- ECB RSS: https://www.ecb.europa.eu/home/html/rss.en.html
- FRED API: https://fred.stlouisfed.org/docs/api/fred/
