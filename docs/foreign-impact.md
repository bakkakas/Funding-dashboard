# Foreign trading share and daily index return

The market-flow page shows KOSPI and KOSDAQ separately. All amounts are KRX KRW,
foreign investor code 9000 (not other foreigners 9001), matched by trading date.

- Buy share = foreignBuyKRW / tradingValueKRW * 100.
- Sell share = foreignSellKRW / tradingValueKRW * 100.
- Signed net share = foreignNetKRW / tradingValueKRW * 100; buy minus sell.
- Trading value is the existing one-sided sum of all 12 investor buy amounts,
  reconciled against all sells with provider KRW-million rounding tolerance.
  It is not buy + sell, not share volume, and not foreign ownership.
- Daily index return = (close / previousClose - 1) * 100. previousClose is derived
  from the same-date source close minus the source signed prior-close change.
  No fallback across missing rows, no dependence on the visible period boundary.
- Optional detailed chart: signed net ratio bars plus same-day index return line, a shared percent
  axis. Relationship view is a scatter plot with dated tooltips.
- Summary: arithmetic average daily return and proportion of strictly rising
  days, grouped by signed net buying/selling. Only paired observations enter
  summaries and Pearson correlation. Zero-net days count toward correlation,
  not buy/sell groups. Empty/constant series have no correlation value.
- Detailed-view period buttons use calendar days ending at the last saved session.
  Chart and table periods are independently selected, as with the existing panels.
- Missing/invalid inputs and zero trading value give null/—, never manufactured 0%.
  Same-day association does not establish direction of causation.

Collection continues on existing daily and intraday catch-up schedules. The
collector excludes today's provisional row, backfills gross amounts on schema
upgrade, and refreshes source previous closes. Per-market failures retain the
last good records and report collection warnings. Price-source gaps remain null.
No changes to intraday archive retention, individual issuer flows, or accounts.

## Default: compare market reactions to similar-sized flows

The primary view compares the latest 60 recorded market sessions with the prior
60 sessions. Users may select 20, 60 or 120 sessions, net selling or buying, and
an absolute net/turnover band: (0, 2), [2, 5), [5, 10), [10, infinity) percent.
All recorded trading dates are partitioned **before** filtering by flow band;
we do not select the latest N selling days. Windows do not overlap. Missing data
keeps its session position but is excluded from paired outcome statistics.

Four band cards show previous -> recent arithmetic mean index return, matching
day counts, and the observed change direction. The selected band also shows
exact window dates, median return, up/down day counts and proportions, and mean
absolute net trading share in each window. Zero-return days remain in denominators
but are neither up nor down. Displayed mean differences use percentage points.

A trend chart shows up to six consecutive windows for the selected band. Empty
means remain gaps. Fewer than five matching observations use triangle markers.
Direction summaries are withheld when either comparison window is partial or
has fewer than five matching days; this is a presentation threshold, not a
statistical significance test. Partial windows are explicitly labeled.

Bands compare similar ranges, not identical trading pressure or controlled
causal effects. Actual mean pressure is shown to make within-band differences
visible. Results are descriptive same-day associations, not a claim that flows
caused returns or a prediction. Existing timeline/scatter charts, daily records,
collector schedules, intraday history, and individual issuer panels are retained.
Comparison choices persist across market/language switching and advanced views.
