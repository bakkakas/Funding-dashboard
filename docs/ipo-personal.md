# Personal IPO dashboard

`ipo.html` is a public application shell. Its dataset is not public: `ipo_snapshots` is SELECT-only for the matching authenticated `auth.uid()`. Anonymous users have no table privileges. No IPO JSON is committed or served by Pages. The initial account is configured operationally, not by an email or generated user ID in this repository.

## Sources and scope

- Rolling one calendar year, listing-date basis, KOSPI and KOSDAQ. KIND 신규/이전상장 rows with a confirmed positive offer price. Non-offering listings, KONEX and withdrawn offerings are not included.
- Offer price, listing date, underwriter and industry: KRX KIND listing-company table. Parser checks declared row count and date range and refuses unexpected universe loss.
- Offering details: KIND `searchListComPubofrDetail`, keyed by issuer and offering process. Public subscription dates are distinct from listing dates. Total offering includes new + secondary shares, converts the stated million-KRW total to KRW and checks shares × offer price within source rounding. Market cap is post-offering issued shares × offer price, not current market cap. Some offering documents retain planned listing dates; the actual listing register takes precedence and differences are flagged. Missing fields stay null. Complete details are refreshed weekly, incomplete/failed ones every run; compatible last-good details survive failures with a stale flag.
- First-day open/close and subsequent daily closes: Naver Finance daily OHLC. All return prices use the same series; third-party IPO summary first-day closes are not mixed in. This is not a verified KRX official daily-price API feed.
- Foreign KIND issuer IDs are resolved to a Korean ticker only by a unique exact name and matching market. SPAC and REIT rows are separated from the default company view.
- First day must match the listing date. Calendar D+30 uses the first observed close on or after listing +30 days, showing the actual date. An additional detail statistic uses the 30th price session after listing (listing session =0). Not due and missing values are never zero-filled.
- The compact table uses YY-MM-DD dates and shows only the subscription end date; the full subscription range remains in the tooltip and detail view. First open, first close and calendar D+30 close are visually emphasized without changing their values or return basis.
- The 7-day sparkline uses the first seven observed trading-session closes **including listing day**, not seven calendar days. It requires listing-day history, deduplicates dates and excludes quotes after the completed-price cutoff. Partial history retains a fixed seven-slot x-axis, invalid closes break the line, and single/flat histories remain visible. A count shows available observations out of seven. The neutral-colored line has a per-company price scale; its height/color is not a comparable return or an offer-price gain/loss indicator. Daily prices in its accessible label/tooltip preserve exact dates and values. It uses the existing private dataset with no new collection or public endpoint.
- Returns = (price / offer -1) *100, price-only, excluding fees, taxes and reinvested dividends. Corporate actions need source review. Top summaries equally weight eligible non-stale observations independently for first open, first close and calendar D+30, each with its own denominator. All filters (inclusive listing period, market, type, search) apply; the selected period chooses the listing cohort, not the price observation cutoff. Date presets are calendar-month based and clamp to the collected one-year window. No eligible observations displays —, never 0%.

## Collection and operations

Apply migrations `202612150001` through `202612150003` and deploy `ipo-refresh` with its shared collector. JWT gateway verification is disabled because the function authenticates an independent opaque scheduler token via a service-only RPC. Never return the token, service key or Vault contents to the browser.

The database creates the scheduler credential directly in Vault and runs at **08:30 and 20:30 KST weekdays**. The morning pass catches subsequent provider corrections. Prices from the current day are withheld before 18:00 KST. A 10-minute exclusive lease rejects overlapping refreshes. Successful data replaces the snapshot atomically; source failures preserve prior prices and expose staleness, and universe-level errors preserve the entire last snapshot. `last_error`/`last_attempt_at` and `net._http_response` expose failed runs. The explicit UPDATE scope is needed for production `safeupdate`.

Add only intended account rows to `ipo_snapshots`; the collector updates configured rows. The browser does not persist the dataset and clears it on logout/account change; late reads from an old account are discarded. Browser refresh reloads the stored snapshot; it does not trigger a provider crawl.

For a local diagnostic collection, `node scripts/collect_ipo.mjs /absolute/private/path/snapshot.json`. The CLI rejects paths inside this public repository and creates private output with restricted permissions. Never commit the output, screenshots with private records, or credentials.

## Verification

`node --test tests/ipo.test.mjs tests/ipo-db.test.mjs` covers financial date/basis rules, missing and stale data, foreign issuer resolution, truncated universes, delayed-account responses, PostgreSQL ownership RLS, non-writable clients, refresh leases and failure preservation. Production must additionally prove a completed server run, owner-versus-other-account access and anonymous denial. Browser flows may use a task-scoped auth fixture; that is not proof of an actual Google login session.
