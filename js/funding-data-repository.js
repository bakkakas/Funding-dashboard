// Hash-named history files are immutable; the small index is conditionally revalidated.
export function createFundingDataRepository(fetcher = fetch) {
  const pending = new Map();
  async function get(url, cache = "no-cache") {
    const response = await fetcher(url, {
      cache,
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error(`자료 조회 실패 (${response.status})`);
    return response.json();
  }
  async function load() {
    const data = await get("./funding_summary.json");
    if (
      data.schemaVersion !== 2 ||
      !data.pairs ||
      !data.meta?.windows ||
      !Object.keys(data.pairs).length
    )
      throw Error("자료 형식을 확인할 수 없습니다.");
    for (const pair of Object.values(data.pairs)) {
      if (!pair.windows || !/^[a-f0-9]{64}\.json$/.test(pair.history?.file || ""))
        throw Error("이력 주소를 확인할 수 없습니다.");
      pair.rows = [];
      pair.historyLoaded = false;
    }
    return data;
  }
  async function history(pair) {
    if (!pair.history || pair.historyLoaded) return pair.rows || [];
    const file = pair.history.file;
    if (!/^[a-f0-9]{64}\.json$/.test(file)) throw Error("잘못된 이력 주소");
    if (!pending.has(file))
      pending.set(
        file,
        get(`./data/funding-history/${file}`, "force-cache")
          .then((data) => {
            if (
              data.schemaVersion !== 1 ||
              data.key !== pair.key ||
              !Array.isArray(data.rows) ||
              data.rows.some(
                (r) =>
                  !Number.isFinite(r.fundingTime) ||
                  !Number.isFinite(r.fundingRate),
              )
            )
              throw Error("이력 자료 형식 오류");
            return data.rows;
          })
          .catch((e) => {
            pending.delete(file);
            throw e;
          }),
      );
    const rows = await pending.get(file);
    pair.rows = rows;
    pair.historyLoaded = true;
    return rows;
  }
  return { load, history };
}
export const fundingDataRepository = createFundingDataRepository();
