// A ticket belongs to one account and one request generation, never to mutable UI state.
export function createPortfolioScope() {
  let user = null,
    epoch = 0,
    request = 0;
  return {
    get user() {
      return user;
    },
    setUser(next) {
      if (next === user) return false;
      user = next;
      epoch++;
      request++;
      return true;
    },
    capture() {
      const owner = user,
        generation = epoch;
      return {
        user: owner,
        current: () => !!owner && user === owner && epoch === generation,
      };
    },
    begin() {
      const owner = this.capture(),
        id = ++request;
      return { ...owner, current: () => owner.current() && id === request };
    },
    invalidate() {
      request++;
    },
  };
}
