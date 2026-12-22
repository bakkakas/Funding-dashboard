# Anthropic (ANT) funding markets

Verified on 2026-12-22 against each exchange's public instrument and funding APIs.
This asset is Anthropic stock exposure, not the historical Aragon crypto token,
spot xStocks, or valuation-denominated pre-IPO contracts.

| Exchange | API instrument | Funding interval |
| --- | --- | --- |
| Hyperliquid / TradeXYZ | `xyz:ANT` | 1 hour |
| Binance | `ANTUSDT` (`TRADIFI_PERPETUAL`, equity) | 8 hours |
| Bybit | `ANTUSDT` (linear perpetual, stock, fullName Anthropic) | 8 hours |
| Aster | `ANTUSDT` (stock perpetual, USDT quote) | 8 hours |
| OKX | `ANTHROPIC-USDT-SWAP` (display name ANT) | 8 hours |
| Variational | `ANT` (Anthropic PBC) | 8 hours |

The current funding comparison uses the existing 8-hour-equivalent normalization;
the source table retains each exchange's actual per-settlement rate and interval.
Orbs Perps Hub is not enabled without a verified Anthropic instrument.

## History boundary

All six pairs carry `historyStartTime = 1795132800000` (2026-11-20 00:00 UTC).
Older/pre-IPO and pre-conversion records are excluded, including retained rows.
The common boundary is after both announced standard-contract conversions:

- [Bybit standard-perpetual conversion, November 19 at 17:30 UTC](https://announcements.bybit.com/en/article/bybit-to-convert-antusdt-pre-market-perpetual-contract-to-standard-perpetual-contract--art2b5b655d2b6d/).
- [OKX pre-IPO conversion, November 19 at 14:30–19:00 UTC](https://www.okx.com/help/okx-to-list-xant-for-spot-trading-and-convert-ant-pre-ipo-futures). The API identifier remains `ANTHROPIC-USDT-SWAP`.

Hyperliquid history uses hourly settlements. Binance, Bybit, Aster and OKX use
8-hour settlements. Variational's public endpoint supplies current observations,
not historical settlements: snapshots accumulate from the date of addition.
The page states this coverage limitation; a 90-day selection does not imply
90 days of available Anthropic history.

## Publication and targeted verification

`python3 update_data.py --asset ANT` refreshes only these pairs, retains every
other pair payload and unresolved error, and publishes the usual summary and
immutable histories. The workflow's optional `asset` input invokes the same path.
Scheduled runs leave this input empty and still collect all configured markets
on the existing two-hour schedule.

A targeted run can exit with global partial-failure status because unrelated
previous failures remain unresolved. Inspect `meta.errors` by pair key and each
pair's `available` / timestamps rather than equating that exit status with failure
of every new ANT source. Failed source refreshes retain prior history and exclude
stale current figures according to the existing failure-handling policy.
