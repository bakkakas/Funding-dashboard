# Anthropic (ANT) issuer and ownership

Verified on 2026-12-17:
- SEC final 424B4 dated 2026-11-18, CIK 2130357, accession 0001628280-26-074944:
  https://www.sec.gov/Archives/edgar/data/2130357/000162828026074944/anthropicpbc-424b4.htm
- Naver `https://api.stock.naver.com/stock/ANT.O/basic` identifies Anthropic, PBC,
  Nasdaq, symbol ANT, ordinary stock, USD; actual 2026-12-16 regular close received.
  Stock identity is `stock-ant`; neither Aragon's ANT token nor an ANT perpetual.

`data/ownership/stock-ant.json` is a manually verified historical disclosure snapshot,
not a live cap table. The UI explicitly labels the prospectus date and assumptions.
The prospectus uses Sep 30 holdings, adjusted for IPO/conversions/private placement,
and assumes the underwriters' additional 147m-share option is NOT exercised.
Do not relabel the snapshot as actual post-closing or current percentages. A source
check date is not a holdings date. No daily automated ownership refresh is claimed.

- Page 23: Amazon 1,936,452,353 Class N shares / 14.6% of total capital; Google
  1,774,959,745 Class N shares / 13.4%. Their 34.4%/31.5% of Class N are not the
  same denominator. Amazon's hypothetical 23.6% on future note conversion is NOT
  substituted for the disclosed base case.
- Pages 298–301: founders' reported percentages are Class A beneficial ownership,
  with options/RSUs where specified, not total economic capital. Dario's displayed
  237,259,602 shares / 3.1% excludes 4,621,120 voting-proxy shares; the additional
  proxy-inclusive figure is explained separately, never added twice. No founder
  sum or pie chart is made from overlapping beneficial-ownership/voting figures.
- Class F gives Founder LLC 50.1% of general voting power but NO economic rights;
  Class T gives LTBT majority board-selection rights, not 100% ownership of the
  company. Class A and Class N have equivalent economic rights but different votes.
- Cover: other simultaneous private-placement participants are agreements, not
  independently verified current shareholdings. No ownership percentage is inferred
  from their investment amounts.

Ownership is loaded independently of quotes with a bounded timeout. A quote error
still displays the sourced ownership snapshot; an ownership error never becomes 0
and doesn't suppress quotes. StockResearch's selection version guards both results.
Other issuers make no ownership request. Personal notes/holdings are not modified.

Verification: `node --test tests/stock-ownership.test.mjs tests/asset-research.test.mjs`,
full Node/Python/DB CI, local/live mobile and desktop, failure and delayed-selection
scenarios. Shared issuer identity must also be included in the deployed asset-research
Edge Function; keep its JWT setting and other deployed modules unchanged.

Delivery verification (2026-12-17): the `asset-research` Edge Function v7 includes
exactly this checked issuer module. The other three deployed modules were preserved
byte-for-byte and JWT verification remains enabled. A real ANT request returned
`stock-ant` / `ANT.O`, USD 131.40 at 2026-12-16 16:00 -05:00; consensus was unavailable
and remained marked partial. The quote is fetched live, not stored as a fallback.
Local 1440px/390px actual-API checks passed; injected quote/ownership errors, retry,
late issuer response, and mobile table scrolling passed separately. No account writes.

## Float and lock-up extension (2026-12-17)

The historical ownership snapshot above remains unchanged. A separate `liquidity`
section uses a **different, expressly labelled reference denominator**:

- Closing 8-K (filed Nov 25, Item 8.01): the Nov 20 IPO closed with 1,127,000,000
  Class A shares, including the full 147,000,000-share additional allotment.
  https://www.sec.gov/Archives/edgar/data/2130357/000162828026075973/ant-20261119.htm
- Prospectus full-option post-offering A 7,730,103,996 + N 5,636,538,278 =
  13,366,642,274 economic shares. This is a reconstructed IPO/placement reference,
  not a daily verified outstanding count. F and T each have one non-economic share.
  The 313,253,007-share concurrent private placement is already included, not added
  again. The Naver basic endpoint independently reports the same listed count.
