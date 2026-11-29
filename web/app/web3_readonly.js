// Read-only optional wallet viewer. Public address only, no signing or key custody.
// This module deliberately does not import or call TDLib, Tauri IPC or Telegram.
export const supportedWeb3Chains = ["ethereum", "base", "polygon"];
export const validateWeb3Address = value => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
export function newIncomingTransfers(previous, latest) {
  if (!Array.isArray(previous) || !Array.isArray(latest)) return [];
  const existing = new Set(previous.map(item => item.id));
  return latest.filter(item => typeof item?.id === "string" && !existing.has(item.id));
}
function mountWeb3Panel() {
  const byId = id => document.getElementById(id);
  const panel = byId("web3-panel"), launch = byId("web3-open");
  if (!panel || !launch) return;
  const close = byId("web3-close"), form = byId("web3-form");
  const input = byId("web3-address"), chainPicker = byId("web3-chain");
  const status = byId("web3-status"), balance = byId("web3-balance");
  const nfts = byId("web3-nfts"), transfers = byId("web3-transfers");
  const signal = byId("web3-new-transfers");
  let timer = null, requestId = 0, busy = false, prior = null, current = null;
  const tr = (value, values) => window.DyrakI18n?.t(value, values) ?? value;
  const setStatus = value => { status.textContent = tr(value); };
  function resetOutput() {
    balance.textContent = tr("Няма данни.");
    nfts.replaceChildren();
    transfers.replaceChildren();
    signal.textContent = "";
  }
  function stop() {
    ++requestId;
    if (timer) clearInterval(timer);
    timer = null; current = null; prior = null; busy = false;
    resetOutput();
  }
  function hide() {
    panel.hidden = true;
    stop();
    launch.focus();
  }
  launch.addEventListener("click", () => {
    panel.hidden = false;
    launch.setAttribute("aria-expanded", "true");
    input.focus();
  });
  close.addEventListener("click", () => {
    launch.setAttribute("aria-expanded", "false");
    hide();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) {
      launch.setAttribute("aria-expanded", "false");
      hide();
    }
  });
  function fillList(element, items, describe) {
    element.replaceChildren();
    if (!items.length) {
      const item = document.createElement("li");
      item.textContent = tr("Няма намерени записи.");
      element.append(item);
      return;
    }
    for (const entry of items.slice(0, 12)) {
      const item = document.createElement("li");
      item.textContent = describe(entry);
      element.append(item);
    }
  }
  const endpoint = (view, snapshot) =>
    "/api/web3?" + new URLSearchParams({chain: snapshot.chain,
      address: snapshot.address, view}).toString();
  async function getView(view, snapshot) {
    const response = await fetch(endpoint(view, snapshot), {
      method: "GET", credentials: "omit", cache: "no-store",
      headers: {"Accept": "application/json"}
    });
    if (!response.ok) {
      if (response.status === 503 || response.status === 404)
        throw Error(tr("Alchemy сървърът не е конфигуриран за този сайт."));
      throw Error(tr("Временно няма блокчейн данни ({status}).", {status: response.status}));
    }
    return response.json();
  }
  async function refresh() {
    if (!current || panel.hidden || busy) return;
    busy = true;
    const id = ++requestId, snapshot = {...current};
    try {
      const [native, collection, activity] = await Promise.all([
        getView("balance", snapshot), getView("nfts", snapshot),
        getView("transfers", snapshot)
      ]);
      if (panel.hidden || id !== requestId) return;
      if (native.address !== snapshot.address ||
          collection.address !== snapshot.address ||
          activity.address !== snapshot.address) throw Error(tr("Несъответстващ портфейл."));
      balance.textContent = String(native.balance) + " " + String(native.symbol);
      fillList(nfts, Array.isArray(collection.items) ? collection.items : [],
        entry => [entry.name || "NFT", entry.collection || "", entry.tokenId || ""]
          .filter(Boolean).join(" · "));
      const activityItems = Array.isArray(activity.items) ? activity.items : [];
      fillList(transfers, activityItems, entry =>
        [entry.category, entry.asset, entry.value == null ? "" : String(entry.value),
          entry.from || "", entry.timestamp || "", entry.hash || ""]
          .filter(Boolean).join(" · "));
      const fresh = newIncomingTransfers(prior, activityItems);
      if (prior) signal.textContent = fresh.length
        ? tr("🔔 Нови наблюдавани входящи трансфери: {count}", {count: fresh.length})
        : tr("Няма нови входящи трансфери при тази проверка.");
      else signal.textContent = tr("Наблюдението започна. Няма известие за стари трансфери.");
      prior = activityItems;
      setStatus(activity.tokenOnly
        ? "Обновено. Polygon: списъкът с трансфери обхваща токени/NFT, не всички POL преводи."
        : "Данните са обновени. Наблюдение през 30 секунди само докато панелът е отворен.");
    } catch (error) {
      if (!panel.hidden && id === requestId) setStatus(String(error.message || tr("Грешка при зареждане.")));
    } finally {
      if (id === requestId) busy = false;
    }
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    const address = input.value.trim(), chain = chainPicker.value;
    if (!validateWeb3Address(address) || !supportedWeb3Chains.includes(chain)) {
      setStatus("Въведи валиден публичен EVM адрес (0x и 40 шестнадесетични символа).");
      return;
    }
    stop();
    current = {chain, address};
    setStatus("Зареждане от Alchemy...");
    void refresh();
    timer = setInterval(() => {void refresh();}, 30000);
  });
  byId("web3-refresh").addEventListener("click", () => {
    if (!current) return setStatus("Първо избери мрежа и адрес.");
    void refresh();
  });
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountWeb3Panel);
  else mountWeb3Panel();
}
