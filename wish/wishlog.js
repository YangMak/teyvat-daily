import { getNewBanners, isOutdated, mergeNew, NEWS_ACCESS, withNew } from "./banners.js";
import { giftPage } from "../shared/hoyo.js";
import { getLang, translate } from "../shared/i18n.js";
import { analyze, createFindBanner, createIsUp, groupByBanner, summarize } from "./pity.js";
import {
  addFile,
  addOfficial,
  countAll,
  createBackup,
  emptyLog,
  POOLS,
  readFile,
  recordsOf,
  timezoneOf,
} from "./wishdata.js";
import { getAuthkey, getWishes, WISH_ACCESS } from "./wishes.js";
import { createFind, fetchItemTable } from "./wishitems.js";
import { createParts } from "./wishview.js";

// 祈願日誌的分頁。更新在這裡執行，不受 service worker 停止影響。
const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
const logKey = (uid) => `wishes:${uid}`;
const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 3 * 60 * 60 * 1000;
const LIMITED = ["301", "302"]; // 一直都有新卡池的池
const DATED = [...LIMITED, "500"]; // 有分期的池
const PAGE_SIZE = 10;
const RECENT = 3; // 首頁顯示幾期卡池
const RECENT_FIVES = 5;

// 過去的卡池，用來分期和判斷歪不歪。整理的工具和來源寫在檔案裡
const builtIn = await (await fetch("banners.json")).json();
let banners = builtIn; // 加上後來補的新卡池
let itemTable = []; // 物品的編號、名稱和圖示
let find = createFind(itemTable, banners.names);

let lang = await getLang();
const t = (key, params) => translate(lang, key, params);

let roles = []; // 登入中的角色，加上存有紀錄的角色
const accountUids = new Set(); // 帳號裡的角色，刪除紀錄後仍留在選單
let uid = null; // 目前顯示的角色
let log = emptyLog();
let message = null; // { status, key, params? }
let progress = null; // 更新途中：{ pool, count }
let busy = false;
let showUid = false;
let fivePool = ""; // 五星紀錄只看哪一池，空的是全部
let page = 1; // 五星紀錄或卡池清單的第幾頁
const opened = new Set(); // 展開的卡池
let waitingRole = null; // 更新途中小視窗要求顯示的角色，結束後再切換

const currentRole = () => roles.find((role) => role.uid === uid);
const pluginError = (error) => ({
  status: "error",
  key: "pluginError",
  params: { reason: error.message },
});

// ---- 畫面 ----

const regionName = ({ region, regionName: official }) => t(region) ?? official ?? "";

/** 隱藏 UID 時仍顯示最後 3 碼，才分得出是哪個角色。 */
const uidText = (id) => `UID ${showUid ? id : `*****${id.slice(-3)}`}`;

function roleText(role) {
  const parts = [regionName(role), uidText(role.uid)];
  return t("wishRole", { name: role.nickname || t("wishUnnamed"), details: parts });
}

function showRoles() {
  const options = roles.map((role) => new Option(roleText(role), role.uid));
  $("role").replaceChildren(...(options.length ? options : [new Option(t("noRoles"), "")]));
  $("role").value = uid ?? "";
  $("role").disabled = busy || !roles.length;
}

function showMessage() {
  const shown = progress
    ? { key: "wishProgress", params: { pool: t("wishPools")[progress.pool], count: progress.count } }
    : message;
  $("message").hidden = !shown;
  $("message").className = { success: "ok", error: "bad", login: "bad" }[shown?.status] ?? "";
  const texts = shown ? [t(shown.key, shown.params), shown.partial && t("wishPartial")] : [];
  $("message-text").textContent = texts.filter(Boolean).join(lang === "zh" ? "。" : ". ");
  $("login").hidden = shown?.status !== "login";
}

/** 左邊選單選的頁面：home、five、all 或祈願池。寫在網址，重新整理後維持原樣。 */
function currentView() {
  const view = location.hash.slice(1);
  return ["five", "all", ...POOLS].includes(view) ? view : "home";
}