- Stock Analysis `https://stockanalysis.com/stocks/ant/statistics/` reports Float
  1.39B (rounded, no holdings as-of supplied), observed Dec 17. Its 13.68B total
  differs from the reference count; the discrepancy and mixed-source estimate are
  explicit. Do not treat the derived float percentage as a precise SEC disclosure.
- Prospectus pp318–319 provides 23 maximum-release rows. Use the rounded **Total**
  column, not sums of rounded A/N columns. The schedule includes unissued options,
  RSUs and convertible notes; its total exceeds issued economic shares. Never present their sum as actual outstanding or add past releases to vendor Float.
  A separately labelled maximum-release scenario may accumulate future tranches.
- Earnings-triggered dates remain conditional. Fixed 180/365-day alternatives use
  the Nov 18 prospectus date and after-close wording (May 17 / Nov 18, 2027).
  Detailed timing, next-trading-day rules and possible early waivers are disclosed.
- Concurrent-placement stock is not subject to the underwriter lock-up but is
  unregistered restricted stock. Rule 144 and registration/affiliate conditions
  still apply; no fictitious unconditional release date is assigned.

Each row shows maximum shares / fixed economic-share reference and maximum shares /
fixed estimated Float. The latter can exceed 100%. The quote must identify stock-ant,
USD and its price timestamp. Missing quotes leave values unavailable, not zero. Quote
prices are never stored as fallback data. Schedule shares and ratios remain available.

## Float capitalization display (2026-12-21)

ANT's hero now uses **estimated Float × fetched USD price**, labelled 유통 시가총액.
Its KRW conversion uses that same unrounded value. Other issuers keep their provider
market cap. An unavailable float snapshot never falls back to full-company market
cap. No quoted price or new share count is stored by this change.

The schedule retains release values and adds cumulative projected float plus its
current-price capitalization. Start at the 2026-12-17 observed float of 1.39B and
add maximum tranches AFTER that date, including the displayed row, in disclosed
**table order**. Conditional dates stay conditional; this is an explicitly labelled
full-release scenario (including options/RSUs/notes), not calendar-ordered actual
future float. It may exceed the historical issued-share reference. Keep both the
full-capital and current-float percentage denominators fixed. Past rows have — for
cumulative values: they are not added to the current baseline or reverse-estimated.
For example Jan5: 1.693B; Jan19: 2.046B; Feb2: 2.399B. Every row uses the same fetched
quote and timestamp, not a predicted price for the event. Missing quotes retain the
share-count scenario but not money values. Updating floatObservedAt moves the cutoff.

Repeated sale-status caveats and the old unchanged-total-cap scenario are removed.
Keep one short scenario explanation, calculation labels and source links.

This extension only changes source data and browser code. It does not modify the
collector, private accounts, holdings, or deployed quote function.

Extension validation: 303 Node tests, 129 Python tests, 53 isolated PostgreSQL
assertions, release-manifest/live dependency checks, module syntax and diff checks
passed. The local 1440px/390px page used the actual quote API ($131.40 at Dec 16
16:00 ET) and showed all 23 rows, fixed-denominator ratios and seven founder rows.
Separate injected failures proved missing quotes suppress only money values, retry
restores them, missing ownership cannot invent Float, and late Anthropic responses
cannot appear on Amazon. Mobile horizontal scrolling reaches the final value column.

## Hero float and next-release metrics (2026-12-21)

ANT replaces the foreign-ownership card with estimated float / economic shares,
plus the next dated release countdown and that release / economic shares. The
countdown uses the current America/New_York calendar date, not the quote timestamp
or float observation date. Explicit 06:00 ET releases advance at the stated instant;
the visible summary refreshes each minute and stops when the issuer/view changes.
Dates dependent on earnings announcements do not receive invented countdowns.

Schedule cumulative float percentage uses the same projected quantity already shown
in each row divided by the fixed economic-share reference. Past baseline rows stay
blank and the full-release scenario may exceed 100% because it includes unissued
awards/convertibles. No quantities, price calculations or denominator were changed.
