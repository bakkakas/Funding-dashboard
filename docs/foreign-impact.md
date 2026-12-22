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
- Chart: signed net ratio bars plus same-day index return line, a shared percent
  axis. Relationship view is a scatter plot with dated tooltips.
- Summary: arithmetic average daily return and proportion of strictly rising
  days, grouped by signed net buying/selling. Only paired observations enter
  summaries and Pearson correlation. Zero-net days count toward correlation,
  not buy/sell groups. Empty/constant series have no correlation value.
- Existing period buttons use calendar days ending at the last saved session.
  Chart and table periods are independently selected, as with the existing panels.
- Missing/invalid inputs and zero trading value give null/—, never manufactured 0%.
  Same-day association does not establish direction of causation.

Collection continues on existing daily and intraday catch-up schedules. The
collector excludes today's provisional row, backfills gross amounts on schema
upgrade, and refreshes source previous closes. Per-market failures retain the
last good records and report collection warnings. Price-source gaps remain null.
No changes to intraday archive retention, individual issuer flows, or accounts.