/** 依目前的紀錄算出每一池的內容。 */
function calculate() {
  const findBanner = createFindBanner(banners, timezoneOf(currentRole()?.region));
  const isUp = createIsUp(banners, findBanner);
  const pools = {};
  for (const pool of POOLS) {
    const records = recordsOf(log, pool);
    const gaps = log.gaps.filter((gap) => gap.pool === pool);
    const result = analyze(pool, records, gaps, isUp);
    const byRecord = new Map(result.fives.map((five) => [five.record, five]));
    const groups = groupByBanner(pool, records, findBanner).map((group) => ({
      ...group,
      pool,
      fives: group.records.map((record) => byRecord.get(record)).filter(Boolean),
    }));
    pools[pool] = { ...result, records, groups };
  }
  return pools;
}

const newestFirst = (a, b) => b.records[0].time.localeCompare(a.records[0].time);
// 同一次十連的時間相同，要維持原本的順序
const newestFive = ([a], [b]) => b.record.time.localeCompare(a.record.time);

function showHome(pools, parts) {
  const { averageText, box, bannerCard, fiveRow, pityBox } = parts;
  const shown = POOLS.filter((pool) => pool !== "100" || pools[pool].records.length);
  $("pools").replaceChildren(...shown.map((pool) => pityBox(pool, pools[pool].records, pools[pool])));
  const { average } = summarize(POOLS.flatMap((pool) => pools[pool].fives));
  const stars = (rank) =>
    POOLS.flatMap((pool) => pools[pool].records.filter((record) => record.rank === rank))
      .length.toLocaleString();
  $("totals").replaceChildren(
    box(t("wishTotal"), countAll(log).toLocaleString(), t("wishPulls")),
    box(t("wishTotalFive"), stars(5), t("wishItems")),
    box(t("wishAverage"), averageText(average), average !== null && t("wishPulls")),
    box(t("wishTotalFour"), stars(4), t("wishItems")),
  );
  const recent = DATED.flatMap((pool) => pools[pool].groups).sort(newestFirst).slice(0, RECENT);
  $("recent").replaceChildren(...recent.map((group) => bannerCard(group, opened)));
  const latest = POOLS.flatMap((pool) => pools[pool].fives.map((item) => [item, pool]))
    .sort(newestFive)
    .slice(0, RECENT_FIVES);
  $("recent-fives").replaceChildren(...latest.map(([item, pool]) => fiveRow(item, pool)));
  $("recent-title").hidden = !recent.length;
  $("recent-fives-title").hidden = $("recent-fives").hidden = !latest.length;
}

