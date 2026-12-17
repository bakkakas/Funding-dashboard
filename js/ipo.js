import { authClient } from "./auth.js?v=1";
import { setupForeignHeader } from "./foreign-header.js?v=6";
import {
  ipoMetrics,
  percent,
  summarizeIpos,
  createPrivateLoader,
  filterListingPeriod,
  listingPeriod,
  formatIpoCapital,
  shortIpoDate,
  ipoWeekTrend,
} from "./ipo-model.js?v=3";
const $ = (id) => document.getElementById(id),
  el = (tag, value, className) => {
    const n = document.createElement(tag);
    n.textContent = value ?? "";
    if (className) n.className = className;
    return n;
  };
let language =
    localStorage.getItem("fundingDashboardLanguage") === "en" ? "en" : "ko",
  state = { userId: null, data: null },
  selected = null,
  chart = null;
const tr = (ko, en) => (language === "en" ? en : ko);
const money = (v) =>
  Number.isFinite(v)
    ? new Intl.NumberFormat(language === "en" ? "en-US" : "ko-KR").format(v)
    : "—";
const rate = (v) =>
  Number.isFinite(v)
    ? `${v > 0 ? "+" : ""}${Math.abs(v) < 0.005 ? "0.00" : v.toFixed(2)}%`
    : "—";
const color = (v) =>
  !Number.isFinite(v) || v === 0
    ? "ipo-zero"
    : v > 0
      ? "ipo-positive"
      : "ipo-negative";
const payload = () => state.data?.payload;
const capital = (v) => formatIpoCapital(v, language);
const subscription = (s) =>
  s.offering?.subscriptionStart && s.offering?.subscriptionEnd
    ? `${s.offering.subscriptionStart} ~ ${s.offering.subscriptionEnd}`
    : "—";
