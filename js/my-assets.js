import { createPortfolioUndo } from "./portfolio-undo.js?v=1";
import {
  CLASS_LABELS,
  COLORS,
  CATALOG,
  COPY,
} from "./portfolio-presentation.js?v=2";
import { createPortfolioController } from "./portfolio-controller.js?v=1";
import { createPortfolioRepository } from "./portfolio-repository.js?v=2";
import { createPortfolioMarket } from "./portfolio-market-data.js?v=1";
import { budgetQuantity } from "./budget-quantity.js?v=1";
import {
  effectivePortfolio,
  portfolioQuoteInputs,
  validBalance,
  balanceMode,
  autoCashBreakdown,
  isCash,
} from "./platform-balance.js?v=5";
import {
  groupPlatformAssets,
  platformName,
  platformTotals,
  platformUsdTotals,
} from "./portfolio-platforms.js?v=2";
import {
  allocationClass,
  calculateAllocation,
} from "./portfolio-allocation.js?v=1";
import { valuePortfolio, snapshotDate } from "./portfolio-snapshot.js?v=7";
import { researchTarget, researchHref } from "./asset-identity.js?v=7";
import { CRYPTO_RESEARCH } from "./crypto-research-map.js?v=2";
import { authClient as db, signInWithGoogle } from "./auth.js?v=1";
import { setupHeaderWidgets } from "./header-widgets.js?v=3";
import { sortAssetsByValue } from "./portfolio-sort.js?v=1";
import {
  movePlatform,
  normalizePlatformOrder,
  orderPlatformGroups,
} from "./platform-order.js?v=1";
import { applyPageTranslations } from "./page-i18n.js?v=1";
import {
  buildMonthlyPortfolioHistory,
  formatPortfolioAxisKrw,
  formatPortfolioKrw,
} from "./portfolio-history.js?v=3";
import { calculatePortfolioTotals } from "./portfolio-totals.js?v=1";
import {
  cashBalances,
  cashValueKrw,
  formatCashBalances,
} from "./cash-balances.js?v=1";
const $ = (id) => document.getElementById(id);
function researchName(a, label) {
  const href = researchHref(researchTarget(a, CRYPTO_RESEARCH));
  return href
    ? `<a class="asset-research-link" href="${escapeHtml(href)}" title="종목 분석 · 투자 셋업">${label} ↗</a>`
    : label;
}

let undo = null;
let snapshotSaveError = "",
  historyReadError = "",
  fxValid = false;
let assetEditOriginal = null,
  cryptoEditOriginal = null,
  formOwner = null,
  cryptoFormOwner = null;
const repository = createPortfolioRepository(db),
  market = createPortfolioMarket(db);
const controller = createPortfolioController({
  repository,
  market,
  onState: (data) => {
    ({
      assets,
      cryptoEntries,
      platformBalances,
      cryptoTotalSource,
      prices,
      cryptoPrices,
      priceErrors,
      cryptoPriceErrors,
      fx,
      fxValid,
    } = data);
    if (cryptoTotalSource === "details" && !cryptoEntries.length)
      cryptoTotalSource = "assets";
    render();
  },
  onHistory: (rows) => {
    historyReadError = "";
    window.portfolioSnapshots = rows;
    renderHistory(
      document.querySelector("#historyTabs .active")?.dataset.period || "day",
    );
    renderMonthlyHistory();
  },
  onError: (e, kind) => {
    if (kind === "history") {
      historyReadError =
        "기록 조회 실패 — 마지막으로 확인한 기록을 유지합니다.";
      loadSnapshotStatus();
    } else status("totalMeta", `${c("loadFailed")}: ${e.message}`, true);
  },
  onSnapshotError: (message) => {
    snapshotSaveError = message;
    loadSnapshotStatus();
  },
  onReset: () => {
    undo?.reset();
    assets = [];
    cryptoEntries = [];
    platformBalances = {};
    prices = {};
    cryptoPrices = {};
    priceErrors = new Set();
    cryptoPriceErrors = new Set();
    fxValid = false;
    window.portfolioSnapshots = [];
    snapshotSaveError = "";
    historyReadError = "";
    filter = "all";
    cryptoLocationFilter = "all";
    assetEditOriginal = null;
    cryptoEditOriginal = null;
    formOwner = null;
    cryptoFormOwner = null;
    classChart?.destroy();
    classChart = null;
    historyChart?.destroy();
    historyChart = null;
    for (const id of [
      "assetModal",
      "cryptoEntryModal",
      "platformBalanceModal",
      "platformActionModal",
    ])
      modal(id, false);
    render();
    renderHistory("day");
    renderMonthlyHistory();
  },
});
let session = null,
  assets = [],
  prices = {},
  priceErrors = new Set(),
  fx = 1380,
  filter = "all",
  valueSort = null,
  classChart,
  historyChart;
let cryptoEntries = [],
  cryptoPrices = {},
  cryptoPriceErrors = new Set(),
  cryptoTotalSource = "assets",
  cryptoLocationFilter = "all";
let platformAction = null,
  platformSaving = false,
  platformBalances = {},
  platformOrder = [],
  balanceEditing = null,
  balanceSaving = false;
let cryptoSaving = false,
  assetSaving = false,
  addAssetType = "";
let searchTimer = null,
  searchResults = [],
  selectedSearchAsset = null,
  editingAssetId = null;
let cryptoSearchTimer = null,
  cryptoSearchResults = [],
  selectedCryptoAsset = null,
  editingCryptoEntryId = null;
let lang =
    localStorage.getItem("fundingDashboardLanguage") === "en" ? "en" : "ko",
  headerWidgets = null;
const c = (key) => COPY[lang][key] || COPY.ko[key] || key;
const classLabel = (key) =>
  CLASS_LABELS[lang][key] || CLASS_LABELS.ko[key] || key;
const won = new Intl.NumberFormat("ko-KR", {
  style: "currency",
  currency: "KRW",
  maximumFractionDigits: 0,
});
const usdDisplay = (v) => Math.trunc(Number(v)).toLocaleString("en-US");
const detailSort = new Map();
const inputNumber = (v) => Number(String(v ?? "").replaceAll(",", ""));
function formatNumberInputs(root = document) {
  root
    .querySelectorAll("input[type=number],input[data-number]")
    .forEach((el) => {
      el.dataset.number = "true";
      el.type = "text";
      el.inputMode = "decimal";
      const [whole, ...decimal] = el.value.replaceAll(",", "").split(".");
      el.value =
        whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
        (decimal.length ? "." + decimal.join("") : "");
    });
}
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.matches("input[data-number]")) return;
  const pos = el.selectionStart,
    tail = el.value.slice(pos).replaceAll(",", "").length;
  const raw = el.value.replaceAll(",", "");
  const [whole, ...decimal] = raw.split(".");
  el.value =
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (decimal.length ? "." + decimal.join("") : "");
  let caret = el.value.length,
    n = tail;
  while (caret > 0 && n > 0) {
    caret--;
    if (el.value[caret] !== ",") n--;
  }
  el.setSelectionRange(caret, caret);
});
const num = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 4 });
const modal = (id, on) => {
  if (on) formatNumberInputs($(id));
  $(id).classList.toggle("open", on);
};
const status = (id, msg, error = false) => {
  const el = $(id);
  el.textContent = msg;
  el.style.color = error ? "var(--bad)" : "";
};

