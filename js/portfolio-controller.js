import { createPortfolioScope } from "./portfolio-session.js";
import { valuePortfolio, snapshotDate } from "./portfolio-snapshot.js?v=7";
// Only a current request may publish UI state or save a valuation.
export function createPortfolioController({
  repository,
  market,
  onState = () => {},
  onHistory = () => {},
  onError = () => {},
  onSnapshotError = () => {},
  onReset = () => {},
}) {
  const scope = createPortfolioScope();
  let state = null;
  async function reload() {
    if (!scope.user) return;
    const ticket = scope.begin();
    try {
      const data = await repository.load(ticket.user);
      if (!ticket.current()) return;
      const quotes = await market.load(data, state || {});
      if (!ticket.current()) return;
      const next = { ...data, ...quotes, user: ticket.user };
      state = next;
      onState(next);
      // Preserve the existing empty-account behavior: display history, do not replace it with zero.
      if (data.assets.length || data.cryptoEntries.length)
        try {
          if (!quotes.fxValid)
            throw Error("시세·환율 조회가 불완전해 저장하지 않았습니다.");
          const snapshot = await valuePortfolio({
            ...data,
            fx: quotes.fx,
            quote: (a) => {
              const errors = a.asset_class
                ? quotes.priceErrors
                : quotes.cryptoPriceErrors;
              if (errors.has(a.id))
                throw Error("시세 조회가 불완전해 저장하지 않았습니다.");
              return a.asset_class
                ? quotes.prices[a.id]
                : quotes.cryptoPrices[a.id];
            },
          });
          if (!ticket.current()) return;
          await repository.saveSnapshot(
            ticket.user,
            data.revision,
            snapshotDate(),
            snapshot,
          );
          if (ticket.current()) onSnapshotError("");
        } catch (e) {
          if (ticket.current()) onSnapshotError(e.message);
        }
      if (!ticket.current()) return;
      try {
        const history = await repository.history(ticket.user);
        if (ticket.current()) onHistory(history);
      } catch (e) {
        if (ticket.current()) onError(e, "history");
      }
    } catch (e) {
      if (ticket.current()) onError(e, "load");
    }
  }
  return {
    scope,
    reload,
    get state() {
      return state;
    },
    setUser(user) {
      if (scope.setUser(user)) {
        state = null;
        onReset();
        return true;
      }
      return false;
    },
  };
}
