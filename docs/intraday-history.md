# Intraday investor-flow history

The market-flow page offers a trading-date picker, previous/next **recorded** date,
and a latest-data button. Selecting a date holds it across market/language changes
and minute refreshes. A missing date has an empty chart, not another day's curve.
Investor visibility and its subtotal remain shared across date/market changes.

## Observed data, not a reconstruction from daily totals

- Existing `foreign_flow_data.json` keeps its compatible rolling 10-day window.
- Every collector run merges the previous window and new observations into
  `data/market-intraday/YYYY-MM-DD.json`; archives do not expire with that window.
- `index.json` lists actual dates and each market's regular-session observation
  count. Per-date files load on demand, and invalid/cross-date responses are rejected.
- The initial backfill uses the last committed rolling snapshot of each KST day
  from first-parent Git history, oldest to newest. `scripts/backfill_intraday_archive.py`
  is the reproducible recovery command (requires full history). Newer snapshots win
  for the same date/time. It does not request or derive intraday values from daily data.
- Initial recovery: 100 saved snapshots, 83 observation dates, 2026-08-14 through
  2026-12-16. This is **not** a claim of complete intraday coverage: e.g. 2026-09-21
  has one regular-session observation per market. No synthetic zeros or residual
  other-corporation values are inserted. Legacy missing categories remain missing.
- Units and basis remain KRX cumulative net buying in KRW 100M. The graph uses the
  existing recorded time buckets; `sourceTime`/`collectedAt`, where available, remain
  unchanged in the archives. Daily stock/market series and their definitions are unchanged.
- Regular hours are 09:00–15:30. The confirmed 2026-11-19 CSAT session is
  10:00–16:30 (explicit exception in Python and JS, regression tested).
  After-hours snapshots are preserved on disk, not presented as regular-session points.
  Future exceptional sessions need explicit calendar maintenance; late observations
  alone must not be interpreted as extended trading hours.

## Failure behavior

Archive writes are atomic and unchanged files are not rewritten. A failed market
collection retains its previous observations. Invalid existing archive JSON stops
the archive update with an error rather than silently replacing that file. The
workflow can still publish healthy updates before surfacing the failure. It commits both
rolling files and the date archive/index, then requests a Pages build.

A failed historical fetch clears the old curve, shows an error and offers retry.
Concurrent loads are coalesced and cached by validated date; a delayed response
cannot change the selected date. A failed refresh retains the last loaded data.