async function init() {
  undo = createPortfolioUndo({
    root: $("portfolioUndo"),
    repository,
    scope: controller.scope,
    getRevision: () => controller.state?.revision,
    onRestore: loadPortfolio,
    getLang: () => lang,
  });
  bind();
  headerWidgets = setupHeaderWidgets({
    onLanguageChange: (next) => {
      lang = next;
      applyPageTranslations(COPY, lang);
      undo?.render();
      renderSession();
      if (session) {
        render();
        renderHistory(
          document.querySelector("#historyTabs .active")?.dataset.period ||
            "day",
        );
        renderMonthlyHistory();
      }
    },
  });
  const accept = (next) => {
    session = next;
    platformOrder = loadPlatformOrder(next?.user?.id);
    const changed = controller.setUser(next?.user?.id || null);
    renderSession();
    if (changed && session) queueMicrotask(loadPortfolio);
  };
  let authSeen = false;
  db.auth.onAuthStateChange((_event, next) => {
    authSeen = true;
    accept(next);
  });
  const { data } = await db.auth.getSession();
  if (!authSeen) accept(data.session);
}
function platformOrderKey(userId) {
  return userId ? `fundingDashboardPlatformOrder:${userId}` : "";
}
function loadPlatformOrder(userId) {
  const key = platformOrderKey(userId);
  if (!key) return [];
  try {
    return normalizePlatformOrder(
      JSON.parse(localStorage.getItem(key) || "[]"),
    );
  } catch {
    return [];
  }
}
function savePlatformOrder(order) {
  platformOrder = normalizePlatformOrder(order);
  const key = platformOrderKey(session?.user?.id);
  if (key) localStorage.setItem(key, JSON.stringify(platformOrder));
}
function bind() {
  $("loginButton").onclick = () => modal("portfolioAuthModal", true);
  $("signupButton").onclick = () =>
    session ? logout() : modal("portfolioAuthModal", true);
  $("gateLogin").onclick = () => modal("portfolioAuthModal", true);
  document
    .querySelectorAll("[data-close]")
    .forEach((b) => (b.onclick = () => modal(b.dataset.close, false)));
  $("portfolioAuthForm").onsubmit = (e) => {
    e.preventDefault();
    authenticate(false);
  };
  $("portfolioSignupSubmit").onclick = () => authenticate(true);
  $("portfolioGoogleAuth").onclick = authenticateWithGoogle;
  $("addAsset").onclick = () => openAssetModal();
  $("addAssetFromHoldings").onclick = () => openAssetModal();
  $("addCryptoEntry").onclick = () => openCryptoEntryModal();
  $("assetType").onchange = chooseAssetType;
  $("assetBudgetAmount").oninput = renderBudgetEstimate;
  $("assetBudgetRefresh").onclick = loadBudgetQuote;
  $("assetBudgetApply").onclick = () => {
    const quantity = currentBudgetQuantity();
    if (quantity == null) {
      renderBudgetEstimate();
      return;
    }
    $("assetQuantity").value = String(quantity);
    formatNumberInputs($("assetModal"));
    $("assetQuantity").focus();
  };
  $("assetQuery").oninput = () => {
    selectedSearchAsset = null;
    resetBudgetQuote();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderSearch, 250);
  };
  $("cryptoAssetQuery").oninput = () => {
    clearTimeout(cryptoSearchTimer);
    cryptoSearchTimer = setTimeout(renderCryptoSearch, 250);
  };
  $("confirmPlatformAction").onclick = savePlatformAction;
  $("savePlatformBalance").onclick = savePlatformBalance;
  $("balanceMode").onchange = updateBalanceMode;
  $("saveAsset").onclick = saveAsset;
  $("refreshPortfolio").onclick = refresh;
  $("saveCryptoEntry").onclick = saveCryptoEntry;
  for (const [ids, buttonId, save] of [
    [["assetQuantity", "assetCashKrw", "assetCashUsd"], "saveAsset", saveAsset],
    [["balanceAmount"], "savePlatformBalance", savePlatformBalance],
    [["cryptoQuantity"], "saveCryptoEntry", saveCryptoEntry],
  ]) {
    let enterSaving = false;
    ids.forEach((id) =>
      $(id).addEventListener("keydown", async (event) => {
        if (event.key !== "Enter" || event.isComposing || event.keyCode === 229)
          return;
        event.preventDefault();
        const button = $(buttonId);
        if (
          event.repeat ||
          enterSaving ||
          button.disabled ||
          !event.target.closest(".modal-backdrop.open")
        )
          return;
        enterSaving = true;
        button.disabled = true;
        try {
          await save();
        } finally {
          enterSaving = false;
          button.disabled = false;
        }
      }),
    );
  }

  $("cryptoTotalSource").onclick = (e) => {
    const b = e.target.closest("[data-crypto-source]");
    if (b) setCryptoTotalSource(b.dataset.cryptoSource);
  };
  $("cryptoLocationFilter").onclick = (e) => {
    const b = e.target.closest("[data-location-filter]");
    if (!b) return;
    cryptoLocationFilter = b.dataset.locationFilter;
    renderCryptoPortfolio();
  };
  $("classFilter").onclick = (e) => {
    const b = e.target.closest("[data-class]");
    if (!b) return;
    filter = b.dataset.class;
    document
      .querySelectorAll("#classFilter .chip")
      .forEach((x) => x.classList.toggle("active", x === b));
    renderAssets();
  };
  $("assetValueSort").onclick = () => {
    valueSort = valueSort === "desc" ? "asc" : "desc";
    renderAssets();
  };
  $("historyTabs").onclick = (e) => {
    const b = e.target.closest("[data-period]");
    if (!b) return;
    document
      .querySelectorAll("#historyTabs .chip")
      .forEach((x) => x.classList.toggle("active", x === b));
    renderHistory(b.dataset.period);
  };
}
async function authenticate(signup) {
  const email = $("portfolioEmail").value.trim(),
    password = $("portfolioPassword").value;
  status("portfolioAuthStatus", c("processing"));
  const { error } = signup
    ? await db.auth.signUp({ email, password })
    : await db.auth.signInWithPassword({ email, password });
  if (error) return status("portfolioAuthStatus", error.message, true);
  status("portfolioAuthStatus", signup ? c("confirmEmail") : c("signedIn"));
  if (!signup) modal("portfolioAuthModal", false);
}
async function authenticateWithGoogle() {
  status("portfolioAuthStatus", c("googlePending"));
  const { error } = await signInWithGoogle("/Funding-dashboard/my-assets.html");
  if (error) status("portfolioAuthStatus", error.message, true);
}
async function logout() {
  const { error } = await db.auth.signOut();
  if (error) status("totalMeta", error.message, true);
}
function renderSession() {
  const logged = Boolean(session);
  $("portfolioGate").hidden = logged;
  $("portfolioApp").hidden = !logged;
  $("addAsset").disabled = !logged;
  $("loginButton").textContent = logged ? session.user.email : c("login");
  $("signupButton").textContent = logged ? c("logout") : c("signup");
}
async function loadPortfolio() {
  if (session) $("totalMeta").textContent = c("refreshing");
  return Promise.all([controller.reload(), undo?.load()]);
}
async function refresh() {
  return loadPortfolio();
}
async function quote(a) {
  return (await market.quote(a)).price;
}
function valueKrw(a) {
  if (a.asset_class === "cash") return cashValueKrw(a, fx);
  const p = prices[a.id] ?? (Number(a.manual_price) || 0);
  return Number(a.quantity) * p * (a.currency === "USD" ? fx : 1);
}
function cryptoValueKrw(entry) {
  const p = cryptoPrices[entry.id] ?? 0;
  return Number(entry.quantity) * p * (entry.currency === "USD" ? fx : 1);
}
function cashBalanceCell(asset) {
  const balances = formatCashBalances(asset, lang === "en" ? "en-US" : "ko-KR");
  balances.usd = "$" + usdDisplay(cashBalances(asset).usd);
  return `<div class="cash-balance-stack"><strong>${escapeHtml(balances.krw)}</strong><span>${escapeHtml(balances.usd)}</span></div>`;
}
function assetQuantityCell(asset) {
  return asset.asset_class === "cash"
    ? cashBalanceCell(asset)
    : num.format(asset.quantity);
}
function assetPriceCell(asset, price, failed) {
  if (asset.asset_class === "cash")
    return `<span class="cash-rate">USD/KRW ${num.format(fx)}</span>`;
  return price == null
    ? c("loading")
    : failed
      ? c("failed")
      : asset.currency === "USD"
        ? "$" + usdDisplay(price)
        : "₩" + num.format(price);
}
function includedAssets() {
  return assets.filter((asset) => !asset.excluded_from_total);
}
function balanceInputs() {
  return {
    assets,
    cryptoEntries,
    cryptoTotalSource,
    fx: fxValid ? fx : NaN,
    assetValue: (a) => (priceErrors.has(a.id) ? NaN : valueKrw(a)),
    cryptoValue: (a) => (cryptoPriceErrors.has(a.id) ? NaN : cryptoValueKrw(a)),
  };
}
function effectiveHoldings() {
  return effectivePortfolio({
    ...balanceInputs(),
    platformBalances:
      controller.state?.platformBalancesById ?? platformBalances,
  });
}
function safePortfolioTotal() {
  try {
    return portfolioTotals().total;
  } catch {
    return 0;
  }
}
function autoBalanceInfo(name, b) {
  try {
    return autoCashBreakdown(balanceInputs(), name, b);
  } catch (error) {
    return { error: error.message };
  }
}
function portfolioTotals() {
  return calculatePortfolioTotals({
    ...effectiveHoldings(),
    cryptoTotalSource,
    assetValue: valueKrw,
    cryptoValue: cryptoValueKrw,
  });
}
function render() {
  renderAssets();
  renderCryptoPortfolio();
  renderSummary();
}
function renderSummary() {
  try {
    renderSummaryValues();
  } catch (error) {
    $("totalValue").textContent = "—";
    $("totalMeta").textContent = error.message;
    $("classBreakdown").textContent =
      "총잔액과 세부 내역을 확인하면 비율 계산이 재개돼.";
    $("stableSummary").textContent = "";
    classChart?.destroy();
    classChart = null;
  }
}
function renderSummaryValues() {
  const required = portfolioQuoteInputs({
    assets,
    cryptoEntries,
    cryptoTotalSource,
    platformBalances:
      controller.state?.platformBalancesById ?? platformBalances,
  });
  if (
    !fxValid ||
    required.assets.some((a) => priceErrors.has(a.id)) ||
    required.cryptoEntries.some((a) => cryptoPriceErrors.has(a.id))
  )
    throw Error(
      lang === "en"
        ? "Prices are incomplete. Last available detail prices are retained; total and allocation are paused."
        : "시세·환율 확인이 불완전해 총액·비중 계산을 보류했어. 세부 항목은 마지막 확인 가격을 유지해.",
    );
  const allocationLabel = (key) =>
    key === "cash" ? "Cash + Stable" : classLabel(key);
  const effectiveAssets = effectiveHoldings().assets,
    countedAssets = effectiveAssets.filter((a) => !a.excluded_from_total),
    totals = portfolioTotals(),
    total = totals.total,
    excludedCount = effectiveAssets.length - countedAssets.length,
    timeLocale = lang === "en" ? "en-US" : "ko-KR",
    failureCount = priceErrors.size + cryptoPriceErrors.size;
  $("totalValue").textContent = won.format(total);
  $("totalMeta").textContent =
    `USD/KRW ${num.format(fx)} · ${new Date().toLocaleTimeString(timeLocale, { hour: "2-digit", minute: "2-digit" })} ${c("asOf")} · ${c("currentSource")}: ${cryptoTotalSource === "details" ? c("detailCryptoTotal") : c("existingCryptoTotal")}${excludedCount ? ` · ${excludedCount}${c("excludedCount")}` : ""}${failureCount ? ` · ${failureCount}${c("priceFailures")}` : ""}`;
  headerWidgets?.setUpdatedAt(new Date());
  const allocation = calculateAllocation({
    ...effectiveHoldings(),
    cryptoTotalSource,
    assetValue: valueKrw,
    cryptoValue: cryptoValueKrw,
    fx,
  });
  const allGroups = Object.entries(allocation.groups).map(([key, value]) => ({
      key,
      value,
    })),
    classificationTotal = allGroups.reduce(
      (sum, group) => sum + group.value,
      0,
    );
  $("classBreakdown").innerHTML = allGroups
    .map(
      (group) =>
        `<div class="asset-class-item"><span class="asset-class-dot" style="background:${COLORS[group.key]}"></span><span class="asset-class-name">${allocationLabel(group.key)}</span><span class="asset-class-values"><span class="asset-class-value">${won.format(group.value)}</span><span class="asset-class-ratio">${classificationTotal ? ((group.value / classificationTotal) * 100).toFixed(1) : "0.0"}%</span></span></div>`,
    )
    .join("");
  const stableTotal = allocation.stable;
  $("stableSummary").innerHTML =
    `<div class="asset-class-item"><span class="asset-class-dot" style="background:${COLORS.cash}"></span><span class="asset-class-name">Stable (Cash)</span><span class="asset-class-values"><span class="asset-class-value">${won.format(stableTotal)}</span><span class="asset-class-ratio">${classificationTotal ? ((stableTotal / classificationTotal) * 100).toFixed(1) : "0.0"}%</span></span></div>`;
  const groups = allGroups.filter((x) => x.value > 0);
  const percentLabels = {
    id: "percentLabels",
    afterDatasetsDraw(chart) {
      const data = chart.data.datasets[0].data.map(Number),
        sum = data.reduce((a, b) => a + b, 0),
        meta = chart.getDatasetMeta(0),
        ctx = chart.ctx;
      if (!sum) return;
      ctx.save();
      ctx.fillStyle = "#f4fff9";
      ctx.strokeStyle = "rgba(4,15,10,.82)";
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      meta.data.forEach((arc, index) => {
        const ratio = data[index] / sum;
        if (ratio < 0.035) return;
        const point = arc.tooltipPosition(),
          name = chart.data.labels[index],
          percent = `${(ratio * 100).toFixed(1)}%`;
        ctx.font = "700 11px Inter, Pretendard, sans-serif";
        ctx.strokeText(name, point.x, point.y - 7);
        ctx.fillText(name, point.x, point.y - 7);
        ctx.font = "800 12px Inter, Pretendard, sans-serif";
        ctx.strokeText(percent, point.x, point.y + 7);
        ctx.fillText(percent, point.x, point.y + 7);
      });
      ctx.restore();
    },
  };
  classChart?.destroy();
  classChart = new Chart($("classChart"), {
    type: "doughnut",
    data: {
      labels: groups.map((x) => allocationLabel(x.key)),
      datasets: [
        {
          data: groups.map((x) => x.value),
          backgroundColor: groups.map((x) => COLORS[x.key]),
          borderWidth: 0,
        },
      ],
    },
    plugins: [percentLabels],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            color: "#dce8df",
            font: { size: 12, weight: "700" },
            generateLabels(chart) {
              const data = chart.data.datasets[0].data.map(Number),
                sum = data.reduce((a, b) => a + b, 0),
                meta = chart.getDatasetMeta(0);
              return chart.data.labels.map((text, index) => {
                const style = meta.controller.getStyle(index);
                return {
                  text: `${text} ${sum ? ((data[index] / sum) * 100).toFixed(1) : "0.0"}%`,
                  fillStyle: style.backgroundColor,
                  strokeStyle: style.borderColor,
                  lineWidth: style.borderWidth,
                  fontColor: "#dce8df",
                  color: "#dce8df",
                  hidden: !chart.getDataVisibility(index),
                  index,
                };
              });
            },
          },
        },
      },
      cutout: "67%",
    },
  });
}
function renderCryptoPortfolio() {
  const total = cryptoEntries.reduce((sum, e) => sum + cryptoValueKrw(e), 0),
    locations = [...new Set(cryptoEntries.map((entry) => entry.location))].sort(
      (a, b) => a.localeCompare(b, lang === "en" ? "en" : "ko"),
    );
  if (
    cryptoLocationFilter !== "all" &&
    !locations.includes(cryptoLocationFilter)
  )
    cryptoLocationFilter = "all";
  const sourceButtons = [...document.querySelectorAll("[data-crypto-source]")];
  sourceButtons.forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.cryptoSource === cryptoTotalSource,
    );
    button.disabled =
      button.dataset.cryptoSource === "details" && !cryptoEntries.length;
  });
  $("cryptoPortfolioMeta").textContent =
    `${cryptoEntries.length}${c("cryptoEntriesCount")} · ${won.format(total)} · ${cryptoTotalSource === "details" ? c("detailSourceActive") : c("assetSourceActive")}`;
  const locationGroups = locations.map((location) => ({
    location,
    value: cryptoEntries
      .filter((entry) => entry.location === location)
      .reduce((sum, entry) => sum + cryptoValueKrw(entry), 0),
  }));
  $("cryptoLocationSummary").innerHTML = locationGroups
    .map(
      (group) =>
        `<div class="crypto-location-card"><span class="location-tag">${escapeHtml(group.location)}</span><strong>${won.format(group.value)}</strong><span>${total ? ((group.value / total) * 100).toFixed(1) : "0.0"}%</span></div>`,
    )
    .join("");
  $("cryptoLocationFilter").innerHTML = cryptoEntries.length
    ? [
        `<button class="chip ${cryptoLocationFilter === "all" ? "active" : ""}" type="button" data-location-filter="all">${c("all")}</button>`,
        ...locations.map(
          (location) =>
            `<button class="chip ${cryptoLocationFilter === location ? "active" : ""}" type="button" data-location-filter="${escapeHtml(location)}">${escapeHtml(location)}</button>`,
        ),
      ].join("")
    : "";
  const entries =
    cryptoLocationFilter === "all"
      ? cryptoEntries
      : cryptoEntries.filter(
          (entry) => entry.location === cryptoLocationFilter,
        );
  $("cryptoEntryRows").innerHTML = entries.length
    ? sortAssetsByValue(entries, "desc", cryptoValueKrw)
        .map((entry) => {
          const p = cryptoPrices[entry.id],
            failed = cryptoPriceErrors.has(entry.id),
            value = cryptoValueKrw(entry);
          return `<tr><td><span class="location-tag">${escapeHtml(entry.location)}</span></td><td><div class="asset-main">${researchName(entry, escapeHtml(entry.name))}</div><div class="asset-sub">${escapeHtml(entry.symbol)}</div></td><td>${num.format(entry.quantity)}</td><td class="${p == null ? "price-loading" : failed ? "price-error" : ""}">${failed ? c("failed") : p == null ? c("loading") : entry.currency === "USD" ? "$" + usdDisplay(p) : "₩" + num.format(p)}</td><td class="asset-value">${won.format(value)}</td><td>${(() => {
            const name = String(entry.location || "").trim(),
              b = platformBalances[name];
            if (b?.enabled && balanceMode(b) === "auto_cash") {
              const info = autoBalanceInfo(name, b);
              return info.error || !info.parts.some((p) => p.id === entry.id)
                ? "—"
                : `${(info.total ? (value / info.total) * 100 : 0).toFixed(2)}%`;
            }
            return b?.enabled
              ? "참고용"
              : (total ? (value / total) * 100 : 0).toFixed(2) + "%";
          })()}</td><td><div class="asset-actions"><button class="asset-edit" data-crypto-edit="${entry.id}">${c("edit")}</button><button class="asset-delete" data-crypto-delete="${entry.id}">${c("delete")}</button></div></td></tr>`;
        })
        .join("")
    : `<tr><td colspan="7" class="empty-assets">${c("emptyCrypto")}</td></tr>`;
  document
    .querySelectorAll("[data-crypto-edit]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          openCryptoEntryModal(
            cryptoEntries.find(
              (entry) => String(entry.id) === button.dataset.cryptoEdit,
            ),
          )),
    );
  document
    .querySelectorAll("[data-crypto-delete]")
    .forEach(
      (button) =>
        (button.onclick = () => deleteCryptoEntry(button.dataset.cryptoDelete)),
    );
}
async function setCryptoTotalSource(source) {
  const next = source === "details" ? "details" : "assets",
    owner = controller.scope.capture(),
    revision = controller.state?.revision;
  if (!owner.current() || next === cryptoTotalSource) return;
  if (next === "details" && !cryptoEntries.length) {
    $("cryptoPortfolioMeta").textContent = c("detailSourceEmpty");
    return;
  }
  controller.scope.invalidate();
  const buttons = [...document.querySelectorAll("[data-crypto-source]")];
  buttons.forEach((b) => (b.disabled = true));
  try {
    await repository.settings(owner.user, revision, {
      crypto_total_source: next,
    });
    if (owner.current()) await loadPortfolio();
  } catch (e) {
    if (owner.current()) status("cryptoPortfolioMeta", e.message, true);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}
function renderAssets() {
  const platformWeights = new Map(),
    platformWeightValues = new Map();
  try {
    const effective = effectiveHoldings(),
      valueInputs = {
        cryptoTotalSource,
        assetValue: valueKrw,
        cryptoValue: cryptoValueKrw,
      };
    const total = calculatePortfolioTotals({
      ...effective,
      ...valueInputs,
    }).total;
    for (const name of new Set(assets.map(platformName))) {
      const value = calculatePortfolioTotals({
        ...valueInputs,
        assets: effective.assets.filter((a) => platformName(a) === name),
        cryptoEntries: effective.cryptoEntries.filter(
          (e) => String(e.location || "").trim() === name,
        ),
      }).total;
      platformWeights.set(
        name,
        `${(total > 0 ? (value / total) * 100 : 0).toFixed(0)}%`,
      );
      platformWeightValues.set(name, total > 0 ? value / total : 0);
    }
  } catch {
    /* Unknown portfolio value must not be presented as a zero weight. */
  }

  const filtered =
      filter === "all"
        ? assets
        : assets.filter((a) =>
            platformBalances[platformName(a)]?.enabled &&
            balanceMode(platformBalances[platformName(a)]) === "auto_cash"
              ? filter === "cash" || allocationClass(a) === filter
              : (platformBalances[platformName(a)]?.enabled
                  ? platformBalances[platformName(a)].asset_class
                  : allocationClass(a)) === filter,
          ),
    list = sortAssetsByValue(filtered, valueSort, valueKrw),
    classificationTotal = safePortfolioTotal();
  const sortButton = $("assetValueSort"),
    sortIcon = sortButton.querySelector(".table-sort-icon");
  sortIcon.textContent =
    valueSort === "asc" ? "↑" : valueSort === "desc" ? "↓" : "↕";
  sortButton.setAttribute(
    "aria-label",
    valueSort === "desc" ? c("sortAsc") : c("sortDesc"),
  );
  sortButton.classList.toggle("active", Boolean(valueSort));
  const row = (a, auto = false, breakdown = null) => {
    const p = prices[a.id],
      failed = priceErrors.has(a.id),
      v = valueKrw(a),
      nickname = String(a.asset_label || "").trim(),
      excluded = Boolean(a.excluded_from_total),
      sourceExcluded =
        cryptoTotalSource === "details" && a.asset_class === "crypto",
      rowClasses = [
        `asset-row-${allocationClass(a)}`,
        excluded ? "asset-row-excluded" : "",
        sourceExcluded ? "asset-row-source-excluded" : "",
      ]
        .filter(Boolean)
        .join(" "),
      safeName = escapeHtml(
        a.asset_class === "cash" ? c("cashAccount") : a.name,
      ),
      weight = platformBalances[platformName(a)]?.enabled
        ? balanceMode(platformBalances[platformName(a)]) === "auto_cash"
          ? breakdown?.error || !breakdown?.parts.some((p) => p.id === a.id)
            ? "—"
            : `${(breakdown.total ? (v / breakdown.total) * 100 : 0).toFixed(2)}%`
          : "참고용"
        : sourceExcluded
          ? "—"
          : `${(classificationTotal ? (v / classificationTotal) * 100 : 0).toFixed(2)}%`,
      priceClass =
        a.asset_class === "cash"
          ? ""
          : p == null
            ? "price-loading"
            : failed
              ? "price-error"
              : "";
    return `<tr class="${rowClasses}"><td><div class="asset-main">${researchName(a, safeName)}${nickname ? `<span class="asset-nickname">${escapeHtml(nickname)}</span>` : ""}</div><div class="asset-sub">${a.asset_class === "cash" ? escapeHtml(c("mixedCash")) : escapeHtml(a.symbol)}</div></td><td><span class="pill asset-class-pill">${classLabel(auto && isCash(a) ? "cash" : allocationClass(a))}</span></td><td>${assetQuantityCell(a)}</td><td class="${priceClass}">${assetPriceCell(a, p, failed)}</td><td class="asset-value">${won.format(v)}</td><td>${weight}${excluded ? `<div class="excluded-label">${c("excluded")}</div>` : ""}${sourceExcluded ? `<div class="excluded-label">${c("sourceExcluded")}</div>` : ""}</td><td><label class="exclude-toggle" title="${c("excludeTitle")}"><input class="exclude-checkbox" data-excluded="${a.id}" type="checkbox" aria-label="${safeName} ${c("excludeTotal")}" ${excluded ? "checked" : ""}></label></td><td><div class="asset-actions"><button class="asset-edit" data-edit="${a.id}">${c("edit")}</button><button class="asset-delete" data-delete="${a.id}">${c("delete")}</button></div></td></tr>`;
  };
  const groupValue = (g) => {
    const b = platformBalances[g.name];
    return b?.enabled
      ? b.amount * (b.currency === "USD" ? fx : 1)
      : platformTotals(
          assets.filter((a) => platformName(a) === g.name),
          valueKrw,
          cryptoTotalSource,
        ).value;
  };
  const completePlatformOrder = orderPlatformGroups(
    groupPlatformAssets(assets),
    platformWeightValues,
    platformOrder,
  ).map((group) => group.name);
  let groups = orderPlatformGroups(
    groupPlatformAssets(list),
    platformWeightValues,
    valueSort ? [] : platformOrder,
  );
  if (valueSort)
    groups.sort(
      (a, b) =>
        (valueSort === "asc" ? 1 : -1) * (groupValue(a) - groupValue(b)),
    );
  $("assetRows").innerHTML = groups.length
    ? groups
        .map((group, index) => {
          const all = assets.filter((a) => platformName(a) === group.name),
            detailTotals = platformTotals(all, valueKrw, cryptoTotalSource),
            b = platformBalances[group.name],
            manual = b?.enabled === true;
          const auto = manual && balanceMode(b) === "auto_cash",
            autoInfo = auto ? autoBalanceInfo(group.name, b) : null;
          const manualValue = manual
            ? b.amount * (b.currency === "USD" ? fx : 1)
            : 0;
          const totals = manual
            ? {
                value: manualValue,
                included: b.excluded_from_total ? 0 : manualValue,
              }
            : detailTotals;
          const usdTotals = manual
            ? b.currency === "USD"
              ? {
                  value: b.amount,
                  included: b.excluded_from_total ? 0 : b.amount,
                }
              : null
            : platformUsdTotals(
                all,
                (a) => prices[a.id] ?? (Number(a.manual_price) || 0),
                cryptoTotalSource,
              );
          const usdText = (value) => ` (USD ${usdDisplay(value)})`;
          const order = detailSort.get(group.name),
            metric = (a) =>
              order?.key === "quantity"
                ? a.asset_class === "cash"
                  ? null
                  : Number(a.quantity)
                : order?.key === "currentPrice"
                  ? a.asset_class === "cash" || priceErrors.has(a.id)
                    ? null
                    : (prices[a.id] ?? null) * (a.currency === "USD" ? fx : 1)
                  : priceErrors.has(a.id)
                    ? null
                    : valueKrw(a);
          const sortedDetails = [...group.assets];
          if (order)
            sortedDetails.sort((a, b) => {
              const x = metric(a),
                y = metric(b);
              return x == null
                ? y == null
                  ? 0
                  : 1
                : y == null
                  ? -1
                  : (order.dir === "asc" ? 1 : -1) * (x - y);
            });
          const heads = [
            "asset",
            "assetClass",
            "quantity",
            "currentPrice",
            "valuation",
            "weight",
            "excludeTotal",
          ];
          return `<section class="platform-card" data-platform-index="${index}" data-platform-name="${escapeHtml(group.name)}"><header class="platform-head"><div><h4><button class="platform-drag-handle" type="button" data-platform-drag="${escapeHtml(group.name)}" aria-label="${escapeHtml(group.name)} ${lang === "en" ? "drag to reorder" : "순서 변경"}" title="${lang === "en" ? "Drag to reorder (arrow keys also work)" : "드래그로 순서 변경 (방향키도 가능)"}">⠿</button>${escapeHtml(group.name || c("unassigned"))} <span class="platform-weight">${platformWeights.get(group.name) ?? "—"}</span></h4><div class="platform-values"><label class="platform-currency">Currency <select aria-label="플랫폼 통화" data-platform-currency="${index}">${["USD", "KRW"].map((cur) => `<option value="${cur}" ${cur === (b?.currency || (platformUsdTotals(all, (a) => prices[a.id] ?? 0) ? "USD" : "KRW")) ? "selected" : ""}>${cur}</option>`).join("")}</select></label><span>${auto ? "보유 평가액 (총잔액)" : manual ? (lang === "en" ? "Manual balance" : "수동 잔액") : c("platformValue")} <strong>${won.format(totals.value)}${usdTotals ? usdText(usdTotals.value) : ""}</strong></span>${auto ? `<span class="platform-cash-balance">잔액 · Cash(Stable) <strong>${autoInfo.error ? "계산 보류" : b.currency === "USD" ? `USD ${usdDisplay(autoInfo.cash / fx)}` : `KRW ${Math.round(autoInfo.cash).toLocaleString("en-US")}`}</strong></span>` : ""}${totals.included !== totals.value ? `<span>${c("platformIncluded")} <strong>${won.format(totals.included)}${usdTotals ? usdText(usdTotals.included) : ""}</strong></span>` : ""}</div>${auto ? (autoInfo.error ? `<p class="platform-help">${escapeHtml(autoInfo.error)}</p>` : "") : manual ? `<p class="platform-help">${classLabel(b.asset_class)} · ${lang === "en" ? "Detail sum (reference)" : "하위 자산 합계 (참고용)"} ${won.format(detailTotals.value)}<br>${lang === "en" ? "Manual balance replaces detail values, Stable amounts and exclusions. Matching coin-wallet details are not added again." : "아래 내역의 평가액·Stable·총액 제외 대신 수동 설정을 반영해. 같은 이름의 코인 포트폴리오도 중복 합산하지 않아."}</p>` : ""}<label class="platform-balance-toggle"><input type="checkbox" data-balance-toggle="${index}" ${manual ? "checked" : ""}> ${lang === "en" ? "Use manual balance" : "수동 잔액 사용"}</label></div><div class="section-actions platform-actions"><button class="chip" data-balance-edit="${index}">${lang === "en" ? "Edit balance" : "잔액 수정"}</button><button class="chip" data-platform-rename="${index}">${c("renamePlatform")}</button><button class="chip platform-danger" data-platform-delete="${index}">${c("deletePlatform")}</button><button class="chip" data-platform-add="${index}">${c("addAsset")}</button></div></header><div class="table-wrap"><table><thead><tr>${heads.map((key) => `<th>${["valuation", "currentPrice", "quantity"].includes(key) ? `<button class="table-sort" data-detail-sort="${index}" data-sort-key="${key}">${c(key)} ${order?.key === key ? (order.dir === "asc" ? "↑" : "↓") : "↕"}</button>` : key === "weight" && auto ? "플랫폼 내 비중" : c(key)}</th>`).join("")}<th></th></tr></thead><tbody>${auto ? `<tr class="asset-row-cash auto-cash-row"><td><strong>Cash (Stable)</strong></td><td><span class="pill">Cash</span></td><td>—</td><td>—</td><td class="asset-value">${autoInfo.error ? "계산 보류" : won.format(autoInfo.cash) + (b.currency === "USD" ? usdText(autoInfo.cash / fx) : "")}</td><td class="asset-weight">${autoInfo.error ? "—" : `${(autoInfo.total ? (autoInfo.cash / autoInfo.total) * 100 : 0).toFixed(2)}%`}</td><td colspan="2">${autoInfo.error ? escapeHtml(autoInfo.error) : ""}</td></tr>` : ""}${sortedDetails.map((a) => row(a, auto, autoInfo)).join("")}</tbody></table></div></section>`;
        })
        .join("")
    : `<p class="empty-assets">${c("emptyAssets")}</p>`;
  formatNumberInputs($("assetRows"));
  bindPlatformOrdering(groups, completePlatformOrder);
  document.querySelectorAll("[data-detail-sort]").forEach(
    (button) =>
      (button.onclick = () => {
        const name = groups[Number(button.dataset.detailSort)].name,
          key = button.dataset.sortKey,
          old = detailSort.get(name);
        detailSort.set(name, {
          key,
          dir: old?.key === key && old.dir === "desc" ? "asc" : "desc",
        });
        renderAssets();
      }),
  );
  document
    .querySelectorAll("[data-balance-edit]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openPlatformBalance(groups[Number(b.dataset.balanceEdit)].name)),
    );
  document.querySelectorAll("[data-platform-currency]").forEach(
    (input) =>
      (input.onchange = () => {
        const name = groups[Number(input.dataset.platformCurrency)].name,
          currency = input.value;
        renderAssets();
        openPlatformBalance(name, undefined, currency);
      }),
  );
  document
    .querySelectorAll("[data-balance-toggle]")
    .forEach(
      (b) =>
        (b.onchange = () =>
          togglePlatformBalance(
            groups[Number(b.dataset.balanceToggle)].name,
            b,
          )),
    );
  document
    .querySelectorAll("[data-platform-rename]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openPlatformAction(
            groups[Number(b.dataset.platformRename)].name,
            "rename",
          )),
    );
  document
    .querySelectorAll("[data-platform-delete]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openPlatformAction(
            groups[Number(b.dataset.platformDelete)].name,
            "delete",
          )),
    );
  document
    .querySelectorAll("[data-platform-add]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openAssetModal(null, groups[Number(b.dataset.platformAdd)].name)),
    );
  document
    .querySelectorAll("[data-edit]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openAssetModal(assets.find((a) => String(a.id) === b.dataset.edit))),
    );
  document
    .querySelectorAll("[data-delete]")
    .forEach((b) => (b.onclick = () => deleteAsset(b.dataset.delete)));
  document
    .querySelectorAll("[data-excluded]")
    .forEach((input) => (input.onchange = () => saveTotalExclusion(input)));
}
function bindPlatformOrdering(groups, completeOrder) {
  const names = groups.map((group) => group.name),
    storedNames = completeOrder.length ? completeOrder : names;
  let dragging = null,
    target = null,
    after = false;
  const clear = () => {
    document
      .querySelectorAll(".platform-card")
      .forEach((card) =>
        card.classList.remove(
          "platform-dragging",
          "platform-drop-before",
          "platform-drop-after",
        ),
      );
  };
  document.querySelectorAll("[data-platform-drag]").forEach((handle) => {
    handle.onkeydown = (event) => {
      if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      const source = handle.dataset.platformDrag,
        index = names.indexOf(source),
        nextIndex = event.key === "ArrowUp" ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= names.length) return;
      savePlatformOrder(
        movePlatform(
          storedNames,
          source,
          names[nextIndex],
          event.key === "ArrowDown",
        ),
      );
      valueSort = null;
      renderAssets();
      document
        .querySelector(`[data-platform-drag="${CSS.escape(source)}"]`)
        ?.focus();
    };
    handle.onpointerdown = (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      dragging = handle.dataset.platformDrag;
      handle.setPointerCapture(event.pointerId);
      handle.closest(".platform-card")?.classList.add("platform-dragging");
    };
    handle.onpointermove = (event) => {
      if (!dragging) return;
      if (event.clientY < 72) window.scrollBy(0, -18);
      else if (event.clientY > window.innerHeight - 72) window.scrollBy(0, 18);
      const card = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest(".platform-card");
      clear();
      handle.closest(".platform-card")?.classList.add("platform-dragging");
      target = card?.dataset.platformName || null;
      if (!target || target === dragging) return;
      const rect = card.getBoundingClientRect();
      after = event.clientY > rect.top + rect.height / 2;
      card.classList.add(
        after ? "platform-drop-after" : "platform-drop-before",
      );
    };
    const finish = () => {
      if (dragging && target && dragging !== target) {
        savePlatformOrder(movePlatform(storedNames, dragging, target, after));
        valueSort = null;
        dragging = target = null;
        clear();
        renderAssets();
      } else {
        dragging = target = null;
        clear();
      }
    };
    handle.onpointerup = finish;
    handle.onpointercancel = finish;
  });
}
function openPlatformBalance(name, enable, currency) {
  const all = assets.filter((a) => platformName(a) === name);
  if (!all.length) return;
  const b = platformBalances[name],
    classes = [...new Set(all.map(allocationClass))];
  balanceEditing = {
    name,
    userId: session.user.id,
    revision: controller.state?.revision,
  };
  $("platformBalanceTitle").textContent =
    `${name || c("unassigned")} · ${lang === "en" ? "Edit balance" : "잔액 수정"}`;
  $("balanceEnabled").checked = enable ?? b?.enabled ?? false;
  $("balanceMode").value = "auto_cash";
  updateBalanceMode();
  $("balanceAmount").value = b?.amount ?? "";
  $("balanceCurrency").value =
    b?.currency ??
    (platformUsdTotals(all, (a) => prices[a.id] ?? 0) ? "USD" : "KRW");
  if (currency) {
    const previous = $("balanceCurrency").value;
    if ((currency !== previous || !b) && !fxValid) {
      balanceEditing = null;
      status("snapshotStatus", "환율을 확인한 뒤 통화를 변경해.", true);
      return;
    }
    const amount = b
      ? b.amount * (previous === "USD" ? fx : 1)
      : platformTotals(all, valueKrw, cryptoTotalSource).value;
    $("balanceAmount").value =
      currency === previous && b
        ? b.amount
        : Number(
            (amount / (currency === "USD" ? fx : 1)).toFixed(
              currency === "USD" ? 2 : 0,
            ),
          );
    $("balanceCurrency").value = currency;
  }
  $("balanceClass").innerHTML =
    `<option value="">${lang === "en" ? "Select class" : "대표 자산군 선택"}</option>` +
    ["stock", "crypto", "commodity", "cash"]
      .map((k) => `<option value="${k}">${classLabel(k)}</option>`)
      .join("");
  $("balanceClass").value =
    b?.asset_class ?? (classes.length === 1 ? classes[0] : "");
  $("balanceExcluded").checked =
    b?.excluded_from_total ?? all.every((a) => a.excluded_from_total);
  status("platformBalanceStatus", "");
  modal("platformBalanceModal", true);
}
function updateBalanceMode() {
  const auto = $("balanceMode").value === "auto_cash";
  $("balanceClass").closest("label").hidden = auto;
  $("balanceModeHelp").textContent = auto
    ? "총잔액과 세부 투자자산의 차액은 선택한 통화의 Cash(Stable)로 자동 계산돼. 등록된 현금·테더도 세부 자산에 포함해 차감해."
    : "입력액 전체를 대표 자산군으로 반영해. 하위 자산의 분류·Stable·총액 제외 대신 이 설정을 사용해.";
}
async function persistPlatformBalance(
  name,
  b,
  userId,
  revision = controller.state?.revision,
) {
  const owner = controller.scope.capture();
  if (!owner.current() || owner.user !== userId)
    throw Error("로그인 계정이 변경되었습니다.");
  if (b.enabled && balanceMode(b) === "auto_cash")
    autoCashBreakdown(balanceInputs(), name, b);
  controller.scope.invalidate();
  await repository.settings(userId, revision, {
    platform_name: name,
    platform_balance: b,
  });
  if (!owner.current()) return;
  await loadPortfolio();
}
async function savePlatformBalance() {
  if (
    balanceSaving ||
    !balanceEditing ||
    session?.user.id !== balanceEditing.userId
  )
    return;
  const { name, userId, revision } = balanceEditing,
    owner = controller.scope.capture();
  const raw = $("balanceAmount").value.trim(),
    b = {
      enabled: $("balanceEnabled").checked,
      amount: inputNumber(raw),
      currency: $("balanceCurrency").value,
      mode: "auto_cash",
      asset_class: "cash",
      excluded_from_total: $("balanceExcluded").checked,
    };
  if (!raw || !validBalance(b))
    return status(
      "platformBalanceStatus",
      lang === "en"
        ? "Enter a non-negative balance."
        : "0 이상의 총잔액을 입력해.",
      true,
    );
  balanceSaving = true;
  const controls = [
    ...$("platformBalanceModal").querySelectorAll("button,input,select"),
  ];
  controls.forEach((e) => (e.disabled = true));
  try {
    await persistPlatformBalance(name, b, userId, revision);
    if (!owner.current()) return;
    modal("platformBalanceModal", false);
    balanceEditing = null;
  } catch (e) {
    if (owner.current()) status("platformBalanceStatus", e.message, true);
  } finally {
    balanceSaving = false;
    controls.forEach((e) => (e.disabled = false));
  }
}
async function togglePlatformBalance(name, input) {
  const next = input.checked,
    b = platformBalances[name];
  input.checked = !next;
  if (balanceSaving) return;
  if (!b) {
    openPlatformBalance(name, true);
    return;
  }
  balanceSaving = true;
  input.disabled = true;
  try {
    await persistPlatformBalance(
      name,
      { ...b, enabled: next, mode: "auto_cash", asset_class: "cash" },
      session.user.id,
    );
  } catch (e) {
    openPlatformBalance(name, next);
    status("platformBalanceStatus", e.message, true);
  } finally {
    balanceSaving = false;
    input.disabled = false;
  }
}
function openPlatformAction(name, action) {
  const members = assets.filter((a) => platformName(a) === name);
  if (!session || !members.length) return;
  platformAction = {
    name,
    action,
    ids: members.map((a) => a.id),
    userId: session.user.id,
    revision: controller.state?.revision,
  };
  $("platformActionTitle").textContent =
    `${name || c("unassigned")} · ${c(action === "rename" ? "renamePlatform" : "deletePlatform")}`;
  $("platformActionHelp").textContent =
    c(action === "rename" ? "platformRenameHelp" : "platformDeleteHelp") +
    (action === "rename" && platformBalances[name]
      ? " · 수동 잔액 설정과 같은 이름의 코인 지갑도 함께 이동합니다."
      : "");
  $("platformRenameField").hidden = action !== "rename";
  $("platformNewName").value = name;
  $("platformActionMembers").innerHTML = members
    .map(
      (a) =>
        `<li>${escapeHtml(a.asset_class === "cash" ? c("cashAccount") : a.name)} <span>${a.asset_class === "cash" ? cashBalanceCell(a) : escapeHtml(num.format(a.quantity))}</span></li>`,
    )
    .join("");
  $("confirmPlatformAction").textContent = c(
    action === "rename" ? "saveEdit" : "platformDeleteConfirm",
  );
  $("confirmPlatformAction").classList.toggle(
    "platform-danger",
    action === "delete",
  );
  status("platformActionStatus", "");
  modal("platformActionModal", true);
  setTimeout(
    () =>
      $(
        action === "rename" ? "platformNewName" : "platformActionCancel",
      ).focus(),
    0,
  );
}
async function savePlatformAction() {
  if (platformSaving || !platformAction) return;
  const { name, action, ids, userId, revision } = platformAction,
    owner = controller.scope.capture();
  if (
    !session ||
    session.user.id !== userId ||
    !ids.length ||
    ids.some(
      (id) => !assets.some((a) => a.id === id && platformName(a) === name),
    )
  )
    return status("platformActionStatus", c("platformChanged"), true);
  const next = $("platformNewName").value.trim();
  if (action === "rename") {
    if (!next || next.length > 40)
      return status("platformActionStatus", c("platformNameInvalid"), true);
    if (next === name) {
      modal("platformActionModal", false);
      return;
    }
    if (assets.some((a) => !ids.includes(a.id) && platformName(a) === next))
      return status("platformActionStatus", c("platformNameExists"), true);
  }
  platformSaving = true;
  const controls = [
    ...$("platformActionModal").querySelectorAll("button,input"),
  ];
  controls.forEach((el) => (el.disabled = true));
  status("platformActionStatus", c("processing"));
  try {
    controller.scope.invalidate();
    const { error } = await db.rpc("manage_portfolio_platform_v2", {
      p_user: userId,
      p_revision: revision,
      p_name: name,
      p_new_name: next,
      p_delete: action === "delete",
      p_ids: ids,
    });
    if (error) throw error;
    if (!owner.current()) return;
    modal("platformActionModal", false);
    platformAction = null;
    await loadPortfolio();
  } catch (error) {
    if (owner.current())
      status(
        "platformActionStatus",
        error.code === "23505" ? c("duplicateNickname") : error.message,
        true,
      );
  } finally {
    platformSaving = false;
    controls.forEach((el) => (el.disabled = false));
  }
}
async function saveTotalExclusion(input) {
  const owner = controller.scope.capture(),
    asset = assets.find((item) => String(item.id) === input.dataset.excluded);
  if (!owner.current() || !asset) return;
  const excluded = input.checked;
  input.disabled = true;
  controller.scope.invalidate();
  try {
    await repository.update("portfolio_assets", owner.user, asset, {
      excluded_from_total: excluded,
    });
    if (owner.current()) await loadPortfolio();
  } catch (e) {
    if (owner.current()) {
      input.checked = !!asset.excluded_from_total;
      input.disabled = false;
      input.title = e.message;
      status("totalMeta", e.message, true);
    }
  }
}
async function renderSearch() {
  const type = addAssetType,
    raw = $("assetQuery").value.trim(),
    q = raw.toLowerCase();
  selectedSearchAsset = null;
  $("selectedAsset").value = "";
  if (!q) {
    searchResults = [];
    $("assetResults").innerHTML = "";
    return status("assetStatus", c("selectSearchResult"));
  }
  status("assetStatus", c("searching"));
  const local = CATALOG.filter((a) =>
    `${a.symbol} ${a.name} ${a.aliases || ""}`.toLowerCase().includes(q),
  );
  const [coins, stocks] = await Promise.all([
    type !== "crypto" || raw.length < 2
      ? []
      : fetch(
          `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(raw)}`,
        )
          .then((r) => (r.ok ? r.json() : { coins: [] }))
          .then((data) =>
            (data.coins || [])
              .filter((c) => c.market_cap_rank)
              .slice(0, 8)
              .map((c) => ({
                symbol: String(c.symbol).toUpperCase(),
                name: c.name,
                asset_class: "crypto",
                quote_symbol: `CG:${c.id}`,
                currency: "USD",
                market: "CoinGecko",
              })),
          )
          .catch(() => []),
    type !== "stock"
      ? []
      : db.functions
          .invoke("portfolio-market", {
            body: { action: "search", query: raw },
          })
          .then(({ data, error }) => (error ? [] : data?.results || []))
          .catch(() => []),
  ]);
  if ($("assetQuery").value.trim() !== raw || addAssetType !== type) return;
  const seen = new Set();
  searchResults = [...local, ...coins, ...stocks]
    .filter((a) => a.asset_class === type)
    .filter((a) => {
      const key = `${a.asset_class}:${a.symbol}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 14);
  $("assetResults").innerHTML = searchResults
    .map(
      (a, index) =>
        `<button class="asset-result" data-index="${index}"><span><b>${escapeHtml(a.name)}</b><br><small>${escapeHtml(a.symbol)} · ${classLabel(a.asset_class)}</small></span><small>${escapeHtml(a.market || a.currency)}</small></button>`,
    )
    .join("");
  document
    .querySelectorAll(".asset-result")
    .forEach(
      (b) =>
        (b.onclick = () =>
          selectAsset(searchResults[Number(b.dataset.index)], b)),
    );
  status(
    "assetStatus",
    searchResults.length ? c("selectSearchResult") : c("noResults"),
    !searchResults.length,
  );
}
let budgetQuote = null,
  budgetQuoteRequest = 0;
function resetBudgetQuote() {
  budgetQuoteRequest++;
  budgetQuote = null;
  $("assetBudgetPanel").hidden = true;
  $("assetBudgetApply").disabled = true;
}
function currentBudgetQuantity() {
  if (
    !budgetQuote ||
    budgetQuote.asset !== selectedSearchAsset ||
    Date.now() - budgetQuote.time > 300000
  )
    return null;
  return budgetQuantity(
    inputNumber($("assetBudgetAmount").value),
    budgetQuote.price,
  );
}
function renderBudgetEstimate() {
  const en = lang === "en",
    quantity = currentBudgetQuantity();
  $("assetBudgetApply").disabled = quantity == null;
  const unit =
    selectedSearchAsset?.asset_class === "stock" ? (en ? " shares" : "주") : "";
  $("assetBudgetEstimate").textContent =
    quantity == null
      ? en
        ? "Enter an amount with a current quote."
        : "현재가 확인 후 금액을 입력해 주세요."
      : `${en ? "Estimated" : "예상"} ${quantity.toLocaleString(en ? "en-US" : "ko-KR", { maximumFractionDigits: 8 })}${unit}`;
}
async function loadBudgetQuote() {
  resetBudgetQuote();
  const asset = selectedSearchAsset;
  if (editingAssetId || !asset || asset.asset_class === "cash") return;
  const request = budgetQuoteRequest,
    en = lang === "en";
  $("assetBudgetPanel").hidden = false;
  $("assetBudgetLabel").textContent =
    `${en ? "Planned purchase amount" : "매수 예정 금액"} (${asset.currency})`;
  $("assetBudgetRefresh").textContent = en
    ? "Refresh price"
    : "현재가 새로고침";
  $("assetBudgetApply").textContent = en ? "Apply quantity" : "수량에 적용";
  $("assetBudgetNote").textContent = en
    ? "Estimate excludes fees and slippage. No order is placed."
    : "수수료·슬리피지 제외 예상 수량 · 실제 매수 주문은 실행하지 않습니다.";
  $("assetBudgetQuote").textContent = en ? "Loading price…" : "현재가 조회 중…";
  renderBudgetEstimate();
  try {
    const price = await quote(asset);
    if (request !== budgetQuoteRequest || asset !== selectedSearchAsset) return;
    if (!Number.isFinite(price) || price <= 0) throw Error("Invalid quote");
    budgetQuote = { asset, price, time: Date.now() };
    $("assetBudgetQuote").textContent =
      `${en ? "Price" : "현재가"} ${asset.currency} ${price.toLocaleString(en ? "en-US" : "ko-KR", { maximumFractionDigits: 8 })} · ${new Date().toLocaleTimeString(en ? "en-US" : "ko-KR", { hour: "2-digit", minute: "2-digit" })} ${en ? "checked" : "조회"}`;
    renderBudgetEstimate();
  } catch {
    if (request !== budgetQuoteRequest) return;
    $("assetBudgetQuote").textContent = en
      ? "Price unavailable. Refresh to retry."
      : "현재가를 불러오지 못했어요. 새로고침으로 다시 시도해 주세요.";
    renderBudgetEstimate();
  }
}
function toggleCashFields(isCash) {
  document
    .querySelectorAll(".standard-quantity")
    .forEach((element) => (element.hidden = isCash));
  $("cashBalanceFields").hidden = !isCash;
}
function selectAsset(a, b) {
  if (editingAssetId) $("assetClass").value = a.asset_class;
  selectedSearchAsset = a;
  $("selectedAsset").value = a.symbol;
  document
    .querySelectorAll(".asset-result")
    .forEach((x) => x.classList.toggle("active", x === b));
  status(
    "assetStatus",
    a.asset_class === "cash"
      ? c("cashBalanceHelp")
      : `${a.name} ${c("selected")}`,
  );
  toggleCashFields(a.asset_class === "cash");
  loadBudgetQuote();
}
function chooseAssetType() {
  resetBudgetQuote();
  $("assetBudgetAmount").value = "";
  clearTimeout(searchTimer);
  addAssetType = $("assetType").value;
  selectedSearchAsset = null;
  searchResults = [];
  $("assetQuery").value = "";
  $("selectedAsset").value = "";
  $("assetResults").innerHTML = "";
  if (!editingAssetId) $("assetQuantity").value = "";
  $("assetCashKrw").value = "";
  $("assetCashUsd").value = "";
  $("assetEntryFields").hidden = !addAssetType;
  const cash = addAssetType === "cash";
  $("assetQuery").hidden = cash;
  $("assetSearchLabel").hidden = cash;
  toggleCashFields(cash);
  if (cash) selectAsset(CATALOG.find((a) => a.asset_class === "cash"));
  else status("assetStatus", c("selectSearchResult"));
}
function resetAssetForm() {
  resetBudgetQuote();
  $("assetBudgetAmount").value = "";
  addAssetType = "";
  $("assetType").value = "";
  $("assetTypeField").hidden = false;
  $("assetEntryFields").hidden = true;
  $("assetQuery").hidden = false;
  $("assetSearchLabel").hidden = false;
  clearTimeout(searchTimer);
  searchResults = [];
  selectedSearchAsset = null;
  editingAssetId = null;
  $("assetModalTitle").textContent = c("addAssetTitle");
  $("saveAsset").textContent = c("save");
  $("assetQuery").disabled = false;
  $("assetQuery").value = "";
  $("selectedAsset").value = "";
  $("assetPlatform").value = "";
  $("assetNickname").value = "";
  $("assetQuantity").value = "";
  $("assetCashKrw").value = "";
  $("assetCashUsd").value = "";
  $("assetResults").innerHTML = "";
  toggleCashFields(false);
  status("assetStatus", c("selectSearchResult"));
}
function setupPlatformChoice() {
  const names = groupPlatformAssets(assets)
      .map((g) => g.name)
      .filter(Boolean),
    current = $("assetPlatform").value.trim(),
    en = lang === "en";
  if (current && !names.includes(current)) names.push(current);
  const choice = $("assetPlatformChoice"),
    input = $("assetPlatform");
  choice.setAttribute(
    "aria-label",
    en ? "Destination platform / account" : "이동할 플랫폼 / 계좌",
  );
  input.placeholder = en ? "Enter new box name" : "새 박스 이름을 입력해";
  input.setAttribute("aria-label", en ? "New box name" : "새 박스 이름");
  choice.innerHTML =
    `<option value="none">${en ? "Unassigned" : "미지정"}</option>` +
    names
      .map((name, i) => `<option value="box:${i}">${escapeHtml(name)}</option>`)
      .join("") +
    `<option value="new">${en ? "+ Create new box" : "+ 새 박스 만들기"}</option>`;
  choice.value = current ? `box:${names.indexOf(current)}` : "none";
  input.hidden = true;
  choice.onchange = () => {
    const fresh = choice.value === "new";
    input.hidden = !fresh;
    input.value =
      fresh || choice.value === "none"
        ? ""
        : names[Number(choice.value.slice(4))];
    if (fresh) input.focus();
  };
}
function openAssetModal(asset = null, platform = "") {
  resetAssetForm();
  formOwner = controller.scope.capture();
  assetEditOriginal = asset ? { ...asset } : null;
  $("assetPlatform").value = platform;

  $("assetClassField").hidden = !asset;
  $("assetClass").innerHTML = Object.keys(CLASS_LABELS.ko)
    .map((key) => `<option value="${key}">${classLabel(key)}</option>`)
    .join("");
  if (asset) {
    addAssetType = asset.asset_class;
    $("assetType").value = addAssetType;
    $("assetEntryFields").hidden = false;
    $("assetClass").value = allocationClass(asset);
    editingAssetId = asset.id;
    selectedSearchAsset = {
      symbol: asset.symbol,
      name: asset.name,
      asset_class: asset.asset_class,
      quote_symbol: asset.quote_symbol,
      currency: asset.currency,
    };
    $("assetModalTitle").textContent = c("editAssetTitle");
    $("saveAsset").textContent = c("saveEdit");
    $("assetQuery").value =
      `${asset.asset_class === "cash" ? c("cashAccount") : asset.name} (${asset.asset_class === "cash" ? c("mixedCash") : asset.symbol})`;
    $("assetQuery").disabled = false;
    $("selectedAsset").value = asset.symbol;
    $("assetPlatform").value = asset.nickname || "";
    $("assetNickname").value = asset.asset_label || "";
    $("assetQuantity").value = asset.quantity;
    const isCash = asset.asset_class === "cash";
    $("assetQuery").hidden = isCash;
    $("assetSearchLabel").hidden = isCash;
    toggleCashFields(isCash);
    if (isCash) {
      const balances = cashBalances(asset);
      $("assetCashKrw").value = balances.krw || "";
      $("assetCashUsd").value = balances.usd || "";
    }
    status("assetStatus", isCash ? c("cashBalanceHelp") : c("editHelp"));
  }
  setupPlatformChoice();
  $("assetPlatformFields").hidden = Boolean(asset);
  modal("assetModal", true);
  setTimeout(
    () =>
      $(
        asset
          ? asset.asset_class === "cash"
            ? "assetCashKrw"
            : "assetQuantity"
          : "assetType",
      ).focus(),
    0,
  );
}
async function saveAsset() {
  if (assetSaving || !formOwner?.current()) return;
  const owner = formOwner;
  const a = selectedSearchAsset,
    isCash = a?.asset_class === "cash",
    quantity = isCash ? 0 : inputNumber($("assetQuantity").value),
    cashKrw = inputNumber($("assetCashKrw").value || 0),
    cashUsd = inputNumber($("assetCashUsd").value || 0);
  if (!a) return status("assetStatus", c("invalidAsset"), true);
  if (
    isCash &&
    (!Number.isFinite(cashKrw) ||
      !Number.isFinite(cashUsd) ||
      cashKrw < 0 ||
      cashUsd < 0)
  )
    return status("assetStatus", c("invalidCashBalance"), true);
  if (
    !isCash &&
    (!$("assetQuantity").value.trim() ||
      !Number.isFinite(quantity) ||
      quantity < 0 ||
      (!editingAssetId && quantity === 0))
  )
    return status("assetStatus", c("invalidAsset"), true);
  const original = assetEditOriginal;
  if (editingAssetId && !original)
    return status("assetStatus", c("invalidAsset"), true);
  const identityChanged = Boolean(
    original &&
    (original.symbol !== a.symbol ||
      original.asset_class !== a.asset_class ||
      original.quote_symbol !== a.quote_symbol ||
      original.currency !== a.currency),
  );
  const manual =
      original && !identityChanged
        ? (original.manual_price ?? null)
        : isCash
          ? 1
          : null,
    nickname = original
      ? original.nickname || ""
      : $("assetPlatform").value.trim(),
    asset_label = $("assetNickname").value.trim().slice(0, 80),
    cashPayload = isCash
      ? { cash_amount_krw: cashKrw, cash_amount_usd: cashUsd }
      : identityChanged
        ? { cash_amount_krw: 0, cash_amount_usd: 0 }
        : {};
  if (!editingAssetId && $("assetPlatformChoice").value === "new" && !nickname)
    return status(
      "assetStatus",
      lang === "en" ? "Enter a new box name." : "새 박스 이름을 입력해.",
      true,
    );
  let error;
  const duplicate = assets.some(
    (item) =>
      item.id !== editingAssetId &&
      item.symbol === a.symbol &&
      item.asset_class === a.asset_class &&
      platformName(item) === nickname,
  );
  if (
    duplicate &&
    (!editingAssetId || identityChanged) &&
    !confirm(c("duplicateAssetConfirm"))
  )
    return;
  controller.scope.invalidate();
  assetSaving = true;
  $("saveAsset").disabled = true;
  try {
    if (editingAssetId)
      await repository.update("portfolio_assets", owner.user, original, {
        symbol: a.symbol,
        name: a.name,
        asset_class: a.asset_class,
        quote_symbol: a.quote_symbol,
        currency: a.currency,
        nickname,
        asset_label,
        quantity,
        manual_price: manual,
        allocation_class: $("assetClass").value,
        ...(identityChanged ? { stable_amount_krw: 0 } : {}),
        ...cashPayload,
      });
    else
      await repository.insert("portfolio_assets", owner.user, {
        symbol: a.symbol,
        name: a.name,
        nickname,
        asset_label,
        asset_class: a.asset_class,
        quote_symbol: a.quote_symbol,
        currency: a.currency,
        quantity,
        manual_price: manual,
        ...cashPayload,
      });
  } catch (err) {
    error = err;
  } finally {
    assetSaving = false;
    $("saveAsset").disabled = false;
  }
  if (!owner.current()) return;
  if (error)
    return status(
      "assetStatus",
      error.code === "23505" ? c("duplicateNickname") : error.message,
      true,
    );
  modal("assetModal", false);
  await loadPortfolio();
}
async function deleteAsset(id) {
  const owner = controller.scope.capture(),
    original = assets.find((a) => a.id === id);
  if (!owner.current() || !original || !confirm(c("deleteConfirm"))) return;
  controller.scope.invalidate();
  try {
    await repository.remove("portfolio_assets", owner.user, original);
    if (owner.current()) await loadPortfolio();
  } catch (e) {
    if (owner.current()) status("totalMeta", e.message, true);
  }
}
async function renderCryptoSearch() {
  const raw = $("cryptoAssetQuery").value.trim(),
    q = raw.toLowerCase();
  selectedCryptoAsset = null;
  $("selectedCryptoAsset").value = "";
  if (!q) {
    cryptoSearchResults = [];
    $("cryptoAssetResults").innerHTML = "";
    return status("cryptoEntryStatus", c("selectCoinResult"));
  }
  status("cryptoEntryStatus", c("searching"));
  const local = CATALOG.filter(
    (a) =>
      a.asset_class === "crypto" &&
      `${a.symbol} ${a.name} ${a.aliases || ""}`.toLowerCase().includes(q),
  );
  const coins =
    raw.length < 2
      ? []
      : await fetch(
          `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(raw)}`,
        )
          .then((r) => (r.ok ? r.json() : { coins: [] }))
          .then((data) =>
            (data.coins || [])
              .filter((coin) => coin.market_cap_rank)
              .slice(0, 12)
              .map((coin) => ({
                symbol: String(coin.symbol).toUpperCase(),
                name: coin.name,
                asset_class: "crypto",
                quote_symbol: `CG:${coin.id}`,
                currency: "USD",
                market: "CoinGecko",
              })),
          )
          .catch(() => []);
  if ($("cryptoAssetQuery").value.trim() !== raw) return;
  const seen = new Set();
  cryptoSearchResults = [...local, ...coins]
    .filter((a) => {
      const key = `${a.symbol}:${a.quote_symbol}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 14);
  $("cryptoAssetResults").innerHTML = cryptoSearchResults
    .map(
      (a, index) =>
        `<button class="asset-result crypto-asset-result" data-crypto-index="${index}"><span><b>${escapeHtml(a.name)}</b><br><small>${escapeHtml(a.symbol)} · ${classLabel("crypto")}</small></span><small>${escapeHtml(a.market || a.currency)}</small></button>`,
    )
    .join("");
  document
    .querySelectorAll("[data-crypto-index]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          selectCryptoAsset(
            cryptoSearchResults[Number(button.dataset.cryptoIndex)],
            button,
          )),
    );
  status(
    "cryptoEntryStatus",
    cryptoSearchResults.length ? c("selectCoinResult") : c("noResults"),
    !cryptoSearchResults.length,
  );
}
function selectCryptoAsset(asset, button) {
  selectedCryptoAsset = asset;
  $("selectedCryptoAsset").value = asset.symbol;
  document
    .querySelectorAll("[data-crypto-index]")
    .forEach((item) => item.classList.toggle("active", item === button));
  status("cryptoEntryStatus", `${asset.name} ${c("selected")}`);
}
function resetCryptoEntryForm() {
  clearTimeout(cryptoSearchTimer);
  cryptoSearchResults = [];
  selectedCryptoAsset = null;
  editingCryptoEntryId = null;
  $("cryptoEntryModalTitle").textContent = c("addCryptoTitle");
  $("saveCryptoEntry").textContent = c("save");
  $("cryptoLocation").value = "";
  $("cryptoAssetQuery").disabled = false;
  $("cryptoAssetQuery").value = "";
  $("selectedCryptoAsset").value = "";
  $("cryptoQuantity").value = "";
  $("cryptoAssetResults").innerHTML = "";
  status("cryptoEntryStatus", c("selectCoinResult"));
}
function openCryptoEntryModal(entry = null) {
  resetCryptoEntryForm();
  cryptoFormOwner = controller.scope.capture();
  cryptoEditOriginal = entry ? { ...entry } : null;
  if (entry) {
    editingCryptoEntryId = entry.id;
    selectedCryptoAsset = {
      symbol: entry.symbol,
      name: entry.name,
      asset_class: "crypto",
      quote_symbol: entry.quote_symbol,
      currency: entry.currency,
    };
    $("cryptoEntryModalTitle").textContent = c("editCryptoTitle");
    $("saveCryptoEntry").textContent = c("saveEdit");
    $("cryptoLocation").value = entry.location;
    $("cryptoAssetQuery").value = `${entry.name} (${entry.symbol})`;
    $("cryptoAssetQuery").disabled = true;
    $("selectedCryptoAsset").value = entry.symbol;
    $("cryptoQuantity").value = entry.quantity;
    status("cryptoEntryStatus", c("cryptoEditHelp"));
  }
  modal("cryptoEntryModal", true);
  setTimeout(() => $(entry ? "cryptoQuantity" : "cryptoLocation").focus(), 0);
}
async function saveCryptoEntry() {
  const owner = cryptoFormOwner;
  if (!owner?.current() || cryptoSaving) return;
  const asset = selectedCryptoAsset,
    location = $("cryptoLocation").value.trim(),
    quantity = inputNumber($("cryptoQuantity").value);
  if (!asset || !location || !Number.isFinite(quantity) || quantity <= 0)
    return status("cryptoEntryStatus", c("invalidCryptoEntry"), true);
  controller.scope.invalidate();
  cryptoSaving = true;
  $("saveCryptoEntry").disabled = true;
  try {
    if (editingCryptoEntryId)
      await repository.update(
        "crypto_portfolio_entries",
        owner.user,
        cryptoEditOriginal,
        { location, quantity },
      );
    else
      await repository.insert("crypto_portfolio_entries", owner.user, {
        location,
        symbol: asset.symbol,
        name: asset.name,
        quote_symbol: asset.quote_symbol,
        currency: asset.currency,
        quantity,
      });
    if (!owner.current()) return;
    modal("cryptoEntryModal", false);
    await loadPortfolio();
  } catch (e) {
    if (owner.current()) status("cryptoEntryStatus", e.message, true);
  } finally {
    cryptoSaving = false;
    $("saveCryptoEntry").disabled = false;
  }
}
async function deleteCryptoEntry(id) {
  const owner = controller.scope.capture(),
    original = cryptoEntries.find((a) => a.id === id);
  if (!owner.current() || !original || !confirm(c("deleteCryptoConfirm")))
    return;
  controller.scope.invalidate();
  try {
    await repository.remove("crypto_portfolio_entries", owner.user, original);
    if (owner.current()) await loadPortfolio();
  } catch (e) {
    if (owner.current()) status("cryptoPortfolioMeta", e.message, true);
  }
}
// All mutations reload a coherent revision before any valuation is saved.
async function saveSnapshot() {
  return loadPortfolio();
}
async function loadSnapshotStatus() {
  const el = $("snapshotStatus");
  if (!el || !session) return;
  const ticket = controller.scope.capture();
  let data, error;
  try {
    data = await repository.runs(ticket.user);
  } catch (e) {
    error = e;
  }
  if (!ticket.current()) return;
  const lastSuccess = data?.find((r) => r.status === "success"),
    lastFailure = data?.find((r) => r.status === "failed"),
    latest = data?.[0];
  const delayed =
    latest &&
    ["pending", "running"].includes(latest.status) &&
    latest.snapshot_date < snapshotDate();
  const problem =
    historyReadError ||
    snapshotSaveError ||
    (error
      ? "자동 저장 상태 조회 실패"
      : delayed
        ? "자동 저장 완료가 확인되지 않았습니다."
        : lastFailure
          ? `${lastFailure.snapshot_date} 자동 저장 실패: ${lastFailure.error || "미완료"}`
          : "");
  el.textContent = `매일 23:40 자동 저장 (한국시간) · 실패 시 23:50 재시도 · ${lastSuccess ? `최근 성공 ${lastSuccess.snapshot_date}` : "첫 자동 저장 대기"}${problem ? " · " + problem : ""}`;
  el.style.color = problem ? "var(--bad)" : "var(--muted)";
  el.setAttribute("role", problem ? "alert" : "status");
}