function metrics(s) {
  return ipoMetrics(s, payload().completedThrough);
}
function clearDetail() {
  selected = null;
  chart?.destroy();
  chart = null;
  $("ipoDetail").hidden = true;
  for (const id of [
    "detailTitle",
    "detailMeta",
    "detailStats",
    "detailNote",
    "detailLinks",
    "offeringDetails",
    "offeringNote",
  ])
    $(id).replaceChildren();
}
function cell(price, value, date, featured = false) {
  const td = el("td", null, featured ? "ipo-featured" : "");
  td.append(
    el("div", money(price), "ipo-price"),
    el("small", rate(value), `ipo-return ${color(value)}`),
  );
  if (date) {
    const note = el("small", shortIpoDate(date));
    note.title = date;
    td.append(note);
  }
  return td;
}
function weekCell(stock) {
  const td = el("td", null, "ipo-week"),
    trend = ipoWeekTrend(stock, payload().completedThrough);
  if (!trend.count) {
    td.append(el("small", tr("자료 없음", "Unavailable")));
    return td;
  }
  const label =
    `${stock.name} · ${tr("상장일부터 첫 7거래일 종가", "First 7 trading-session closes, including listing")}: ` +
    trend.points
      .map(
        (p) =>
          `${p.date} ${p.y === null ? tr("자료 없음", "Unavailable") : money(p.close) + tr("원", " KRW")}`,
      )
      .join(" / ");
  const svgElement = (tag, attrs) => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const svg = svgElement("svg", {
    viewBox: "0 0 128 44",
    role: "img",
    "aria-label": label,
  });
  const title = svgElement("title", {});
  title.textContent = label;
  svg.append(
    title,
    svgElement("path", {
      d: trend.path,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 2,
      "stroke-linejoin": "round",
    }),
  );
  trend.points
    .filter((p) => p.y !== null)
    .forEach((p) =>
      svg.append(
        svgElement("circle", { cx: p.x, cy: p.y, r: 2, fill: "currentColor" }),
      ),
    );
  td.append(
    svg,
    el(
      "small",
      `${trend.count}/7${tr("거래일", " sessions")}${stock.priceStatus !== "ok" ? tr(" · 갱신 지연", " · stale") : ""}`,
    ),
  );
  return td;
}
function filterStocks() {
  const query = $("ipoSearch").value.trim().toLowerCase(),
    market = $("ipoMarket").value,
    kind = $("ipoKind").value,
    sort = $("ipoSort").value;
  const rows = filterListingPeriod(
    payload()?.stocks || [],
    $("ipoFrom").value,
    $("ipoTo").value,
  ).filter(
    (s) =>
      (market === "all" || s.market === market) &&
      (kind === "all" || s.kind === kind) &&
      `${s.name} ${s.code}`.toLowerCase().includes(query),
  );
  if (sort !== "date") {
    const key = {
      d30: "d30Return",
      first: "closeReturn",
      latest: "latestReturn",
    }[sort];
    rows.sort(
      (a, b) => (metrics(b)[key] ?? -Infinity) - (metrics(a)[key] ?? -Infinity),
    );
  }
  return rows;
}
function render() {
  const en = language === "en";
  document.documentElement.lang = language;
  document.title = tr("공모주 | Funding Board", "IPOs | Funding Board");
  $("ipoTitle").textContent = tr("공모주", "IPO Performance");
  $("ipoSubtitle").textContent = tr(
    "다시 살펴보는 상장 이후의 흐름 · 개인용",
    "A private view of life after listing",
  );
  $("ipoReload").textContent = tr("새로고침", "Refresh");
  $("closeDetail").textContent = tr("닫기", "Close");
  for (const [id, ko, eng] of [
    ["searchLabel", "종목 검색", "Search"],
    ["marketLabel", "시장", "Market"],
    ["kindLabel", "구분", "Type"],
    ["sortLabel", "정렬", "Sort"],
    ["periodTitle", "조회 기간 · 상장일 기준", "Period · listing dates"],
    ["periodPresetLabel", "기간", "Period"],
    ["periodFromLabel", "시작일", "From"],
    ["periodToLabel", "종료일", "To"],
  ])
    $(id).textContent = tr(ko, eng);
  $("ipoSearch").placeholder = tr("종목명 · 종목코드", "Company · ticker");
  const choices = {
    ipoPeriod: [
      ["최근 1개월", "Past month"],
      ["최근 3개월", "Past 3 months"],
      ["최근 6개월", "Past 6 months"],
      ["최근 1년", "Past year"],
      ["수집 기간 전체", "All collected dates"],
      ["직접 선택", "Custom"],
    ],
    ipoMarket: [
      ["전체 시장", "All markets"],
      ["KOSPI", "KOSPI"],
      ["KOSDAQ", "KOSDAQ"],
    ],
    ipoKind: [
      ["일반 기업", "Companies"],
      ["스팩", "SPACs"],
      ["리츠", "REITs"],
      ["전체", "All types"],
    ],
    ipoSort: [
      ["최근 상장순", "Newest listings"],
      ["30일 수익률순", "30-day return"],
      ["첫날 종가 수익률순", "First close return"],
      ["최신 수익률순", "Latest return"],
    ],
  };
  for (const [id, items] of Object.entries(choices))
    [...$(id).options].forEach((o, i) => (o.textContent = tr(...items[i])));
  const data = payload();
  $("ipoPrivate").hidden = !data;
  $("ipoUpdatedAt").textContent = data
    ? `${tr("가격 기준", "Prices through")} ${data.completedThrough}`
    : "";
  $("ipoAccess").classList.toggle(
    "warn",
    !!state.error || !!state.data?.last_error,
  );
  $("ipoAccess").textContent = !state.userId
    ? tr(
        "로그인하면 내 계정에 연결된 공모주 자료를 볼 수 있어요.",
        "Sign in to view IPO data assigned to your account.",
      )
    : state.loading
      ? tr("개인 공모주 자료를 불러오는 중…", "Loading private IPO data…")
      : state.error
        ? tr(
            "자료를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.",
            "Unable to load data. Please try again.",
          )
        : !data
          ? tr(
              "이 계정에 연결된 공모주 자료가 아직 없어요.",
              "No IPO dataset has been assigned to this account.",
            )
          : `${tr("내 계정 전용 · 마지막 수집", "Private to your account · Collected")} ${new Date(data.updatedAt).toLocaleString(en ? "en-GB" : "ko-KR", { timeZone: "Asia/Seoul" })} KST${state.data.last_error ? tr(" · 일부 갱신 지연: 마지막 정상 자료를 유지합니다.", " · Refresh delayed: retaining last good data.") : ""}`;
  if (!data) {
    $("ipoRows").replaceChildren();
    $("ipoSummary").replaceChildren();
    $("summaryMethod").textContent = "";
    $("periodHint").textContent = "";
    clearDetail();
    return;
  }
  if (!$("ipoFrom").value && !$("ipoTo").value) applyPeriod(false);
  for (const id of ["ipoFrom", "ipoTo"]) {
    $(id).min = data.from;
    $(id).max = data.to;
  }
  const validPeriod =
    $("ipoFrom").value &&
    $("ipoTo").value &&
    $("ipoFrom").value <= $("ipoTo").value;
  $("periodHint").textContent = !validPeriod
    ? tr(
        "시작일과 종료일을 올바르게 선택해 주세요.",
        "Choose a valid start and end date.",
      )
    : `${$("ipoFrom").value} ~ ${$("ipoTo").value} ${tr("상장 종목 · 수집 범위", "listings · Available range")} ${data.from} ~ ${data.to}`;
  $("summaryMethod").textContent = tr(
    "선택 기간에 상장한 종목의 공모가 대비 동일 비중 평균입니다. 검색·시장·구분 조건도 함께 적용하며, 각 항목의 산출 종목 수는 다를 수 있습니다. 30일 미도래·결측·가격 갱신 실패는 해당 평균에서 제외합니다.",
    "Equal-weight average returns versus offer for listings in the selected period, also applying search/market/type filters. Each metric has its own eligible count. Not-due, missing and failed price updates are excluded.",
  );
  const rows = filterStocks(),
    stats = summarizeIpos(rows, data.completedThrough);
  $("ipoSummary").replaceChildren(
    ...[
      [
        tr("표시 종목", "Companies shown"),
        money(stats.count),
        tr("선택 기간·검색·시장·구분 기준", "Current period and filters"),
      ],
      [
        tr("첫날 시가 평균 수익률", "Mean first-open return"),
        rate(stats.firstOpen.mean),
        `${stats.firstOpen.count}/${stats.count}${tr("개 종목 산출", " eligible listings")}`,
      ],
      [
        tr("첫날 종가 평균 수익률", "Mean first-close return"),
        rate(stats.firstClose.mean),
        `${stats.firstClose.count}/${stats.count}${tr("개 종목 산출", " eligible listings")}`,
      ],
      [
        tr("30일 종가 평균 수익률", "Mean 30-day close return"),
        rate(stats.day30.mean),
        `${stats.day30.count}/${stats.count}${tr("개 종목 산출", " eligible listings")}`,
      ],
    ].map(([title, value, note]) => {
      const n = el("div", null, "card");
      n.append(
        el("div", title, "label"),
        el("strong", value),
        el("div", note, "mini"),
      );
      return n;
    }),
  );
  $("ipoCoverage").textContent =
    `${data.from} ~ ${data.to} ${tr("상장 · 공모가가 있는 코스피·코스닥 신규·이전 상장", "listings · KOSPI/KOSDAQ offerings")} · ${rows.length}/${data.stocks.length}${tr("개 표시", " shown")}`;
  const headings = en
    ? [
        "Company",
        "Listed",
        "IPO end",
        "Offer (KRW)",
        "Total offering",
        "Market cap at offer",
        "First open",
        "First close",
        "30 days later",
        "7-day trend",
        "Latest close",
        "Chart",
      ]
    : [
        "종목",
        "상장일",
        "공모일",
        "공모가(원)",
        "총 공모금액",
        "공모가 기준 시총",
        "첫날 시가",
        "첫날 종가",
        "30일 후 종가",
        "7일 흐름",
        "최신 종가",
        "흐름",
      ];
  const hr = el("tr");
  headings.forEach((h, i) => {
    const th = el("th", h, i >= 6 && i <= 8 ? "ipo-featured" : "");
    th.scope = "col";
    if (i === 2)
      th.title = tr(
        "일반 공모청약 마지막 날 · 전체 기간은 상세 보기",
        "Last subscription day · full period in details",
      );
    if (i === 9)
      th.title = tr(
        "상장일 포함 첫 7거래일 종가 · 종목별 가격 축",
        "First 7 session closes including listing · per-company price scale",
      );
    hr.append(th);
  });
  $("ipoHead").replaceChildren(hr);
  $("ipoRows").replaceChildren(
    ...rows.map((s) => {
      const m = metrics(s),
        row = el("tr"),
        name = el("td");
      name.className = "ipo-name";
      name.append(
        el("strong", s.name),
        el(
          "small",
          `${s.code} · ${s.market}${s.priceStatus !== "ok" || s.offering?.status !== "ok" ? " · " + tr("자료 확인 필요", "Data incomplete") : ""}`,
        ),
      );
      const listed = el("td", shortIpoDate(s.listingDate), "ipo-date"),
        offered = el(
          "td",
          shortIpoDate(s.offering?.subscriptionEnd),
          "ipo-date",
        );
      listed.title = s.listingDate;
      offered.title = tr("청약기간: ", "Subscription: ") + subscription(s);
      row.append(
        name,
        listed,
        offered,
        el("td", money(s.offerPrice)),
        el("td", capital(s.offering?.offeringAmount)),
        el("td", capital(s.offering?.offerMarketCap)),
        cell(m.first?.open, m.openReturn, null, true),
        cell(m.first?.close, m.closeReturn, null, true),
      );
      if (m.d30) row.append(cell(m.d30.close, m.d30Return, m.d30.date, true));
      else
        row.append(
          el(
            "td",
            m.d30Status === "pending"
              ? tr("미도래", "Not due")
              : tr("자료 없음", "Unavailable"),
            "ipo-featured ipo-pending",
          ),
        );
      row.append(
        weekCell(s),
        cell(m.latest?.close, m.latestReturn, m.latest?.date),
      );
      const action = el("td"),
        button = el("button", tr("보기", "View"), "chip subtle");
      button.type = "button";
      button.setAttribute(
        "aria-label",
        s.name + " " + tr("상세 보기", "details"),
      );
      button.onclick = () => showDetail(s.code, true);
      action.append(button);
      row.append(action);
      return row;
    }),
  );
  if (!rows.length) {
    const td = el(
      "td",
      tr("조건에 맞는 종목이 없어요.", "No matching listings."),
    );
    td.colSpan = headings.length;
    const r = el("tr");
    r.append(td);
    $("ipoRows").append(r);
  }
  $("ipoMethod").textContent = tr(
    "공모일은 일반 공모청약 마지막 날이며 전체 기간은 상세 보기에서 확인할 수 있습니다. 총 공모금액은 신주 모집과 구주 매출의 합계, 시총은 공모 후 발행주식 수 × 공모가로 계산한 당시 기준이며 현재 시총이 아닙니다. 가격 아래 수익률은 공모가 대비입니다. 7일 흐름은 상장일을 포함한 첫 7거래일 종가이며 확보된 자료만 표시합니다. 종목마다 가격 축이 달라 차트 높이로 수익률을 비교할 수 없습니다. 30일은 달력 기준이며 휴장일이면 이후 첫 거래일 종가를 사용하고 실제 기준일을 표시합니다. 기간은 상장 종목을 고르는 조건이며 수익률 관찰을 종료일에서 자르지 않습니다. 미도래·결측은 0%가 아닙니다.",
    "IPO date is the last public subscription day; details show the full period. Total offering includes new and secondary shares. Market cap = post-offering shares × offer price, NOT current market cap. Returns are versus offer. The 7-day trend shows available closes for the first 7 trading sessions including listing. Each chart has its own price scale; heights are not comparable returns. D+30 uses the next observed close after a calendar-day target and shows its actual date. The period selects listings; it does not cut off subsequent return observations. Missing/not-due is not 0%.",
  );
  $("ipoSources").textContent = tr(
    "공모가·상장일: KRX KIND / 가격: Naver Finance 일별 시세. 수수료·세금·배당 재투자 미포함. 주식분할 등 권리변동이 있는 종목은 원문을 함께 확인하세요. 평일 08:30·20:30(KST) 수집. 로그인한 본인 계정에서만 볼 수 있습니다.",
    "Offer/listing: KRX KIND / Prices: Naver Finance daily data. Excludes fees, taxes and reinvested dividends. Check source records for corporate actions such as splits. Refresh: weekdays 08:30 and 20:30 KST. Available only to the assigned signed-in account.",
  );
  if (selected && !rows.some((s) => s.code === selected)) clearDetail();
  if (selected) showDetail(selected, false);
}
function showDetail(code, scroll) {
  const s = payload()?.stocks.find((s) => s.code === code);
  if (!s) return clearDetail();
  selected = code;
  const m = metrics(s);
  $("ipoDetail").hidden = false;
  $("detailTitle").textContent = s.name;
  $("detailMeta").textContent =
    `${s.code} · ${s.market} · ${s.listingDate} · ${tr("주관사", "Underwriter")} ${s.underwriter}`;
  $("detailStats").replaceChildren(
    ...[
      [tr("공모가", "Offer"), money(s.offerPrice) + " KRW"],
      [tr("첫날 종가 수익률", "First close return"), rate(m.closeReturn)],
      [
        tr("30일 후", "30 calendar days"),
        m.d30
          ? rate(m.d30Return) + " · " + m.d30.date
          : m.d30Status === "pending"
            ? tr("미도래", "Not due")
            : "—",
      ],
      [
        tr("30거래일 후", "30 trading sessions later"),
        m.t30
          ? rate(m.t30Return) + " · " + m.t30.date
          : tr("자료 미도래 / 없음", "Not due / unavailable"),
      ],
    ].map(([label, value]) => {
      const d = el("div");
      d.append(el("div", label, "mini"), el("strong", value));
      return d;
    }),
  );
  const offering = s.offering || {};
  $("offeringDetails").replaceChildren(
    ...[
      [tr("공모일(청약기간)", "Public subscription"), subscription(s)],
      [tr("총 공모금액", "Total offering"), capital(offering.offeringAmount)],
      [
        tr("공모가 기준 시가총액", "Market cap at offer"),
        capital(offering.offerMarketCap),
      ],
      [
        tr("공모 후 발행주식 수", "Post-offering shares"),
        money(offering.postOfferShares),
      ],
    ].map(([label, value]) => {
      const block = el("div");
      block.append(el("dt", label), el("dd", value));
      return block;
    }),
  );
  $("offeringNote").textContent =
    tr(
      "시가총액은 공모 후 발행주식 수 × 공모가 기준입니다. 청약일과 실제 상장일은 구분해서 표시합니다.",
      "Market cap uses post-offering shares × offer price. Subscription and actual listing dates are shown separately.",
    ) +
    (offering.listingDateDiffers
      ? tr(
          " 공모 상세의 예정일과 차이가 있어 상장일은 신규상장 목록 기준을 적용했습니다.",
          " The offering document retains a different planned date; the actual listing date follows the listing register.",
        )
      : "") +
    (offering.status !== "ok"
      ? tr(
          " 일부 공모정보는 미확인 또는 갱신 지연 상태입니다.",
          " Some offering details are unverified or stale.",
        )
      : "");
  chart?.destroy();
  chart = null;
  const prices = (s.prices || []).filter(
    (p) => p.date <= payload().completedThrough,
  );
  if (prices.length && window.Chart)
    chart = new Chart($("ipoChart"), {
      type: "line",
      data: {
        labels: prices.map((p) => p.date),
        datasets: [
          {
            label: tr("공모가 대비 수익률", "Return vs offer"),
            data: prices.map((p) => percent(p.close, s.offerPrice)),
            borderColor: "#23e7a5",
            backgroundColor: "rgba(35,231,165,.08)",
            fill: true,
            pointRadius: prices.length < 50 ? 2 : 0,
            borderWidth: 2,
          },
          {
            label: tr("공모가", "Offer baseline"),
            data: prices.map(() => 0),
            borderColor: "#b7c7be",
            borderDash: [5, 5],
            pointRadius: 0,
            borderWidth: 1,
          },
        ],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { labels: { color: "#c5d4cc" } },
          tooltip: {
            callbacks: {
              label: (item) =>
                item.datasetIndex === 0
                  ? `${rate(item.parsed.y)} · ${money(prices[item.dataIndex].close)} KRW`
                  : tr("공모가 0%", "Offer 0%"),
            },
          },
        },
        scales: {
          x: { ticks: { color: "#82958b", maxTicksLimit: 6, maxRotation: 0 } },
          y: {
            ticks: { color: "#82958b", callback: (v) => v + "%" },
            grid: { color: "#21392c" },
          },
        },
      },
    });
  $("detailNote").textContent =
    tr(
      "선은 일별 종가의 공모가 대비 수익률입니다. 30거래일은 상장일을 0일로 두고 이후 30번째 거래일을 뜻합니다.",
      "The line shows each daily close relative to the offer. 30 trading sessions means the 30th session after listing (listing day = 0).",
    ) +
    (!prices.length
      ? tr(
          " · 가격 자료를 아직 받지 못했습니다.",
          " · Price history unavailable.",
        )
      : "");
  $("detailLinks").replaceChildren(
    ...[
      [
        offering.sourceUrl ||
          `https://kind.krx.co.kr/listinvstg/listingcompany.do?method=searchListingTypeMain`,
        tr("공모정보 원문 ↗", "Offering source ↗"),
      ],
      [
        `https://kind.krx.co.kr/listinvstg/listingcompany.do?method=searchListingTypeMain`,
        "KRX KIND ↗",
      ],
      [
        `https://m.stock.naver.com/domestic/stock/${s.code}/price`,
        tr("일별 시세 원문 ↗", "Daily price source ↗"),
      ],
    ].map(([url, label]) => {
      const a = el("a", label);
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      return a;
    }),
  );
  if (scroll)
    $("ipoDetail").scrollIntoView({ behavior: "smooth", block: "start" });
}
const loader = createPrivateLoader(
  async (userId) => {
    const { data, error } = await authClient
      .from("ipo_snapshots")
      .select("payload,updated_at,last_attempt_at,last_error")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
  (next) => {
    if (next.userId !== state.userId) {
      $("ipoFrom").value = "";
      $("ipoTo").value = "";
      $("ipoPeriod").value = "all";
    }
    if (next.userId !== state.userId || !next.data) clearDetail();
    state = next;
    render();
  },
);
function applyPeriod(redraw = true) {
  const data = payload();
  if (!data) return;
  const range = listingPeriod($("ipoPeriod").value, data.from, data.to);
  if (range) {
    $("ipoFrom").value = range.from;
    $("ipoTo").value = range.to;
  }
  if (redraw) render();
}
$("ipoPeriod").onchange = () => applyPeriod();
for (const id of ["ipoFrom", "ipoTo"])
  $(id).onchange = () => {
    $("ipoPeriod").value = "custom";
    render();
  };
for (const id of ["ipoMarket", "ipoKind", "ipoSort"]) $(id).onchange = render;
$("ipoSearch").oninput = render;
$("closeDetail").onclick = clearDetail;
$("ipoReload").onclick = () => loader.load(state.userId);
setupForeignHeader({
  redirectPath: window.location.pathname,
  onLanguageChange: (lang) => {
    language = lang;
    render();
  },
});
let authEventSeen = false;
authClient.auth.onAuthStateChange((_event, session) => {
  authEventSeen = true;
  const id = session?.user?.id || null;
  if (id !== state.userId) loader.load(id);
});
authClient.auth.getSession().then(({ data }) => {
  if (!authEventSeen) loader.load(data?.session?.user?.id || null);
});
setInterval(() => {
  if (!document.hidden && state.userId && !state.loading)
    loader.load(state.userId);
}, 300000);
render();
