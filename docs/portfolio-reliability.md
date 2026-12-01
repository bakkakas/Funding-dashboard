# Portfolio and funding publication boundaries

## Responsibilities
- `my-assets.js`: DOM/UI and forms; `portfolio-presentation.js`: UI copy/catalog.
- `portfolio-session.js` / `portfolio-controller.js`: account lifetime, latest-request guard, coherent load/quote/save/history orchestration.
- `portfolio-repository.js`: account-filtered reads, original-row timestamp compare-and-set edits, revision-checked settings/snapshot RPCs.
- `portfolio-market-data.js`: provider requests, timeout/batching, cached display quotes explicitly distinguished from usable quotes. Failed required quotes/FX cannot overwrite a snapshot.
- `portfolio-snapshot.js` and its pure dependencies: one valuation/classification contract used by browser and scheduled function. Instrument/quote identity stays separate from optional `allocation_class` exposure override.
- `portfolio_platforms.id`: immutable account-owned platform identity. Legacy nickname/location and name-keyed settings remain compatibility projections; ID-keyed balance inputs drive calculation. A rename preserves identity.

This is an incremental refactor, not a replacement app or a transaction ledger. Existing holding amounts, snapshot dates and stored historical valuations are not recalculated. Multiple accounts at one institution can be distinguished by unique display labels; duplicate labels and transfers are not new features in this change.

## Validation and release
1. `npm ci --ignore-scripts`; `npm test`; `npm run test:db`; Python unittest discovery.
2. Review and apply the two 20261201 migrations in order. Compare pre/post row fingerprints excluding newly added platform_id, and preserve cron schedules. Local PGlite tests exercise the same migrations, owner isolation, stale writes, rename/balance continuity and scheduled-write guards.
3. `npm run release:generate`. `PORTFOLIO_BUNDLE_PATH=/safe/local/bundle.json node scripts/portfolio-release.mjs --bundle` creates the exact function dependency bundle for the authorized Supabase deploy tool.
4. Deploy `portfolio-snapshot` with its existing scheduler-token authentication and verify_jwt=false. GET reveals only the dependency version; POST still requires the existing private scheduler token. No secrets go in the bundle/repo.
5. `npm run release:verify-live`. PR CI rejects a dependency hash that differs from the running function. Deploy the function before merging changes to its dependency graph; frontend cache versions must also be bumped along the changed import chain.
6. Merge only after CI and PC/mobile checks. Verify exact Pages deployment SHA, fetched asset versions, selected-history requests and console. Scheduled closing writes remain at 23:40 KST / retry23:50, not invoked early just to test deployment.

Migration compatibility: existing open clients can continue name-based holding writes, but direct browser snapshot writes are revoked in favor of the revision-checked RPC. Reload open portfolio tabs after release. Do not roll back only frontend code without accounting for that permission change. Prefer a forward fix; legacy columns, accounts and history were deliberately retained.

## Funding collection and loading
`update_data.py` keeps last successful history for a failed source, marks it unavailable, publishes successful sources, and returns nonzero on partial failure. GitHub publishes the safe result even when collection/alert delivery fails, explicitly requests a Pages rebuild for the bot commit, then exposes collection failure to the existing failure monitor. JSON writes reject non-finite values and replace files atomically.

`funding_summary.json` contains current values and precomputed windows, not all historical rows. `data/funding-history/<sha256>.json` contains one pair's immutable history and is requested only when selected. The current and previous index generations are kept for in-flight readers. `funding_data.json` remains for collectors and old clients; it is not fetched by the new initial page. Use `python3 scripts/build_funding_publication.py` after deliberate source-data edits.

Health review distinguished pre-existing Supabase advisories from new intended authenticated SECURITY DEFINER RPCs. New RPCs validate auth.uid/owner and have no anonymous execution grant; platform RLS uses a cached auth.uid subquery. This refactor is not a blanket certification of unrelated project functions.
