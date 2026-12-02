# Recoverable portfolio deletion

Released with `202612020001_portfolio_delete_undo.sql`.

- Platform deletion archives all holdings in the box and its manual balance in the same transaction; hidden holdings are included. Existing snapshots and the separate crypto list remain untouched.
- Individual asset and crypto deletions now use an owner-checked, original-timestamp-checked RPC and record their original row.
- The signed-in user's **Recently deleted / 최근 삭제** panel lists un-restored operations for 30 days. The journal is server-side, not browser storage, and survives reloads/device changes.
- Restore is transactional and uses the current holdings revision. A reused platform, changed name/balance, duplicate ID or expired operation is rejected without overwriting live data. Restored rows receive a fresh `updated_at`, so pre-delete editors cannot silently overwrite them.
- The existing platform RPC remains compatible, so already-open platform deletion dialogs also archive their deletion. Individual deletions from older cached clients do not gain Undo until refreshed.
- This is not retroactive backup: deletions made before this migration cannot be reconstructed by the feature. Expiry hides/disables self-service restore; it is not a claim that the archive is physically purged at day 30.

## Verification

`npm test`, `npm run test:db`, `npm run release:check`, `npm run release:verify-live`.

The isolated PostgreSQL tests cover platform/single-asset/crypto round-trips, balance recovery, mixed platforms, row timestamp invalidation, competing edits, duplicate restore, duplicate IDs, transaction preservation, expiry and account/anonymous isolation. UI checks use synthetic records, not a real user's deletion.

Production application is additive schema/RPC only. Compare holding, setting, platform and snapshot fingerprints before/after; do not recreate existing user holdings during installation.