async function loadSnapshots() {
  const ticket = controller.scope.capture();
  if (!ticket.current()) return;
  try {
    const rows = await repository.history(ticket.user);
    if (!ticket.current()) return;
    historyReadError = "";
    window.portfolioSnapshots = rows;
    renderHistory(
      document.querySelector("#historyTabs .active")?.dataset.period || "day",
    );
    renderMonthlyHistory();
  } catch {
    if (ticket.current())
      historyReadError =
        "기록 조회 실패 — 마지막으로 확인한 기록을 유지합니다.";
  }
  if (ticket.current()) await loadSnapshotStatus();
}
function renderHistory(period) {
  let rows = [...(window.portfolioSnapshots || [])];
  if (period !== "day") {
    const keyed = new Map();
    rows.forEach((r) => {
      const d = new Date(r.snapshot_date + "T00:00:00");
      const key =
        period === "month"
          ? r.snapshot_date.slice(0, 7)
          : `${d.getFullYear()}-${Math.ceil(((d - new Date(d.getFullYear(), 0, 1)) / 86400000 + new Date(d.getFullYear(), 0, 1).getDay() + 1) / 7)}`;
      keyed.set(key, r);
    });
    rows = [...keyed.values()];
  }
  const first = Number(rows[0]?.total_value_krw) || 0,
    last = Number(rows.at(-1)?.total_value_krw) || 0,
    change = first ? (last / first - 1) * 100 : 0;
  $("historyChange").textContent =
    rows.length > 1
      ? `${change > 0 ? "+" : ""}${change.toFixed(2)}% · ${rows.length}${c("observations")} · ${rows[0].snapshot_date} → ${rows.at(-1).snapshot_date}`
      : c("historyEmpty");
  historyChart?.destroy();
  historyChart = new Chart($("historyChart"), {
    type: "line",
    data: {
      labels: rows.map((r) => r.snapshot_date),
      datasets: [
        {
          data: rows.map((r) => Number(r.total_value_krw)),
          borderColor: "#23e7a5",
          borderWidth: 2.5,
          backgroundColor: "rgba(35,231,165,.1)",
          fill: true,
          tension: 0.18,
          pointRadius: rows.length <= 31 ? 3 : 1.5,
          pointBackgroundColor: "#08130f",
          pointBorderColor: "#23e7a5",
          pointBorderWidth: 2,
          pointHoverRadius: 7,
          pointHitRadius: 18,
          pointHoverBorderWidth: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "nearest", axis: "x", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          padding: 12,
          callbacks: {
            title: (items) => items[0]?.label || "",
            label: (context) =>
              `${c("totalAssets")}: ${formatPortfolioKrw(context.parsed.y, lang)}`,
            afterLabel: (context) => {
              if (context.dataIndex === 0) return "";
              const previous =
                  Number(rows[context.dataIndex - 1]?.total_value_krw) || 0,
                current = Number(context.parsed.y) || 0,
                delta = current - previous,
                rate = previous ? (delta / previous) * 100 : 0;
              return `${c("previousSnapshot")}: ${delta >= 0 ? "+" : ""}${formatPortfolioKrw(delta, lang)} (${rate >= 0 ? "+" : ""}${rate.toFixed(2)}%)`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: "#82958b",
            autoSkip: rows.length > 18,
            maxRotation: 0,
          },
          grid: { display: false },
        },
        y: {
          grace: "8%",
          ticks: {
            color: "#82958b",
            callback: (v) => formatPortfolioAxisKrw(v, lang),
            maxTicksLimit: 7,
          },
          grid: { color: "rgba(130,149,139,.12)" },
        },
      },
    },
  });
}
function renderMonthlyHistory() {
  const rows = buildMonthlyPortfolioHistory(window.portfolioSnapshots || []),
    body = $("monthlyHistoryRows"),
    range = $("monthlyHistoryRange");
  if (!rows.length) {
    body.innerHTML = `<tr><td class="empty-assets" colspan="5">${escapeHtml(c("historyEmpty"))}</td></tr>`;
    range.textContent = "-";
    return;
  }
  const monthFormatter = new Intl.DateTimeFormat(
      lang === "en" ? "en-US" : "ko-KR",
      { year: "numeric", month: "long", timeZone: "Asia/Seoul" },
    ),
    dateFormatter = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ko-KR", {
      month: "numeric",
      day: "numeric",
      timeZone: "Asia/Seoul",
    }),
    formatDate = (value) =>
      dateFormatter.format(new Date(`${value}T00:00:00+09:00`));
  range.textContent = `${c("firstData")} ${rows[0].startDate} · ${rows.length}${c("monthsCount")}`;
  body.innerHTML = rows
    .map((row) => {
      const tone =
          row.changeValue > 0
            ? "change-positive"
            : row.changeValue < 0
              ? "change-negative"
              : "change-flat",
        sign = row.changeValue > 0 ? "+" : "";
      return `<tr><td><strong>${escapeHtml(monthFormatter.format(new Date(`${row.month}-01T00:00:00+09:00`)))}</strong><span class="history-date">${escapeHtml(formatDate(row.periodStart))} ~ ${escapeHtml(formatDate(row.periodEnd))}${row.inProgress ? (lang === "en" ? " · In progress" : " · 진행 중") : ""}</span><span class="history-date">${row.observations}${escapeHtml(c("observations"))}</span></td><td><span class="history-value">${escapeHtml(formatPortfolioKrw(row.startValue, lang))}</span><span class="history-date">${escapeHtml(formatDate(row.startDate))}</span></td><td><span class="history-value">${escapeHtml(formatPortfolioKrw(row.endValue, lang))}</span><span class="history-date">${escapeHtml(formatDate(row.endDate))}</span></td><td class="${tone}">${sign}${escapeHtml(formatPortfolioKrw(row.changeValue, lang))}</td><td class="${tone}">${row.changeRate == null ? "-" : `${row.changeRate > 0 ? "+" : ""}${row.changeRate.toFixed(2)}%`}</td></tr>`;
    })
    .join("");
}
function escapeHtml(v) {
  return String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
init().catch((e) => status("totalMeta", e.message, true));