/** 取出目前這一頁的內容，並更新換頁的按鈕。 */
function pageOf(list, pager) {
  const count = Math.ceil(list.length / PAGE_SIZE);
  page = Math.max(1, Math.min(page, count));
  $("pager").replaceChildren(...pager(page, count));
  return list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

function showFives(pools, { element, fiveRow, pager }) {
  const used = POOLS.filter((pool) => pools[pool].fives.length);
  if (!used.includes(fivePool)) fivePool = "";
  $("filters").replaceChildren(
    ...["", ...used].map((pool) => {
      const button = element("button", "chip", pool ? t("wishShort")[pool] : t("wishAll"));
      button.type = "button";
      button.dataset.pool = pool;
      button.setAttribute("aria-pressed", pool === fivePool);
      return button;
    }),
  );
  const list = used
    .filter((pool) => !fivePool || pool === fivePool)
    .flatMap((pool) => pools[pool].fives.map((item) => [item, pool]))
    .sort(newestFive);
  $("fives").replaceChildren(...pageOf(list, pager).map(([item, pool]) => fiveRow(item, pool)));
  $("fives").hidden = $("five-note").hidden = !list.length;
  $("no-fives").hidden = list.length > 0;
}

function showBanners(pools, view, { bannerCard, pager }) {
  // 常駐和新手各只有一張，放在最後
  const dated = DATED.flatMap((pool) => (view === "all" || view === pool ? pools[pool].groups : []));
  const others = POOLS.filter((pool) => !DATED.includes(pool) && (view === "all" || view === pool));
  const list = [...dated.sort(newestFirst), ...others.flatMap((pool) => pools[pool].groups)];
  $("banners").replaceChildren(...pageOf(list, pager).map((group) => bannerCard(group, opened)));
  $("no-banners").hidden = list.length > 0;
}

function showPage() {
  const pools = calculate();
  const view = currentView();
  const total = countAll(log);
  const sum = (pick) => POOLS.reduce((count, pool) => count + pick(pools[pool]).length, 0);
  for (const link of document.querySelectorAll("nav a")) {
    const name = link.hash.slice(1);
    if (name === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
    const count = { home: "", five: sum(({ fives }) => fives), all: sum(({ groups }) => groups) };
    link.querySelector("small").textContent = total ? (count[name] ?? pools[name].groups.length) : "";
  }
  // 新手祈願只有玩過的人才有
  $("nav-100").hidden = !pools[100].records.length;
  $("title").textContent = t({ home: "wishHome", five: "wishFives", all: "wishAllBanners" }[view] ?? "wishPools");
  if (POOLS.includes(view)) $("title").textContent = t("wishPools")[view];
  const parts = createParts({ t, lang, find, names: banners.names });
  const shown = { home: "home", five: "five-page" }[view] ?? "banner-page";
  for (const id of ["home", "five-page", "banner-page"]) $(id).hidden = !total || id !== shown;
  $("pager").replaceChildren();
  if (!total) return;
  if (view === "home") showHome(pools, parts);
  else if (view === "five") showFives(pools, parts);
  else showBanners(pools, view, parts);
}

function show() {
  const total = countAll(log);
  const role = currentRole();
  showRoles();
  showMessage();
  $("update").disabled = busy || !role;
  $("update-label").textContent = t(progress ? "wishUpdating" : "wishUpdate");
  $("manage").disabled = $("import").disabled = $("empty-import").disabled = busy;
  $("export").disabled = $("remove").disabled = busy || !total;
  $("manager-role").textContent = role ? roleText(role) : "";
  // 還沒從官方更新過時，顯示匯入的時間
  const time = log.updated ?? log.imported;
  $("updated").hidden = !time;
  $("updated").textContent = time
    ? t(log.updated ? "updated" : "wishImportedAt", {
        time: new Date(time).toLocaleString(lang === "zh" ? "zh-TW" : "en-US", {
          dateStyle: "short",
          timeStyle: "short",
          hourCycle: "h23",
        }),
      })
    : "";
  $("empty").hidden = total > 0;
  $("empty-hint").textContent = t(progress ? "wishEmptyReading" : "wishEmptyHint");
  $("empty-points").replaceChildren(
    ...t("wishEmptyPoints").map((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }),
  );
  showPage();
  $("gaps").hidden = !log.gaps.length;
  $("gaps").textContent = log.gaps
    .map(({ pool, from, to }) =>
      t("wishGap", { pool: t("wishPools")[pool], from: from.slice(0, 10), to: to.slice(0, 10) }),
    )
    .join("\n");
}

function showLanguage() {
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  document.title = `${t("wishLog")} · ${t("appName")}`;
  $("guide-list").replaceChildren(...t("wishGuideItems").map(guideItem));
  for (const element of document.querySelectorAll("[data-text]")) {
    element.textContent = t(element.dataset.text);
  }
  for (const element of document.querySelectorAll("nav [data-pool]")) {
    element.textContent = t("wishShort")[element.dataset.pool];
  }
  $("role").setAttribute("aria-label", t("wishRoleLabel"));
  $("help").title = t("wishGuide");
  $("help").setAttribute("aria-label", t("wishGuide"));
  const other = lang === "zh" ? "Switch to English" : "切換為中文";
  $("lang").title = other;
  $("lang").setAttribute("aria-label", other);
  showTheme();
  show();
}

/** 使用說明的一段。points 是 [名稱, 說明] 的清單，link 是 [文字, 網址]。 */
function guideItem({ title, text, points = [], link }) {
  const create = (tag, ...content) => {
    const element = document.createElement(tag);
    element.append(...content);
    return element;
  };
  const section = create("section", create("h3", title), create("p", text));
  if (points.length) {
    section.append(create("ul", ...points.map(([name, note]) => create("li", create("b", name), note))));
  }
  if (link) {
    const anchor = create("a", link[0]);
    Object.assign(anchor, { href: link[1], target: "_blank", rel: "noreferrer" });
    section.lastChild.append(" ", anchor);
  }
  return section;
}

function showTheme() {
  const label = t(document.documentElement.dataset.theme === "dark" ? "toLight" : "toDark");
  $("theme").title = label;
  $("theme").setAttribute("aria-label", label);
}

// ---- 資料 ----

async function readLog(id) {
  const key = logKey(id);
  return { ...emptyLog(), ...(await store.get(key))[key] };
}

/** 讀取最新的資料、修改後存回去。change 收到目前的資料，回傳要存的資料。 */
function changeLog(role, change) {
  // 可能同時開了兩個分頁，輪流修改才不會互相覆蓋
  return navigator.locks.request("wish-log", async () => {
    const next = change(await readLog(role.uid));
    const { wishRoles = {} } = await store.get("wishRoles");
    const { region, regionName: name, nickname } = { ...wishRoles[role.uid], ...role };
    const entry = { uid: role.uid, region, regionName: name, nickname };
    await store.set({
      [logKey(role.uid)]: next,
      wishRoles: { ...wishRoles, [role.uid]: entry },
    });
    if (role.uid === uid) log = next;
    return next;
  });
}

let choosing = 0;
async function chooseRole(next) {
  const request = ++choosing;
  const loaded = next ? await readLog(next) : emptyLog();
  if (request !== choosing) return; // 期間又換了角色
  if (uid !== next) page = 1;
  uid = next;
  log = loaded;
  message = null;
  // 重新整理後維持同一個角色，還沒有紀錄的角色也一樣
  if (uid) sessionStorage.setItem("role", JSON.stringify(currentRole()));
  else sessionStorage.removeItem("role");
  show();
  loadExtras();
}

/** 重新讀取目前角色的資料，其他分頁可能改過。 */
async function refresh() {
  const id = uid;
  if (!id) return;
  const latest = await readLog(id);
  if (id !== uid) return; // 期間換了角色
  log = latest;
  show();
}

/** 更新或匯入結束。期間其他分頁的修改沒有顯示，所以要重新讀取。 */
async function finish(result) {
  busy = false;
  progress = null;
  message = result;
  await refresh();
  show();
  const role = waitingRole;
  waitingRole = null;
  await openRole(role);
  if (role && result?.key === "wishRemoved") {
    message = result; // 換了角色，仍要知道已經刪除
    show();
  }
  loadExtras();
}

function addRoles(list, isAccount) {
  for (const role of list) {
    if (!role?.uid) continue;
    if (isAccount) accountUids.add(role.uid);
    const index = roles.findIndex((item) => item.uid === role.uid);
    if (index < 0) roles.push(role);
    else roles[index] = { ...roles[index], ...role };
  }
}

// ---- 卡池和物品的資料 ----

let usedBanners = "null";
function useBanners(extra) {
  const text = JSON.stringify(extra ?? null);
  if (text === usedBanners) return;
  usedBanners = text;
  banners = withNew(builtIn, extra);
  find = createFind(itemTable, banners.names);
}

/** 更新物品的編號和圖示。缺少時只影響圖示，不影響紀錄。有新卡池時也要更新。 */
async function loadItems(isNeeded) {
  const { wishItems } = await store.get("wishItems");
  itemTable = wishItems?.list ?? [];
  find = createFind(itemTable, banners.names);
  const names = POOLS.flatMap((pool) => recordsOf(log, pool)).map(({ name }) => name);
  const isMissing = !itemTable.length || names.some((name) => !find(name).id);
  // 有些物品可能一直查不到，所以一天只下載一次
  const isFresh = itemTable.length && Math.abs(Date.now() - wishItems.time) < DAY_MS;
  if (isFresh || !(isMissing || isNeeded)) return;
  await downloadItems();
}

/** 下載對照表，回傳是否成功。 */
async function downloadItems() {
  const list = await fetchItemTable().catch(() => null);
  if (!list?.length) return false;
  itemTable = list;
  find = createFind(itemTable, banners.names);
  await store.set({ wishItems: { time: Date.now(), list } });
  return true;
}

/** 沒有目前的卡池時，讀取新的。一天最多一次，有新卡池的紀錄時是三小時，剛取得官方公告的權限時再讀一次。 */
async function loadBanners() {
  const { newBanners } = await store.get("newBanners");
  useBanners(newBanners?.data);
  const hasNews = await chrome.permissions.contains({ origins: [NEWS_ACCESS] });
  // ennead 沒有名稱和圖片，之後能讀到官方公告時再換掉
  const isPlain = newBanners?.data && !newBanners.data.official && banners !== builtIn;
  if (!isOutdated(banners) && !(isPlain && hasNews && isOutdated(builtIn))) return;
  // 已經有新卡池的紀錄時，不用等一天
  const isWaiting = LIMITED.some((pool) => {
    const [newest] = recordsOf(log, pool);
    const kind = pool === "301" ? "characters" : "weapons";
    return newest && newest.time > banners[kind].at(-1).end;
  });
  const wait = isWaiting ? RETRY_MS : DAY_MS;
  const tried = newBanners && Math.abs(Date.now() - newBanners.time) < wait;
  if (tried && (newBanners.hasNews || !hasNews)) return;
  await loadItems(true);
  // 每次都從內建的資料接著讀，中間不會漏掉
  const data = await getNewBanners(builtIn, hasNews, (name) => itemTable.find(([, zh]) => zh === name)?.[2]);
  const keep = mergeNew(newBanners?.data, data);
  await store.set({ newBanners: { time: Date.now(), hasNews, data: keep } });
  useBanners(keep);
}

let loading = null;
/** 補上需要的資料後重畫。同時只執行一次，失敗時維持目前的畫面。 */
function loadExtras() {
  if (!countAll(log)) return null; // 還沒有紀錄，不需要連線
  loading ??= (async () => {
    const before = [itemTable.length, banners];
    await loadItems();
    await loadBanners();
    // 沒有變化就不重畫，正在用鍵盤操作時才不會中斷
    if (before[0] !== itemTable.length || before[1] !== banners) show();
  })()
    .catch((error) => console.warn(error))
    .finally(() => (loading = null));
  return loading;
}

// ---- 更新 ----

async function runUpdate(role, allowed, stored) {
  if (!(await allowed)) return { status: "error", key: "wishDenied" };
  // 每次都重新確認登入的帳號，避免讀到別的帳號
  const reply = await chrome.runtime.sendMessage({ type: "roles" });
  if (!reply?.roles) return reply?.error ?? reply ?? { status: "error", key: "noReply" };
  const signedIn = reply.roles.find((item) => item.uid === role.uid);
  if (!signedIn) return { status: "login", key: "wishOtherAccount" };
  addRoles(reply.roles, true);

  const authkey = await getAuthkey(signedIn);
  const added = [];
  for (const pool of POOLS) {
    progress = { pool, count: added.length };
    show();
    const { synced } = (await readLog(role.uid)).pools[pool] ?? {};
    const result = await getWishes(authkey, pool, {
      uid: role.uid,
      lang,
      until: synced,
      onPage: (count) => {
        progress = { pool, count: added.length + count };
        showMessage();
      },
    });
    // 整個祈願池讀完才儲存。途中關閉分頁時，只需要重讀這一池
    await changeLog(signedIn, (saved) => {
      const merged = addOfficial(saved, pool, result);
      added.push(...merged.added);
      return merged.log;
    });
    stored.push(pool);
  }
  await changeLog(signedIn, (saved) => ({ ...saved, updated: Date.now() }));
  if (!added.length) return { status: "success", key: "wishNoNew" };
  const five = added.filter(({ rank }) => rank === 5).length;
  return { status: "success", key: "wishUpdated", params: { count: added.length, five } };
}

async function update() {
  const role = currentRole();
  if (busy || !role) return;
  // 要求權限必須緊接在使用者的點擊之後
  // 官方公告只用來顯示新的卡池，沒有允許時仍然可以更新紀錄
  const allowed = chrome.permissions
    .request({ origins: [...WISH_ACCESS.origins, NEWS_ACCESS] })
    .then((all) => all || chrome.permissions.contains(WISH_ACCESS))
    .catch(() => false);
  busy = true;
  message = null;
  show();
  const stored = []; // 已經讀完並存好的祈願池
  let result;
  try {
    result = await navigator.locks.request("wish-update", { ifAvailable: true }, (lock) =>
      lock ? runUpdate(role, allowed, stored) : { status: "error", key: "wishBusy" },
    );
  } catch (error) {
    result = { ...(error.result ?? pluginError(error)), partial: stored.length > 0 };
  }
  await finish(result);
}

// ---- 匯出、匯入和刪除 ----

/** 下載紀錄檔。entries 是 [角色, 紀錄] 的清單，回傳完成的訊息。 */
function saveFile(entries) {
  const findId = (name) => find(name).id;
  const text = createBackup(entries, chrome.runtime.getManifest().version, findId);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = `genshin-wishes_${new Date().toLocaleDateString("sv")}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60 * 1000);
  const count = entries.reduce((sum, [, records]) => sum + countAll(records), 0);
  return { status: "success", key: "wishExported", params: { count } };
}

function exportFile() {
  $("manager").close();
  message = saveFile([[currentRole(), log]]);
  show();
}

/** 打開詢問的視窗，按下同意的按鈕時回傳 true。 */
function ask(dialog) {
  dialog.returnValue = "no";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true });
  });
}

function confirmImport(list) {
  const names = list.map((role) => `${regionName(role)} ${uidText(role.uid)}`);
  $("confirm-text").textContent = t("wishOtherRole", { names });
  return ask($("confirm"));
}

/**
 * 讀取檔案。需要用編號補名稱或星級，對照表卻沒有時，下載新的再讀一次。
 * 下載失敗就不匯入，否則會存下認不出的名稱，之後也不會再補。
 */
async function readRecords(text) {
  if (!itemTable.length) {
    itemTable = (await store.get("wishItems")).wishItems?.list ?? []; // 還沒有紀錄的頁面不會先讀
    find = createFind(itemTable, banners.names);
  }
  let isMissing = false;
  const findItem = (id) => {
    const [, name, , , rank] = itemTable.find(([itemId]) => itemId === id) ?? [];
    if (!rank) isMissing = true; // 舊版存的對照表沒有星級
    return rank && { name, rank };
  };
  const result = readFile(text, findItem);
  if (!isMissing) return result;
  if (!(await downloadItems())) return { error: { status: "error", key: "wishItemsDown" } };
  return readFile(text, findItem);
}

async function importFile(file) {
  const { accounts, error } = await readRecords(await file.text());
  if (error) return error;
  // 紀錄會存到檔案裡的 UID。不是登入的角色，也不是日誌裡已經有的角色時，先問過再匯入
  const others = accounts.filter((account) => !roles.some((role) => role.uid === account.uid));
  if (others.length && !(await confirmImport(others))) return null;
  let added = 0;
  for (const account of accounts) {
    const role = { uid: account.uid, region: account.region };
    await changeLog(role, (saved) => {
      const merged = addFile(saved, account.records, account.gaps);
      added += merged.added;
      return { ...merged.log, imported: Date.now() };
    });
    addRoles([role]);
  }
  const [first] = accounts;
  if (!accounts.some((account) => account.uid === uid)) await chooseRole(first.uid);
  return added
    ? { status: "success", key: "wishImported", params: { count: added } }
    : { status: "success", key: "wishNothingNew" };
}

/** 刪除這些角色的紀錄。counts 是詢問時的 { uid: 抽數 }，期間有變動就不刪除，回傳 false；否則回傳刪除的抽數。 */
function removeLogs(counts) {
  const uids = Object.keys(counts);
  return navigator.locks.request("wish-log", async () => {
    const logs = await Promise.all(uids.map(readLog));
    const latest = logs.map(countAll);
    // 已經是 0 抽時，是另一個分頁先刪除了，不用再問
    if (uids.some((id, index) => latest[index] && latest[index] !== counts[id])) return false;
    const { wishRoles = {} } = await store.get("wishRoles");
    for (const id of uids) delete wishRoles[id];
    // 先一起清空再移除。途中關閉分頁時，不會留下刪不掉的角色
    const empty = Object.fromEntries(uids.map((id) => [logKey(id), emptyLog()]));
    await store.set({ wishRoles, ...empty });
    await store.remove(uids.map(logKey));
    return latest.reduce((sum, count) => sum + count, 0);
  });
}

/** 詢問要刪除哪些紀錄，回傳 { uid: 抽數 }，取消時回傳 null。有其他角色的紀錄時，可以一起選。 */
async function askRemove(role, note) {
  const { wishRoles = {} } = await store.get("wishRoles");
  const current = { role, count: countAll(await readLog(role.uid)) };
  const others = [];
  for (const other of Object.values(wishRoles)) {
    if (other.uid === role.uid) continue;
    const count = countAll(await readLog(other.uid));
    if (count) others.push({ role: other, count });
  }
  const describe = (item) => ({ role: roleText(item.role), count: item.count.toLocaleString() });
  $("remover-text").textContent = t("wishRemoveAsk", describe(current));
  $("others").hidden = !others.length;
  $("with-others").checked = false;
  $("others-text").textContent = t("wishRemoveOthers", { count: others.length });
  $("others-list").textContent = others.map((item) => t("wishRemoveOther", describe(item))).join("\n");
  $("backup-message").textContent = note;
  $("backup-message").className = "bad"; // 一開始只會是「還沒有刪除」的說明
  const chosen = () => [current, ...($("with-others").checked ? others : [])];
  $("backup").onclick = async () => {
    const entries = chosen().map(async (item) => [item.role, await readLog(item.role.uid)]);
    const { params } = saveFile(await Promise.all(entries));
    $("backup-message").textContent = t("wishBackupStarted", params);
    $("backup-message").className = "ok";
  };
  if (!(await ask($("remover")))) return null;
  return Object.fromEntries(chosen().map((item) => [item.role.uid, item.count]));
}

/** 先問過再刪除。 */
async function removeRecords() {
  const role = currentRole();
  let counts;
  let removed = false;
  while (removed === false) {
    counts = await askRemove(role, counts ? t("wishRemoveChanged") : "");
    if (!counts) return null;
    // 另一個分頁正在更新時不能刪除，否則會留下不完整的紀錄
    removed = await navigator.locks.request("wish-update", { ifAvailable: true }, (lock) =>
      lock ? removeLogs(counts) : null,
    );
    if (removed === null) return { status: "error", key: "wishBusy" };
  }
  roles = roles.filter((item) => !(item.uid in counts) || accountUids.has(item.uid));
  await chooseRole(currentRole()?.uid ?? roles[0]?.uid ?? null);
  page = 1;
  return { status: "success", key: "wishRemoved", params: { count: removed.toLocaleString() } };
}

/** 執行匯入或刪除，期間不能做其他操作。 */
async function run(action) {
  if (busy) return;
  busy = true;
  message = null;
  show();
  let result;
  try {
    result = await action();
  } catch (error) {
    result = pluginError(error);
  }
  await finish(result);
}

// ---- 操作 ----

$("update").addEventListener("click", update);
$("role").addEventListener("change", () => chooseRole($("role").value));
$("login").addEventListener("click", () => chrome.tabs.create({ url: giftPage(lang) }));
$("filters").addEventListener("click", ({ target }) => {
  const button = target.closest("button");
  if (!button) return;
  fivePool = button.dataset.pool;
  page = 1;
  showPage();
  $("filters").querySelector(`[data-pool="${fivePool}"]`).focus();
});
$("pager").addEventListener("click", ({ target }) => {
  const button = target.closest("button");
  if (!button) return;
  page = Number(button.dataset.page);
  showPage();
  scrollTo(0, 0);
  $("pager").querySelector("[aria-current]").focus({ preventScroll: true });
});
addEventListener("hashchange", () => {
  page = 1;
  showPage();
  scrollTo(0, 0);
});
$("export").addEventListener("click", exportFile);
$("help").addEventListener("click", () => $("guide").showModal());
$("manage").addEventListener("click", () => $("manager").showModal());
$("import").addEventListener("click", () => {
  $("manager").close();
  $("file").click();
});
$("empty-import").addEventListener("click", () => $("file").click());
$("remove").addEventListener("click", () => {
  $("manager").close();
  run(removeRecords);
});
$("file").addEventListener("change", async () => {
  const [file] = $("file").files;
  $("file").value = ""; // 之後可以再選同一個檔案
  if (file) await run(() => importFile(file));
});
$("lang").addEventListener("click", async () => {
  lang = lang === "zh" ? "en" : "zh";
  showLanguage();
  await store.set({ lang });
});
$("theme").addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  showTheme();
});

// 小視窗要求顯示的角色。日誌已經打開時，也會切換過去
async function openRole(role) {
  if (!role?.uid) return;
  if (busy) {
    waitingRole = role;
    return;
  }
  await chrome.storage.session.remove("wishRole");
  addRoles([role], true);
  await chooseRole(role.uid);
}
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === "session" && changes.wishRole) await openRole(changes.wishRole.newValue);
  if (area !== "local") return;
  if (changes.newBanners?.newValue) {
    const before = banners;
    useBanners(changes.newBanners.newValue.data);
    if (banners !== before) show();
  }
  if (changes.showUid) {
    showUid = changes.showUid.newValue;
    showRoles();
  }
  // 另一個分頁匯入或刪除了其他角色的紀錄
  if (changes.wishRoles) {
    const { oldValue = {}, newValue = {} } = changes.wishRoles;
    const isGone = (id) => oldValue[id] && !newValue[id] && !accountUids.has(id);
    roles = roles.filter((role) => !isGone(role.uid) || (busy && role.uid === uid));
    addRoles(Object.values(newValue));
    if (uid && !currentRole()) await chooseRole(roles[0]?.uid ?? null);
    else showRoles();
  }
  // 另一個分頁更新了同一個角色
  if (changes[logKey(uid)] && !busy) await refresh();
});

const saved = await store.get(["savedRole", "wishRoles", "showUid"]);
const { wishRole } = await chrome.storage.session.get("wishRole");
showUid = saved.showUid ?? false;
const lastRole = JSON.parse(sessionStorage.getItem("role"));
addRoles([...Object.values(saved.wishRoles ?? {}), lastRole]);
addRoles([saved.savedRole, wishRole], true);
await chrome.storage.session.remove("wishRole");
await chooseRole((wishRole ?? lastRole ?? saved.savedRole ?? roles[0])?.uid ?? null);
showLanguage();

// 沒登入時仍然可以看存下來的紀錄，所以查不到角色時不顯示錯誤
const reply = await chrome.runtime.sendMessage({ type: "roles" }).catch(() => null);
if (reply?.roles) {
  addRoles(reply.roles, true);
  if (!uid) await chooseRole(roles[0].uid);
  else show();
}