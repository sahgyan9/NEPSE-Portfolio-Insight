# Portfolio Insight Backend Tools

Automation scripts and verification tests located in `tools/`.

## Right Shares & Corporate Actions

| Script | Purpose | Inputs | Outputs | How to Run |
| --- | --- | --- | --- | --- |
| `scrape_right_shares.py` | Scrape NEPSE right share issues (ratio, issue price, book closure, open/close/listing dates, manager, links) from HamroShare | HamroShare `/investment/upcoming-ipos` (`RSC: 1`), existing `db/right_shares.json` | Non-destructively merged `db/right_shares.json` keyed by symbol | `python tools/scrape_right_shares.py` |
| `scrape_dividends.py` | Fetch bonus & cash dividend announcements (HamroShare bulk + NepaliPaisa fallback) | `db/portfolio.json`, `db/dividend_data.json` | Merged `db/dividend_data.json` | `python tools/scrape_dividends.py` |
| `fetch_mutual_fund_nav.py` | Fetch weekly/monthly mutual fund NAVs | `db/portfolio.json` | Mutual fund NAV JSON/stdout | `python tools/fetch_mutual_fund_nav.py` |
| `scrape_sharesansar_news.py` | Fetch company-specific news headlines from ShareSansar | Symbol argument(s) | Merged `db/news.json` | `python tools/scrape_sharesansar_news.py NICA` |

## Fundamentals, Health & Portfolio Analytics

| Script | Purpose | How to Run |
| --- | --- | --- |
| `scrape_fundamentals_direct.py` | Scrape stock fundamentals from NepseAlpha directly | `python tools/scrape_fundamentals_direct.py` |
| `archive_fundamentals.py` | Collect full-market fundamentals archive quarterly | `python tools/archive_fundamentals.py` |
| `compute_derived_metrics.py` | Compute TTM/derived quarterly ratios | `python tools/compute_derived_metrics.py` |
| `portfolio_health.py` | Score portfolio fundamentals, diversification, and risk | `python tools/portfolio_health.py` |
| `quarterly_top_performers.py` | Rank top-performing companies by sector from quarterly DB | `python tools/quarterly_top_performers.py` |
| `score_sector_leaders.py` | Score sector leaders across NEPSE fundamentals | `python tools/score_sector_leaders.py` |
| `optimize_portfolio.py` | Portfolio weight optimization helpers | `python tools/optimize_portfolio.py` |

## Tests

Run core backend tests with:

```bash
python -m pytest tools/test_data_integrity.py tools/test_financial_math.py tools/test_right_shares.py -q
```
