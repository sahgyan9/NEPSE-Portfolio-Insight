# Workflow: Fetch Targeted Portfolio News

## Objective
Extract the latest news headlines and links from ShareSansar for specific symbols in the user's Portfolio or Watchlist.

## Required Inputs
- `symbol`: The stock ticker symbol (e.g., NICA, SAHAS)

## Tools
- `tools/scrape_sharesansar_news.py`: Fetches ShareSansar's exact-company news JSON endpoint (`POST /company-news`) using the numeric `#companyid` and CSRF `_token` resolved from `/company/<symbol>` via plain HTTP (`httpx` + `BeautifulSoup`). **No Firecrawl, no LLM extraction, no API credits** (migrated 2026-07; switched from `/category/latest?company=` to `/company-news` in 2026-11).

## How Parsing Works (for future maintenance)
- Relevance filtering happens **server-side by numeric `companyid`** via `POST /company-news` (`company=<id>`). Do **not** revert to `/category/latest?company=<SYMBOL>`, because ShareSansar's `?company=` text query performs substring matching (e.g., `HDL` matches `NHDL`, and `SHL` matches `MSHL`/`SSHL`/`USHL`/`TSHL`).
- Each JSON row in `data` contains an HTML anchor in `title`, a `slug`, and `published_date` (`YYYY-MM-DD`).
- `--pages N` requests `10 * N` rows (default 1 page = 10 articles). Pass `--replace` to overwrite existing cached items for a symbol instead of merging.

## Expected Output
The script appends or updates the news array for the given symbol in `db/news.json` (format unchanged):
```json
{
  "NICA": [
    {
      "headline": "NICA reports 20% profit growth...",
      "date": "2024-05-10",
      "link": "https://www.sharesansar.com/newsdetail/..."
    }
  ]
}
```

## Process
1. Read `db/portfolio.json` and `db/watchlist.json` to identify active symbols.
2. Run `python tools/scrape_sharesansar_news.py <SYMBOL>` for any symbol the user requests or on a scheduled cadence. The server endpoint `POST /api/news/fetch/<symbol>` calls the same script.

## Edge Cases
- **Rate limiting**: No API credits involved, but stay polite — this is page scraping. Fetching all ~26 portfolio symbols sequentially is fine; don't hammer in tight loops.
- **Dedupe/retention**: Items are deduped by link and only the last 90 days are kept, sorted newest first (same as before).
- **Symbol not found / no news**: If `/company/<symbol>` returns 404 or lacks `#companyid`/`_token`, the script saves an empty array gracefully (exit 0).
- **Endpoint changes**: If ShareSansar renames `/company-news`, `#companyid`, or `meta[name=_token]`, inspect `/company/<symbol>`'s DataTables AJAX handler and update `extract_company_context` / `fetch_company_news` in `tools/scrape_sharesansar_news.py`.
