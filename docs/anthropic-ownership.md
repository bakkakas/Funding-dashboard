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
