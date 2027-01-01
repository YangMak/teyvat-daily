import { ABYSS_STAR, ICONS, PRIMOGEM, stygianBadge, theaterBadge } from "../features/events.js";
import { classify, getRedeemAlert, giftPage, pickRole, rememberRole } from "../shared/hoyo.js";
import { checkinPage, getCheckinAlert } from "../features/hoyolab.js";
import { getLang, translate, translateAll } from "../shared/i18n.js";
import { findItem, itemIcon } from "../shared/items.js";
import { currentResin, NOTES_PAGE } from "../features/notes.js";
import {
  elementUrl,
  ENKA_ACCESS,
  findCharacter,
  parseUid,
  pictureUrl,
  playerPage,
  regionOf,
} from "../features/players.js";

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;

let lang = await getLang();
const t = (key, params) => translate(lang, key, params);

// 目前顯示的狀態，切換語言時用來重新顯示
let roles = null;
let savedRole = null; // 上次的角色，角色還沒讀到或未登入時使用
let account = { key: "loading", state: "" };
let message = null;
let checking = false;
let checkin = null; // 簽到狀態與紀錄
let checkinPages = 1; // 已載入幾頁簽到紀錄
let checkinResult = null;
let checkinAlert = null; // 簽到需要使用者處理的原因：captcha、login
let redeemAlert = false; // 兌換的登入是否過期
let newCheckin; // 上次自動簽到成功的時間
let newRedeems = {}; // 每個角色上次自動兌換成功的時間
let seen = {}; // 已經看過的時間：{ checkin 或 UID: { tab, records } }
let autoCheckingIn = false;
let notes = null; // 即時便箋：{ uid, notes?, error? }
let notesLoading = null; // 正在查詢的 UID
let calendar = null; // 活動日曆：{ uid, events?, time?, error? }
let calendarLoading = null; // 正在查詢的 UID
let calendarWanted = false; // 查詢途中打開了活動頁，查完再確認一次是否夠新
let seenEvents = {}; // 每個角色上次打開活動頁時有哪些活動
let player = null; // 正在查看的玩家：{ data, error? }
let playerMessage = null;
let exporting = false; // 正在匯出角色資料
let exportResult = null; // 上次匯出的結果：{ uid, status, key, params? }
let myPlayers = {}; // 自己的角色上次查到的資料
let favorites = []; // 收藏的玩家，依顯示順序：{ data, remark, removed? }
let characters = null; // 角色名稱與圖示的對照表
let showUid = false; // 預設隱藏，避免截圖時不小心露出
let notices = "all"; // 通知程度：all、minimal、off
let latestVersion = null; // GitHub 上最新的版本

const formatTime = (time) =>
  new Date(time).toLocaleString(lang === "zh" ? "zh-TW" : "en-US", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

const pluginError = (error) => ({
  status: "error",
  key: "pluginError",
  params: { reason: error.message },
});

function showMessage(result) {
  message = result;
  $("message").hidden = !result;
  $("message").textContent = result ? t(result.key, result.params) : "";
  $("message").className = result?.status === "success" ? "ok" : result?.status ? "bad" : "";
}

// 登入狀態；沒登入時可以點，會開啟對應的登入頁
function showLogin(button, key, state) {
  button.textContent = t(key);
  button.className = state;
  button.disabled = key !== "signedOut";
}

function showAccount(key, state) {
  account = { key, state };
  showLogin($("account"), key, state);
}

// ---- 紀錄 ----

function rewardList(rewards, itemTable) {
  const list = document.createElement("div");
  list.className = "rewards";
  for (const { name, count } of rewards) {
    const found = findItem(itemTable, name);
    const chip = document.createElement("span");
    if (found) {
      const icon = document.createElement("img");
      icon.alt = "";
      icon.referrerPolicy = "no-referrer";
      icon.addEventListener("error", () => icon.remove());
      icon.src = found.icon;
      chip.append(icon);
    }
    // 來源提供的就是英文名稱
    const label = lang === "zh" && found ? found.label : name;
    chip.append(`${label} ×${count.toLocaleString("en-US")}`);
    list.append(chip);
  }
  return list;
}

// 0.4.0 以前的紀錄直接存中文，改用回應代碼找出對應的文字
function entryText(entry) {
  const known = entry.key ? entry : classify({ retcode: entry.retcode });
  return !entry.key && known.key === "unknown" ? entry.text : t(known.key, known.params);
}

const roleText = ({ nickname, region, regionName, uid }) =>
  t("role", { name: nickname, region: t(region) ?? regionName, uid: showUid ? uid : "*****" });

const currentRole = () =>
  roles ? roles.find((role) => role.uid === $("role").value) : savedRole;

const hasRewards = (entry, rewards) => Object.hasOwn(rewards, entry.code.toUpperCase());

async function showHistory() {
  const {
    history = [],
    rewards = {},
    items: itemTable,
  } = await store.get(["history", "rewards", "items"]);
  // 只列出目前角色的紀錄；不知道是哪個角色時全部列出
  const role = currentRole();
  const shown = role ? history.filter((entry) => entry.uid === role.uid) : history;
  const items = shown.slice(0, 30).map((entry) => {
    const item = document.createElement("li");
    const time = document.createElement("time");
    time.textContent = formatTime(entry.time);
    const code = document.createElement("strong");
    code.textContent = entry.code;
    const text = document.createElement("div");
    if (entry.status === "success") text.className = "ok";
    text.textContent = entry.auto ? t("autoEntry", { text: entryText(entry) }) : entryText(entry);
    item.append(time, code, text);
    if (entry.status === "success" && hasRewards(entry, rewards)) {
      item.append(rewardList(rewards[entry.code.toUpperCase()], itemTable));
    }
    return item;
  });
  if (!items.length) {
    const empty = document.createElement("li");
    empty.textContent = t("noHistory");
    items.push(empty);
  }
  $("history").replaceChildren(...items);
}

// 補上舊紀錄或手動兌換缺少的獎勵內容
async function fillRewards() {
  const { history = [], rewards = {}, items } = await store.get(["history", "rewards", "items"]);
  const successes = history.filter((entry) => entry.status === "success");
  if (successes.some((entry) => !items || !hasRewards(entry, rewards))) {
    await chrome.runtime.sendMessage({ type: "rewards" });
  }
}

// ---- 自動兌換 ----

function statusText(lastCheck) {
  if (checking) return t("checking");
  if (!lastCheck) return t("neverChecked");
  const text = lastCheck.messages ? translateAll(lang, lastCheck.messages) : lastCheck.text;
  return t("lastCheck", { time: formatTime(lastCheck.time), text });
}

async function showAuto() {
  const { autoEnabled = false, lastCheck } = await store.get(["autoEnabled", "lastCheck"]);
  $("auto").checked = autoEnabled;
  $("status").textContent = statusText(lastCheck);
  await showCountdown();
}

async function showCountdown() {
  const alarm = await chrome.alarms.get("check-codes");
  const seconds = Math.ceil(((alarm?.scheduledTime ?? 0) - Date.now()) / 1000);
  if (!$("auto").checked) {
    $("countdown").textContent = t("off");
  } else if (seconds <= 0) {
    $("countdown").textContent = t("soon");
  } else {
    const parts = [seconds / 3600, (seconds / 60) % 60, seconds % 60];
    $("countdown").textContent = parts
      .map((part) => String(Math.floor(part)).padStart(2, "0"))
      .join(":");
  }
}

async function check(manual) {
  $("check").disabled = true;
  checking = true;
  $("status").textContent = t("checking");
  try {
    await chrome.runtime.sendMessage({ type: "check", manual });
  } finally {
    checking = false;
    $("check").disabled = false;
    await showAuto();
  }
}

// ---- 角色 ----

function showRoles(uid) {
  if (!roles) {
    const text = savedRole
      ? roleText(savedRole)
      : t(account.key === "loading" ? "loading" : "noRoles");
    $("role").replaceChildren(new Option(text));
    $("uid-toggle").hidden = !savedRole;
    return;
  }
  const options = roles.map((role) => new Option(roleText(role), role.uid));
  if (!uid) options.unshift(new Option(t("chooseRole"), ""));
  $("role").replaceChildren(...options);
  $("role").value = uid;
}

function showUidState() {
  document.documentElement.dataset.uid = showUid ? "shown" : "hidden";
  const label = t(showUid ? "hideUid" : "showUid");
  $("uid-toggle").title = label;
  $("uid-toggle").setAttribute("aria-label", label);
}

$("uid-toggle").addEventListener("click", async () => {
  showUid = !showUid;
  showUidState();
  showRoles(roles ? $("role").value : "");
  showPlayer();
  await store.set({ showUid });
});

// 角色改變後更新紀錄，並記住角色供下次開啟時使用
async function roleChanged() {
  const role = currentRole();
  if (!$("panel-notes").hidden) loadNotes();
  showMyPlayer();
  showPlayer();
  showDots();
  await Promise.all([role && store.set({ savedRole: role }), showHistory()]);
}

async function loadRoles() {
  const reply = await chrome.runtime.sendMessage({ type: "roles" });
  if (!reply?.roles) {
    const error = reply?.error ?? reply ?? { status: "error", key: "noReply" };
    const needLogin = error.status === "login";
    showAccount(needLogin ? "signedOut" : "offline", "bad");
    showRoles("");
    $("login").hidden = !needLogin;
    if (!needLogin) showMessage(error);
    showNotes();
    return;
  }
  roles = reply.roles;
  showAccount("signedIn", "ok");
  $("uid-toggle").hidden = false;
  showCheckin(); // 比對兩邊的帳號
  const role = await pickRole(roles);
  showRoles(role?.uid ?? "");
  $("role").disabled = false;
  $("submit").disabled = !role;
  await roleChanged();
}

// ---- 操作 ----

$("role").addEventListener("change", async () => {
  const uid = $("role").value;
  $("submit").disabled = !uid;
  await Promise.all([uid && rememberRole(uid), roleChanged()]);
});

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if ($("submit").disabled) return;
  const role = roles.find((item) => item.uid === $("role").value);
  $("submit").disabled = true;
  showMessage({ key: "redeeming" });
  try {
    const result = await chrome.runtime.sendMessage({
      type: "redeem",
      code: $("code").value,
      role,
    });
    showMessage(result);
    if (result.status === "login") {
      showAccount("signedOut", "bad");
      $("login").hidden = false;
    }
    if (result.final) $("code").value = "";
    if (result.status === "success") fillRewards();
  } catch (error) {
    showMessage(pluginError(error));
  } finally {
    $("submit").disabled = false;
  }
});

$("auto").addEventListener("change", async () => {
  const autoEnabled = $("auto").checked;
  await store.set({ autoEnabled });
  await showCountdown();
  if (autoEnabled) await check(false);
});
$("check").addEventListener("click", () => check(true));
for (const id of ["login", "account", "switch-redeem"]) {
  $(id).addEventListener("click", () => chrome.tabs.create({ url: giftPage(lang) }));
}
for (const id of ["checkin-page", "checkin-account", "switch-checkin"]) {
  $(id).addEventListener("click", () => chrome.tabs.create({ url: checkinPage(lang) }));
}

// ---- 簽到 ----

const CHECKIN_ICON = $("checkin").querySelector("path").getAttribute("d");
const OPEN_ICON = $("switch-checkin").querySelector("path").getAttribute("d");

// 今天被要求人機驗證後不再直接送出，改成前往官方頁面
const needsVerification = () =>
  checkinAlert === "captcha" && !checkin?.error && !checkin?.signed;

// 切到分頁後圓點消失，打開紀錄後按鈕上的 New! 消失
function showNews(name, key, time, alert) {
  const tab = $(`tab-${name}`);
  const looked = { ...seen[key] };
  if (tab.getAttribute("aria-selected") === "true") looked.tab = time;
  if (!$(`${name}-sheet`).hidden) looked.records = time;
  if (time && (looked.tab !== seen[key]?.tab || looked.records !== seen[key]?.records)) {
    seen = { ...seen, [key]: looked };
    store.set({ seen });
  }
  const fresh = Boolean(time) && looked.tab !== time;
  tab.classList.toggle("alert", Boolean(alert));
  tab.classList.toggle("fresh", !alert && fresh);
  tab.title = alert ? t("needsYou") : fresh ? t("newResult") : "";
  $(`${name}-new`).hidden = !time || looked.records === time;
}

// 簽到是整個帳號共用，兌換依角色分開
function showDots() {
  const uid = currentRole()?.uid;
  showNews("checkin", "checkin", newCheckin, checkinAlert);
  showNews("redeem", uid, newRedeems[uid], redeemAlert);
  showEventsNew();
}

async function updateRedeemAlert() {
  redeemAlert = await getRedeemAlert();
  showDots();
}

function showCheckinAlert() {
  const verify = needsVerification();
  showDots();
  $("checkin").classList.toggle("warn", verify);
  $("checkin").querySelector("span").textContent = t(verify ? "checkinGo" : "checkinNow");
  $("checkin").querySelector("path").setAttribute("d", verify ? OPEN_ICON : CHECKIN_ICON);
}

async function updateCheckinAlert() {
  checkinAlert = await getCheckinAlert();
  showCheckinAlert();
}

function showCheckin() {
  showCheckinAlert();
  const error = checkin?.error;
  const award = checkin?.award;
  const [state, color] = !checkin
    ? ["loading", ""]
    : error
      ? [error.status === "login" ? "signedOut" : "offline", "bad"]
      : checkin.signed
        ? ["checkinDone", "ok"]
        : ["checkinPending", ""];
  $("checkin-state").textContent = t(state);
  $("checkin-state").className = color;
  if (!checkin || error) showLogin($("checkin-account"), state, color);
  else showLogin($("checkin-account"), "signedIn", "ok");
  const uids = checkin?.uids;
  $("mismatch").hidden = !roles || !uids?.length || roles.some((role) => uids.includes(role.uid));
  $("checkin-days").hidden = !checkin || Boolean(error);
  $("checkin-days").textContent = t("checkinDays", { days: checkin?.days });
  $("checkin-days").title = t("checkinDaysHint");
  $("checkin-days").href = checkinPage(lang);

  $("award").hidden = !award;
  $("award-icon").hidden = !award;
  if (award) {
    $("award-icon").src = award.icon;
    $("award-name").textContent = `${award.name} ×${award.count.toLocaleString("en-US")}`;
  }

  const verify = needsVerification();
  const shown =
    checkinResult ?? error ?? (verify ? { status: "captcha", key: "checkinCaptcha" } : null);
  $("checkin-message").hidden = !shown;
  $("checkin-message").textContent = shown ? t(shown.key, shown.params) : "";
  $("checkin-message").className =
    shown?.status === "success" ? "ok" : shown?.status && shown.status !== "used" ? "bad" : "";
  $("checkin-page").hidden = verify || !["login", "captcha", "error"].includes(shown?.status);
  showRecords();
  showAutoCheckin();
}

async function showAutoCheckin() {
  const { autoCheckin = false, lastCheckin } = await store.get(["autoCheckin", "lastCheckin"]);
  $("auto-checkin").checked = autoCheckin;
  const alarm = await chrome.alarms.get("auto-checkin");
  // 上次的結果和目前狀態不符時（已換日，或使用者自己簽到了）只顯示下次時間
  const known = checkin && !checkin.error;
  const outdated = known && checkin.signed !== (lastCheckin?.status === "done");
  $("auto-checkin-status").textContent = autoCheckingIn
    ? t("autoCheckinWorking")
    : autoCheckin && alarm
      ? t("autoCheckinNext", {
          time: formatTime(alarm.scheduledTime),
          status: outdated ? null : lastCheckin?.status,
        })
      : t("autoCheckinHint");
}

$("auto-checkin").addEventListener("change", async () => {
  const autoCheckin = $("auto-checkin").checked;
  await store.set({ autoCheckin });
  autoCheckingIn = autoCheckin;
  showAutoCheckin();
  try {
    await chrome.runtime.sendMessage({ type: "autoCheckin" });
  } finally {
    autoCheckingIn = false;
    showAutoCheckin();
  }
});

const formatDate = (time) =>
  new Date(time).toLocaleDateString(lang === "zh" ? "zh-TW" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

const formatClock = (time) =>
  new Date(time).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

function recordCard({ name, count, icon, time }) {
  const card = document.createElement("div");
  card.className = "record";
  const image = document.createElement("img");
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.src = icon;
  const text = document.createElement("div");
  text.textContent = name;
  const clock = document.createElement("time");
  clock.textContent = formatClock(time);
  text.append(clock);
  const amount = document.createElement("span");
  amount.className = "count";
  amount.textContent = `+${count.toLocaleString("en-US")}`;
  card.append(image, text, amount);
  return card;
}

// 依日期分組列出官方的簽到紀錄
function showRecords() {
  const history = checkin?.history;
  const content = [];
  let lastDate = null;
  for (const record of history?.records ?? []) {
    const date = formatDate(record.time);
    if (date !== lastDate) {
      const heading = document.createElement("h2");
      heading.textContent = date;
      content.push(heading);
      lastDate = date;
    }
    content.push(recordCard(record));
  }
  if (!content.length) {
    const note = document.createElement("p");
    const failed = checkin?.error || history?.error;
    note.textContent = t(!checkin ? "loading" : failed ? "recordsFailed" : "noRecords");
    content.push(note);
  }
  if (history?.more) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = t("moreRecords");
    button.addEventListener("click", () => loadMoreRecords(button));
    content.push(button);
  }
  $("records").replaceChildren(...content);
}

async function loadMoreRecords(button) {
  button.disabled = true;
  const { history } = checkin;
  const next = await chrome.runtime.sendMessage({ type: "checkinRecords", page: checkinPages + 1 });
  if (checkin.history !== history) return; // 期間已重新查詢
  if (next.records) {
    checkinPages++;
    checkin.history = { records: [...history.records, ...next.records], more: next.more };
  }
  const { scrollTop } = $("records");
  showRecords(); // 失敗時按鈕會恢復，可以再按一次
  $("records").scrollTop = scrollTop;
}

async function loadCheckin() {
  $("checkin").disabled = true;
  await updateCheckinAlert();
  try {
    checkin = await chrome.runtime.sendMessage({ type: "checkinStatus" });
    checkinPages = 1;
  } catch (error) {
    checkin = { error: pluginError(error) };
  }
  await updateCheckinAlert();
  $("checkin").disabled = Boolean(checkin.error);
  showCheckin();
}

$("checkin").addEventListener("click", async () => {
  if (needsVerification()) {
    chrome.tabs.create({ url: checkinPage(lang) });
    return;
  }
  $("checkin").disabled = true;
  checkinResult = { key: "checkinWorking" };
  showCheckin();
  try {
    const reply = await chrome.runtime.sendMessage({ type: "checkin" });
    checkinResult = reply.result ?? reply;
    checkin = reply.checkin ?? checkin;
    checkinPages = 1;
  } catch (error) {
    checkinResult = pluginError(error);
  }
  await updateCheckinAlert();
  $("checkin").disabled = Boolean(checkin.error);
  showCheckin();
});

// ---- 即時便箋 ----

const DAY_MS = 24 * 60 * 60 * 1000;

// 今天和明天用文字，其他顯示日期
function formatDay(time) {
  const days = Math.round((new Date(time).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY_MS);
  if (days === 0) return t("today", { time: formatClock(time) });
  if (days === 1) return t("tomorrow", { time: formatClock(time) });
  return formatTime(time);
}

function showAmount(id, current, max) {
  const limit = document.createElement("small");
  limit.textContent = ` / ${max.toLocaleString("en-US")}`;
  $(id).replaceChildren(current.toLocaleString("en-US"), limit);
}

function showNote(id, key, params, color = "") {
  $(`${id}-note`).textContent = key ? t(key, params) : "";
  $(`${id}-note`).className = color;
}

function expeditionCard({ icon, doneAt }) {
  const card = document.createElement("div");
  const image = document.createElement("img");
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.src = icon;
  const text = document.createElement("small");
  const left = doneAt - Date.now();
  const done = left <= 0;
  // 和遊戲一樣顯示剩餘時間，不足 1 分鐘時算 1 分鐘
  const minutes = Math.max(1, Math.floor(left / 60000));
  text.textContent = done
    ? t("expeditionDone")
    : t("expeditionLeft", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  if (!done) card.title = t("expeditionDoneAt", { time: formatDay(doneAt) });
  text.className = done ? "ok" : "";
  card.append(image, text);
  return card;
}

function showNoteValues({ resin, coin, transformer, tasks, bosses, expeditions }) {
  const now = Date.now();
  for (const [id, item] of [["resin", 106], ["coin", 204], ["transformer", 220021]]) {
    const src = itemIcon(item);
    if ($(`${id}-icon`).src !== src) $(`${id}-icon`).src = src;
  }
  for (const id of ["tasks", "bosses"]) {
    if ($(`${id}-icon`)?.src === "") loadIcon($(`${id}-icon`), id);
  }

  const resinNow = currentResin(resin, now);
  showAmount("resin", resinNow, resin.max);
  $("resin-bar").max = resin.max;
  $("resin-bar").value = resinNow;
  if (resinNow >= resin.max) showNote("resin", "full", {}, "ok");
  else showNote("resin", "fullAt", { time: formatDay(resin.fullAt) });

  const coinFull = coin.fullAt <= now;
  showAmount("coin", coinFull ? coin.max : coin.current, coin.max);
  if (!coin.max) showNote("coin", "notUnlocked");
  else if (coinFull) showNote("coin", "full", {}, "ok");
  else showNote("coin", "fullAt", { time: formatDay(coin.fullAt) });

  const { obtained, ready, unit, count } = transformer;
  $("transformer").textContent = !obtained ? "—" : ready || !unit ? t("ready") : t("timeLeft", { unit, count });
  if (!obtained) showNote("transformer", "notObtained");
  else if (ready || !unit) showNote("transformer", "canUse", {}, "ok");
  else showNote("transformer", "cooldown");

  showAmount("tasks", tasks.done, tasks.total);
  if (tasks.claimed) showNote("tasks", "tasksClaimed", {}, "ok");
  else if (tasks.done >= tasks.total) showNote("tasks", "tasksUnclaimed", {}, "bad");
  else showNote("tasks", "tasksPending");

  showAmount("bosses", bosses.left, bosses.max);
  showNote("bosses", "bossesLeft");

  showAmount("expeditions", expeditions.list.length, expeditions.max);
  $("expedition-list").replaceChildren(...expeditions.list.map(expeditionCard));
}

// 需要使用者處理的狀況要前往哪一頁
const NOTES_LINKS = { login: "checkinPage", private: "notesPage", captcha: "notesPage" };

function showNotes() {
  const role = currentRole();
  const shown = notes && notes.uid === role?.uid ? notes : null;
  const values = shown?.notes;
  const error = shown?.error;
  $("notes").hidden = !values;
  if (values) showNoteValues(values);

  // 已經有資料時，把重新整理失敗的原因放在下方，不清掉畫面
  const text = error ? t(error.key, error.params) : "";
  $("notes-message").hidden = Boolean(values);
  $("notes-message").className = error ? "bad" : "";
  // 角色清單來自兌換頁，沒登入時還不知道要查哪個角色
  const needRedeemLogin = !role && account.key === "signedOut";
  const waiting = role || account.key === "loading" ? "loading" : "roleFirst";
  $("notes-message").textContent = text || t(needRedeemLogin ? "needLogin" : waiting);
  $("notes-updated").className = values && error ? "bad" : "";
  $("notes-updated").textContent = !values
    ? ""
    : notesLoading
      ? t("loading")
      : text || t("updated", { time: formatClock(values.time) });
  $("notes-updated").title = values ? text : ""; // 原因太長時只顯示兩行
  const page = needRedeemLogin ? "goLogin" : NOTES_LINKS[error?.status];
  $("notes-page").hidden = !page || Boolean(values);
  $("notes-page").textContent = page ? t(page) : "";
  $("notes-page").value = page ?? "";
  // 有資料時版面沒有空間放按鈕，改為點原因前往
  const linked = Boolean(values && page && !notesLoading);
  $("notes-updated").hidden = linked;
  $("notes-reason").hidden = !linked;
  $("notes-reason").textContent = linked ? text : "";
  $("notes-reason").title = linked ? `${t(page)}\n${text}` : "";
  $("notes-reason").value = page ?? "";
  $("notes-refresh").disabled = Boolean(notesLoading) || !role?.region;
  $("events-open").disabled = !values;
  showEvents();
}

let notesRequest = 0;
let notesLang = null; // 正在查詢的語言，途中切換語言時要重新查詢
async function loadNotes(refresh = false) {
  const role = currentRole();
  // 已經在查同一個角色
  if (!refresh && role && notesLoading === role.uid && notesLang === lang) return;
  const request = ++notesRequest;
  if (!role?.region) {
    notesLoading = null;
    showNotes();
    return;
  }
  notesLoading = role.uid;
  notesLang = lang;
  showNotes();
  let result;
  try {
    result = await chrome.runtime.sendMessage({ type: "notes", role, refresh, lang });
  } catch (error) {
    result = { error: pluginError(error) };
  }
  if (request !== notesRequest) return; // 期間已換成其他角色或語言
  if (!result.notes && !result.error) result = { error: result };
  const previous = notes?.uid === role.uid ? notes.notes : undefined;
  notes = { uid: role.uid, notes: result.notes ?? previous, error: result.error };
  notesLoading = null;
  showNotes();
  showDots();
  // 便箋失敗時，已經顯示的活動仍要更新，切換語言後名稱才會正確
  if (result.notes || calendar?.uid === role.uid) loadEvents(!$("events-sheet").hidden);
}

// ---- 活動 ----

// 官方圖片無法載入，或官方沒有提供圖示時使用
const SPARKLE = "M12 2c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10z";
const LINE_ICONS = {
  special: SPARKLE,
  favor: SPARKLE,
  tasks: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3",
  bosses: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  quests: "M12 3l9 9-9 9-9-9zM12 8v5M12 16v.01",
  practice: "M9 3h6M10 3v4l-5 6 7 8 7-8-5-6V3",
  theater: "M4 5c5 2 11 2 16 0v7c0 5-4 8-8 8s-8-3-8-8zM8 10h2M14 10h2M9 14c2 2 4 2 6 0",
  abyss: "M12 3l2.6 5.6 6 .7-4.4 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.4-4.2 6-.7z",
  stygian: "M5 19 19 5M14 5h5v5M19 19 5 5M10 5H5v5",
  prestige: "M4 4h16v16H4zM12 8l4 4-4 4-4-4z",
};

function lineIcon(path) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("d", path);
  svg.append(line);
  return svg;
}

const brokenIcons = new Set(); // 這次打開後無法載入的圖片，不再重試

function loadIcon(image, id) {
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => {
    brokenIcons.add(id);
    image.replaceWith(lineIcon(LINE_ICONS[id]));
  }, { once: true });
  image.src = ICONS[id];
}

function eventIcon(id) {
  if (!ICONS[id] || brokenIcons.has(id)) return lineIcon(LINE_ICONS[id]);
  const image = document.createElement("img");
  image.className = id;
  loadIcon(image, id);
  return image;
}

function badgeImage(src, look = "") {
  const image = document.createElement("img");
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.className = `event-badge ${look}`;
  image.addEventListener("error", () => image.remove());
  image.src = src;
  return image;
}

// 活動的剩餘時間用最大的單位顯示，不足 1 分鐘時算 1 分鐘
function formatLeft(ms) {
  const units = [["Day", DAY_MS], ["Hour", 60 * 60 * 1000], ["Minute", 60 * 1000]];
  const [unit, size] = units.find(([, size]) => ms >= size) ?? units[2];
  return t("eventLeft", { unit, count: Math.max(1, Math.floor(ms / size)) });
}

// 礪行修遠的一週：完成的日子打勾，今天還沒完成是星星，其他是圓點
function weekTrack({ days, today }) {
  const track = document.createElement("span");
  track.className = "week";
  track.title = t("practiceWeek", { count: days.length });
  for (let day = 1; day <= 7; day++) {
    if (days.includes(day)) {
      const mark = lineIcon("M5 13l5 5 9-12");
      mark.setAttribute("class", "done");
      track.append(mark);
    } else if (day === today) {
      const mark = lineIcon(SPARKLE);
      mark.setAttribute("class", "today");
      track.append(mark);
    } else {
      track.append(document.createElement("i"));
    }
  }
  return track;
}

function cardsLine(event) {
  const line = document.createElement("small");
  line.textContent = t("theaterCards", event);
  return line;
}

// done：數字用綠色；finished：放在「已完成」，沒有指定時和 done 相同
const EVENT_VIEWS = {
  quests: ({ open, done, chapter }) => ({
    name: t("quests"),
    value: t(!open ? "notUnlocked" : done ? "questsDone" : "questsPending"),
    done: open && done,
    note: done || !chapter ? t("questsHint") : chapter,
  }),
  practice: ({ done, total, periodDone, periodTotal, days, today }) => ({
    name: t("practice"),
    value: `${done} / ${total}`,
    done: done >= total,
    note: t("practicePeriod", { periodDone, periodTotal }),
    extra: weekTrack({ days, today }),
  }),
  theater: (event) => {
    const lunar = event.difficulty === 5; // 月諭模式多兩場聖牌挑戰
    return {
      name: t("theaterFull"),
      value: !event.act ? t("notTried") : t("theaterAct", event),
      done: event.act >= 10 && (!lunar || event.cards >= 2),
      badge: event.act && theaterBadge(event),
      hint: event.act && t("theaterMode", event),
      extra: event.act && lunar && cardsLine(event),
    };
  },
  abyss: ({ stars, max }) => ({
    name: t("abyssFull"),
    value: `${stars} / ${max}`,
    done: stars >= max,
    badge: ABYSS_STAR,
  }),
  stygian: (event) => ({
    name: t("stygianFull"),
    value: !event.difficulty ? t("notTried") : t("seconds", event),
    badge: event.difficulty && stygianBadge(event),
    look: "large",
    hint: event.difficulty && t("stygianLevel", event),
    finished: Boolean(event.difficulty), // 沒有滿分，有通關紀錄就算完成
  }),
  prestige: ({ current, max }) => ({
    name: t("prestige"),
    value: `${current} / ${max}`,
    done: current >= max,
  }),
  favor: ({ left, total }) => ({
    name: t("favor"),
    value: t("favorLeft", { left, total }),
    done: left <= 0,
  }),
  // 官方的「是否完成」意思還沒確認，所以一直放在「進行中」
  special: (event) => ({
    name: event.name,
    value: String(event.primogems),
    badge: PRIMOGEM,
    look: "plain", // 淺色模式不用調暗
    hint: t("primogems", event),
  }),
};

function eventRow(event, view) {
  const row = document.createElement("div");
  row.className = "event";

  const about = document.createElement("div");
  const name = document.createElement("strong");
  const label = document.createElement("b");
  label.textContent = view.name;
  label.title = view.name;
  name.append(label);
  if (event.end) {
    const left = document.createElement("span");
    left.textContent = formatLeft(event.end - Date.now());
    name.append(left);
  }
  const note = document.createElement("small");
  note.textContent = view.note ?? t("endsAt", { time: formatDay(event.end) });
  note.title = note.textContent;
  about.append(name, note);

  const progress = document.createElement("div");
  const value = document.createElement("strong");
  value.className = view.done ? "ok" : "";
  value.title = view.hint || "";
  value.append(view.value);
  if (view.badge) value.append(badgeImage(view.badge, view.look));
  progress.append(value);
  if (view.extra) progress.append(view.extra);
  row.append(eventIcon(event.id), about, progress);
  return row;
}

// 魔神任務和礪行修遠來自便箋；依結束時間排列，結束後不顯示。
// 礪行修遠用每週重置的日子排列，魔神任務沒有期限，放在最後
function currentEvents() {
  const uid = currentRole()?.uid;
  const values = notes?.uid === uid ? notes?.notes : null;
  const listed = calendar?.uid === uid ? calendar?.events : null;
  if (!values) return { events: [], complete: false };
  const now = Date.now();
  const { quests, practice } = values;
  const events = [
    ...(practice ? [{ id: "practice", ...practice }] : []),
    ...(listed ?? []).filter(({ end }) => end > now),
    ...(quests ? [{ id: "quests", ...quests }] : []),
  ];
  const endOf = ({ id, end, today }) =>
    end ?? (id === "practice" ? now + (8 - today) * DAY_MS : Number.MAX_VALUE);
  return {
    events: events.sort((a, b) => endOf(a) - endOf(b)),
    complete: Boolean(listed),
  };
}

let nothingLeft = null; // 是否全部完成，改變時才自動展開或收起「已完成」

function showEvents() {
  if ($("events-sheet").hidden) return;
  const { events, complete } = currentEvents();
  const uid = currentRole()?.uid;
  const { error, time } = calendar?.uid === uid ? calendar : {};
  const text = error ? t(error.key, error.params) : "";
  const loading = calendarLoading === uid || (notesLoading === uid && !events.length);
  const todo = [];
  const done = [];
  for (const event of events) {
    const view = EVENT_VIEWS[event.id](event);
    (view.finished ?? view.done ? done : todo).push(eventRow(event, view));
  }
  $("events-todo-title").hidden = !todo.length;
  $("events-todo-title").textContent = t("eventsTodo", { count: todo.length });
  $("events-done").hidden = !done.length;
  $("events-done-title").textContent = t("eventsDone", { count: done.length });
  $("events-done-list").replaceChildren(...done);
  const empty = complete && !todo.length;
  if (nothingLeft !== empty) {
    nothingLeft = empty;
    $("events-done").open = empty || localStorage.getItem("eventsDone") === "open";
  }
  // 還沒有日曆資料時，原因完整顯示在清單下方；有上次的資料時只在標題列提醒
  if (text && !complete) {
    const reason = document.createElement("p");
    reason.className = "bad";
    reason.textContent = text;
    todo.push(reason);
  }
  $("events-todo").replaceChildren(...todo);
  $("events-updated").className = text ? "bad" : "";
  $("events-updated").textContent = loading
    ? t("loading")
    : complete
      ? text || t("updated", { time: formatDay(time) })
      : "";
  $("events-updated").title = $("events-updated").textContent;
}

// 用來判斷有沒有新活動：換新一期、重新開放，或全部完成後又有新的魔神任務
const eventKeys = (events) =>
  events.flatMap(({ id, act, period, open, done }) => {
    if (id === "prestige") return []; // 和幽境危戰同時開始
    if (id === "quests") return open && !done ? [id] : [];
    if (id === "special") return [`${id}:${act}:${period}`]; // 可能有幾個活動同時開始
    return [period ? `${id}:${period}` : id];
  });

function showEventsNew() {
  const uid = currentRole()?.uid;
  const { events, complete } = currentEvents();
  if (!complete) {
    $("events-new").hidden = true;
    return;
  }
  const keys = eventKeys(events);
  const looked = seenEvents[uid];
  // 第一次使用時不算新的；已經結束的活動要忘記，重新開放時才會再提醒
  const next = !looked || !$("events-sheet").hidden ? keys : looked.filter((key) => keys.includes(key));
  if (next.join() !== looked?.join()) {
    seenEvents = { ...seenEvents, [uid]: next };
    store.set({ seenEvents });
  }
  $("events-new").hidden = keys.every((key) => next.includes(key));
  $("events-open").title = $("events-new").hidden ? "" : t("newEvents");
}

let calendarRequest = 0;
let calendarLang = null;
// opened 是使用者打開了活動頁；沒打開時只為了知道有沒有新活動，一天最多查一次
async function loadEvents(opened) {
  const role = currentRole();
  if (!role?.region) return;
  const { uid } = role;
  if (calendarLoading === uid && calendarLang === lang) {
    calendarWanted ||= opened;
    showEvents();
    return;
  }
  const request = ++calendarRequest;
  calendarLoading = uid;
  calendarLang = lang;
  calendarWanted = false;
  showEvents();
  let result;
  try {
    result = await chrome.runtime.sendMessage({ type: "events", role, opened, lang });
  } catch (error) {
    result = { error: pluginError(error) };
  }
  if (result.status) result = { error: result };
  if (request !== calendarRequest) return; // 期間已換成其他角色或語言
  calendarLoading = null;
  const previous = calendar?.uid === uid ? calendar : {};
  calendar = { uid, events: previous.events, time: previous.time, ...result };
  showEvents();
  showDots();
  if (calendarWanted) loadEvents(true);
}

// 記住使用者的選擇；全部完成時會自動展開，那時收起不算
$("events-done").querySelector("summary").addEventListener("click", () => {
  if (!nothingLeft) localStorage.setItem("eventsDone", $("events-done").open ? "closed" : "open");
});

$("notes-refresh").addEventListener("click", () => loadNotes(true));
for (const button of [$("notes-page"), $("notes-reason"), $("export-page")]) {
  button.addEventListener("click", () => {
    const urls = { goLogin: giftPage(lang), checkinPage: checkinPage(lang), notesPage: NOTES_PAGE };
    chrome.tabs.create({ url: urls[button.value] });
  });
}

// ---- 玩家 ----

// 沒有頭像或無法載入時改用擴充功能圖示
function showPicture(image, url) {
  const src = url ?? "/icon128.png";
  if (image.getAttribute("src") !== src) image.src = src;
}
for (const id of ["my-picture", "player-picture"]) {
  $(id).addEventListener("error", () => showPicture($(id), null));
}

// 「冒險 60・世界 9」，數字用較明顯的顏色
function showLevels(element, level, worldLevel) {
  const parts = [["playerLevel", level], ["playerWorld", worldLevel]]
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      const part = document.createElement("span");
      const number = document.createElement("strong");
      number.textContent = value;
      part.append(`${t(key)} `, number);
      return part;
    });
  element.replaceChildren(...parts);
}

function showMyPlayer() {
  const role = currentRole();
  $("my-player").hidden = $("wish-open").hidden = !role;
  if (!role) return;
  const saved = myPlayers[role.uid];
  $("my-name").textContent = role.nickname;
  $("my-server").textContent = t(role.region) ?? role.regionName;
  showLevels($("my-levels"), role.level ?? saved?.level, saved?.worldLevel);
  showPicture($("my-picture"), saved && pictureUrl(characters, saved.picture));
}

// ---- 收藏的玩家 ----

const FAVORITES_LIMIT = 30;
const STAR = $("favorite").querySelector("svg");
const GRIP = [4, 10, 16].flatMap((y) => [4, 10].map((x) => `M${x} ${y}h.01`)).join("");

const isFavorite = (item) => Boolean(item) && !item.removed;
const findFavorite = (uid) => favorites.find((item) => item.data.uid === uid);

const saveFavorites = () =>
  store.set({
    favorites: favorites.filter(isFavorite).map(({ data, remark }) => ({ data, remark })),
  });

function showStar(button, active) {
  button.setAttribute("aria-pressed", active);
  button.title = t(active ? "unfavorite" : "favorite");
  button.setAttribute("aria-label", button.title);
}

// 取消收藏後，離開分頁前仍留在清單上，可以連同備註一起恢復
async function toggleFavorite(data) {
  const item = findFavorite(data.uid);
  if (isFavorite(item)) {
    item.removed = true;
  } else if (favorites.filter(isFavorite).length >= FAVORITES_LIMIT) {
    return false;
  } else if (item) {
    delete item.removed;
  } else {
    favorites.unshift({ data, remark: "" });
  }
  showFavorites();
  await saveFavorites();
  return true;
}

function clearRemoved() {
  favorites = favorites.filter(isFavorite);
  showFavorites();
}

function favoriteRow(item) {
  const { data, remark, removed } = item;
  const row = document.createElement("div");
  row.className = removed ? "favorite removed" : "favorite";
  row.dataset.uid = data.uid;

  const grip = document.createElement("button");
  grip.type = "button";
  grip.className = "grip";
  grip.setAttribute("aria-label", t("reorder", { name: data.name }));
  const dots = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  dots.setAttribute("viewBox", "0 0 14 20");
  dots.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", GRIP);
  dots.append(path);
  grip.append(dots);
  grip.addEventListener("pointerdown", (event) => startDrag(event, item, row));
  grip.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = favorites.indexOf(item);
    moveFavorite(index, index + step);
    favoriteElement(data.uid).querySelector(".grip").focus();
  });

  const open = document.createElement("button");
  open.type = "button";
  open.className = "player";
  open.dataset.uid = data.uid;
  const picture = document.createElement("img");
  picture.alt = "";
  picture.loading = "lazy";
  picture.referrerPolicy = "no-referrer";
  picture.addEventListener("error", () => showPicture(picture, null), { once: true });
  showPicture(picture, pictureUrl(characters, data.picture));
  // 上排：名字、等級；下排：備註、伺服器
  const name = document.createElement("strong");
  name.textContent = data.name;
  const levels = document.createElement("span");
  levels.className = "levels";
  showLevels(levels, data.level, data.worldLevel);
  const note = document.createElement("small");
  note.className = "remark";
  note.textContent = remark;
  note.title = remark;
  const server = document.createElement("small");
  server.textContent = t(regionOf(data.uid));
  const lines = document.createElement("span");
  lines.className = "lines";
  for (const pair of [[name, levels], [note, server]]) {
    const line = document.createElement("span");
    line.append(...pair);
    lines.append(line);
  }
  open.append(picture, lines);
  open.addEventListener("click", () => {
    if (!$("player-search").disabled) openPlayer(data.uid, open);
  });

  const star = document.createElement("button");
  star.type = "button";
  star.className = "icon-button star";
  star.append(STAR.cloneNode(true));
  showStar(star, !removed);
  star.addEventListener("click", async () => {
    const changed = await toggleFavorite(data);
    if (!changed) showPlayerMessage(FAVORITES_FULL);
    favoriteElement(data.uid).querySelector(".star").focus();
  });

  row.append(grip, open, star);
  return row;
}

const FAVORITES_FULL = {
  status: "error",
  key: "favoritesFull",
  params: { limit: FAVORITES_LIMIT },
};

const favoriteElement = (uid) => $("favorites").querySelector(`.favorite[data-uid="${uid}"]`);

function showFavorites() {
  const { scrollTop } = $("favorites");
  $("favorites").replaceChildren(...favorites.map(favoriteRow));
  $("favorites").scrollTop = scrollTop;
  $("favorites").hidden = !favorites.length;
  $("favorites-title").hidden = !favorites.length;
  $("player-intro").hidden = Boolean(favorites.length);
  const count = favorites.filter(isFavorite).length;
  $("favorites-count").textContent = `${count} / ${FAVORITES_LIMIT}`;
}

function moveFavorite(from, to) {
  if (to < 0 || to >= favorites.length || to === from) return;
  const [item] = favorites.splice(from, 1);
  favorites.splice(to, 0, item);
  showFavorites();
  $("favorites-status").textContent = t("moved", { name: item.data.name, position: to + 1 });
  saveFavorites();
}

// 拖曳左邊的把手，其他列會讓出放下的位置；靠近清單上下緣時自動捲動
function startDrag(event, item, row) {
  if (event.button !== 0) return;
  event.preventDefault();
  const list = $("favorites");
  const grip = event.currentTarget;
  const others = [...list.children].filter((other) => other !== row);
  const from = favorites.indexOf(item);
  const rowHeight = row.offsetHeight + parseFloat(getComputedStyle(list).rowGap);
  list.classList.add("sorting");
  row.classList.add("dragging");
  const startY = event.clientY;
  const startScroll = list.scrollTop;
  const maxScroll = list.scrollHeight - list.clientHeight;
  let pointerY = startY;
  let to = from;
  let frame = 0;

  const update = () => {
    const bounds = list.getBoundingClientRect();
    const edge = pointerY < bounds.top + 20 ? -4 : pointerY > bounds.bottom - 20 ? 4 : 0;
    list.scrollTop = Math.min(maxScroll, list.scrollTop + edge);
    const y = pointerY - bounds.top + list.scrollTop;
    to = others.filter((other) => other.offsetTop + other.offsetHeight / 2 < y).length;
    // offsetTop 不受位移影響，讓位時不會反過來改變判斷
    for (const [index, other] of others.entries()) {
      const shift = index >= from && index < to ? -rowHeight : index < from && index >= to ? rowHeight : 0;
      other.style.transform = shift ? `translateY(${shift}px)` : "";
    }
    const moved = pointerY - startY + list.scrollTop - startScroll;
    const lowest = list.scrollHeight - row.offsetTop - row.offsetHeight;
    row.style.transform = `translateY(${Math.min(lowest, Math.max(-row.offsetTop, moved))}px)`;
    frame = requestAnimationFrame(update);
  };
  const move = ({ clientY }) => {
    pointerY = clientY;
  };
  const stop = (drop) => {
    cancelAnimationFrame(frame);
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", finish);
    grip.removeEventListener("lostpointercapture", cancel);
    list.classList.remove("sorting");
    row.classList.remove("dragging");
    for (const element of [row, ...others]) element.style.transform = "";
    if (drop) moveFavorite(from, to);
  };
  const finish = ({ clientY }) => {
    pointerY = clientY;
    cancelAnimationFrame(frame);
    update();
    stop(true);
  };
  const cancel = () => stop(false);
  grip.setPointerCapture(event.pointerId);
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", finish);
  grip.addEventListener("lostpointercapture", cancel);
  update();
}

// 玩家資料頁的星星與備註；自己的角色固定在清單上，不需要收藏
function showFavoriteControls(message = null) {
  const { data } = player;
  const item = findFavorite(data.uid);
  const mine = currentRole()?.uid === data.uid;
  $("favorite").hidden = mine;
  showStar($("favorite"), isFavorite(item));
  $("remark").hidden = mine || !isFavorite(item);
  if ($("remark").value !== (item?.remark ?? "")) $("remark").value = item?.remark ?? "";
  $("remark-hint").hidden = mine || isFavorite(item);
  $("remark-hint").textContent = message ? t(message.key, message.params) : t("remarkOffer");
  $("remark-hint").className = message ? "bad" : "";
}

$("favorite").addEventListener("click", async () => {
  const changed = await toggleFavorite(player.data);
  showFavoriteControls(changed ? null : FAVORITES_FULL);
});

$("remark").addEventListener("input", () => {
  findFavorite(player.data.uid).remark = $("remark").value.trim();
  showFavorites();
  saveFavorites();
});

// ---- 玩家資料 ----

function showPlayerMessage(result) {
  playerMessage = result;
  $("player-message").hidden = !result;
  $("player-message").textContent = result ? t(result.key, result.params) : "";
  $("player-message").className = result?.status ? "bad" : "";
}

function showStat(id, value, note) {
  $(id).textContent = value ?? "—";
  $(`${id}-note`).textContent = note ?? "";
}

// 和遊戲的角色展示櫃一樣：左上角元素、左下角命之座、下方等級
function showcaseCard({ id, level, element, constellation }) {
  const card = document.createElement("div");
  const found = findCharacter(characters, id);
  const name = found?.[lang] ?? "";
  card.className = found?.rank === 4 ? "character rare" : "character";
  card.title = constellation ? `${name} ${t("constellation", { count: constellation })}` : name;

  const portrait = document.createElement("div");
  const image = document.createElement("img");
  image.alt = name;
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => (image.src = "/icon128.png"), { once: true });
  image.src = found?.icon ?? "/icon128.png";
  portrait.append(image);

  const elementIcon = elementUrl(element);
  if (elementIcon) {
    const icon = document.createElement("img");
    icon.className = "element";
    icon.alt = "";
    icon.referrerPolicy = "no-referrer";
    icon.addEventListener("error", () => icon.remove());
    icon.src = elementIcon;
    portrait.append(icon);
  }
  if (constellation) {
    const badge = document.createElement("strong");
    badge.className = constellation >= 6 ? "max" : "";
    badge.textContent = constellation;
    portrait.append(badge);
  }

  const text = document.createElement("small");
  text.className = level > 90 ? "beyond" : "";
  text.textContent = `Lv.${level}`;
  card.append(portrait, text);
  return card;
}

function showPlayer() {
  if (!player) return;
  const { data, error } = player;
  const { abyss, theater, stygian, showcase } = data;
  const stars = (count) => (count === undefined ? "" : `★ ${count}`);
  $("player-name").textContent = data.name;
  $("player-name").title = data.name;
  $("player-shown-uid").textContent = `UID ${showUid ? data.uid : "*****"}`;
  $("player-server").textContent = t(regionOf(data.uid));
  $("player-signature").textContent = data.signature;
  $("player-signature").title = data.signature;
  showLevels($("player-levels"), data.level, data.worldLevel);
  showPicture($("player-picture"), pictureUrl(characters, data.picture));

  showStat("achievements", data.achievements?.toLocaleString("en-US"));
  showStat("abyss", abyss && `${abyss.floor}-${abyss.chamber}`, abyss && stars(abyss.stars));
  showStat("theater", theater && t("theaterAct", theater), theater && stars(theater.stars));
  showStat(
    "stygian",
    stygian && t("stygianLevel", stygian),
    stygian?.seconds === undefined ? "" : t("seconds", stygian),
  );

  $("showcase").replaceChildren(...showcase.map(showcaseCard));
  if (!showcase.length) $("showcase").textContent = t("playerNoShowcase");
  $("showcase").classList.toggle("empty", !showcase.length);
  $("player-updated").textContent = error
    ? t(error.key, error.params)
    : t("updated", { time: formatDay(data.time) });
  $("player-updated").title = $("player-updated").textContent;
  $("player-updated").className = error ? "bad" : "";
  showFavoriteControls();
  showExport();
  $("player-page").href = playerPage(data.uid);
}

// ---- 匯出自己的角色資料 ----

const EXPORT_PAUSE_MS = 60 * 1000;
const exportKey = (uid, language) => `${uid} ${language}`; // 換語言後可以馬上再匯出一份
let exportTimes = {}; // 上次匯出成功的時間
let exportTimer = null;

function showExport() {
  if (!player) return;
  const { uid } = player.data;
  const role = currentRole();
  const mine = Boolean(role?.region) && role.uid === uid;
  const left = (exportTimes[exportKey(uid, lang)] ?? 0) + EXPORT_PAUSE_MS - Date.now();
  const waiting = left > 0;
  clearTimeout(exportTimer);
  if (waiting) exportTimer = setTimeout(showExport, left);

  $("export").hidden = !mine;
  $("export").disabled = exporting || waiting;
  $("export-label").textContent = t(exporting ? "exportWorking" : "exportStart");

  const result = exportResult?.uid === uid ? exportResult : waiting ? { key: "exportWait" } : null;
  $("export-result").hidden = !mine || exporting || !result;
  $("export-message").textContent = result ? t(result.key, result.params) : "";
  $("export-message").className =
    result?.status === "success" ? "ok" : result?.status ? "bad" : "";
  const page = NOTES_LINKS[result?.status];
  $("export-page").hidden = !page;
  $("export-page").textContent = page ? t(page) : "";
  $("export-page").value = page ?? "";
}

function download(name, text) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60 * 1000);
}

// 檔案最後才產生，所以中途關閉小視窗只會取消，不會留下不完整的檔案
async function exportCharacters(role) {
  const language = lang; // 匯出時切換語言，也不會混在同一個檔案
  const [{ fileName, FORMAT_CHANGED, getCharacters }, { createCsv }] = await Promise.all([
    import("../features/records.js"),
    import("../features/csv.js"),
  ]);
  const { characters: list, properties, error } = await getCharacters(role, language);
  if (error) return error;
  let csv;
  try {
    csv = createCsv(list, properties, (key, params) => translate(language, key, params));
  } catch (reason) {
    console.error(reason);
    return FORMAT_CHANGED;
  }
  download(fileName(language), csv);
  exportTimes[exportKey(role.uid, language)] = Date.now();
  await chrome.storage.session.set({ exportTimes });
  return { status: "success", key: "exportDone", params: { count: list.length } };
}

$("export").addEventListener("click", async () => {
  const role = currentRole();
  if (exporting || role?.uid !== player.data.uid) return;
  exporting = true;
  exportResult = null;
  showExport();
  let result;
  try {
    result = await exportCharacters(role);
  } catch (error) {
    result = pluginError(error);
  }
  exporting = false;
  exportResult = { uid: role.uid, ...result };
  showExport();
});

async function showPlayerAccess() {
  $("player-access").hidden = await chrome.permissions.contains(ENKA_ACCESS);
}

let playerRequest = 0;
async function lookUpPlayer(uid, opener) {
  const request = ++playerRequest;
  const mine = currentRole()?.uid === uid;
  $("player-search").disabled = true;
  showPlayerMessage({ key: "playerLoading" });
  let result;
  try {
    result = await chrome.runtime.sendMessage({ type: "player", uid, mine });
  } catch (error) {
    result = { error: pluginError(error) };
  }
  ({ characters = null, myPlayers = {} } = await store.get(["characters", "myPlayers"]));
  if (request !== playerRequest) return; // 期間已查詢其他玩家或離開分頁
  $("player-search").disabled = false;

  // 查不到最新資料時，自己的角色和收藏的玩家改顯示上次的結果
  const favorite = findFavorite(uid);
  const error = result.player ? null : (result.error ?? result);
  const data = result.player ?? (mine ? myPlayers[uid] : favorite?.data);
  if (result.player && favorite) {
    favorite.data = result.player;
    saveFavorites();
  }
  showMyPlayer();
  showFavorites();
  showPlayerMessage(data ? null : error);
  if (!data) return;
  player = { data, error };
  showPlayer();
  openSheet($("player-sheet"), opener);
  $("player-body").scrollTop = 0;
}

// 要求權限必須緊接在使用者的點擊之後。Chrome 的詢問視窗可能會關掉小視窗，
// 先記下要查的 UID，重新打開後就能接著查
async function openPlayer(uid, opener) {
  const asked = chrome.permissions.request(ENKA_ACCESS);
  const request = ++playerRequest;
  $("player-search").disabled = true;
  showPlayerMessage({ key: "playerLoading" });
  await chrome.storage.session.set({ pendingPlayer: { uid, time: Date.now() } });
  const allowed = await asked.catch(() => false);
  await chrome.storage.session.remove("pendingPlayer");
  showPlayerAccess();
  if (request !== playerRequest) return; // 詢問期間已離開分頁
  if (allowed) {
    await lookUpPlayer(uid, opener);
  } else {
    $("player-search").disabled = false;
    showPlayerMessage({ status: "error", key: "playerDenied" });
  }
}

async function resumePlayer() {
  const { pendingPlayer } = await chrome.storage.session.get("pendingPlayer");
  if (!pendingPlayer) return;
  await chrome.storage.session.remove("pendingPlayer");
  const recent = Date.now() - pendingPlayer.time < 2 * 60 * 1000;
  if (!recent || !(await chrome.permissions.contains(ENKA_ACCESS))) return;
  selectTab($("tab-players"));
  await lookUpPlayer(pendingPlayer.uid, $("player-uid"));
}

$("player-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if ($("player-search").disabled) return;
  const uid = parseUid($("player-uid").value);
  if (uid) openPlayer(uid, $("player-uid"));
  else showPlayerMessage({ status: "error", key: "playerBadUid" });
});
$("my-player").addEventListener("click", () => {
  if (!$("player-search").disabled) openPlayer(currentRole().uid, $("my-player"));
});

// 祈願日誌只有自己的角色才有。用 storage 傳遞角色，網址才不會出現 UID
$("wish-open").addEventListener("click", async () => {
  await chrome.storage.session.set({ wishRole: { ...currentRole(), asked: Date.now() } });
  const url = chrome.runtime.getURL("wish/wishlog.html");
  // 日誌換頁後，網址後面會多出 #
  const tabs = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
  const opened = tabs.find(({ documentUrl }) => documentUrl?.split("#")[0] === url);
  if (opened) {
    await chrome.tabs.update(opened.tabId, { active: true });
    await chrome.windows.update(opened.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
  window.close();
});

// ---- 通知 ----

const noticeButtons = [...$("notices-menu").querySelectorAll("button")];

function showNotices() {
  $("notices").querySelector("span").textContent = t("notices", { level: notices });
  const label = t({ all: "noticesAllTitle", minimal: "noticesMinimalTitle", off: "noticesOffTitle" }[notices]);
  $("notices").title = label;
  $("notices").setAttribute("aria-label", label);
  for (const button of noticeButtons) button.setAttribute("aria-pressed", button.value === notices);
}

for (const button of noticeButtons) {
  button.addEventListener("click", async () => {
    notices = button.value;
    showNotices();
    $("notices-menu").hidePopover();
    await store.set({ notices });
  });
}

// ---- 分頁、語言與亮／暗模式 ----

const tabs = [$("tab-notes"), $("tab-checkin"), $("tab-redeem"), $("tab-players")];

// 紀錄和玩家資料蓋在分頁上方，關閉後回到打開它的按鈕
let sheetOpener = null;
function openSheet(sheet, opener) {
  sheet.hidden = false;
  sheetOpener = opener;
  showDots();
  if (sheet === $("events-sheet")) loadEvents(true);
  sheet.querySelector(".close-sheet").focus();
}

function closeSheets() {
  for (const sheet of document.querySelectorAll(".sheet")) sheet.hidden = true;
}

for (const button of document.querySelectorAll(".open-sheet")) {
  button.addEventListener("click", () => openSheet($(button.getAttribute("aria-controls")), button));
}
for (const button of document.querySelectorAll(".close-sheet")) {
  button.addEventListener("click", () => {
    closeSheets();
    // 收藏清單更新後，原本的按鈕已經換成新的
    const { uid } = sheetOpener.dataset;
    const opener = sheetOpener.isConnected ? sheetOpener : favoriteElement(uid)?.querySelector(".player");
    (opener ?? $("player-uid")).focus();
  });
}

function selectTab(selected) {
  closeSheets();
  playerRequest++; // 離開分頁後，還沒回來的查詢不再打開畫面
  $("player-search").disabled = false;
  if (playerMessage?.key === "playerLoading") showPlayerMessage(null);
  clearRemoved();
  for (const tab of tabs) {
    const active = tab === selected;
    tab.setAttribute("aria-selected", active);
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute("aria-controls")).hidden = !active;
  }
  showDots();
  if (selected === $("tab-notes")) loadNotes();
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(index + step + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
}

function showThemeLabel() {
  const dark = document.documentElement.dataset.theme === "dark";
  const label = t(dark ? "toLight" : "toDark");
  $("theme").title = label;
  $("theme").setAttribute("aria-label", label);
}

$("theme").addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  showThemeLabel();
});

const VERSION = chrome.runtime.getManifest().version;
const LATEST_RELEASE = "https://api.github.com/repos/YangMak/teyvat-daily/releases/latest";

const isNewer = (version) =>
  version.localeCompare(VERSION, "en", { numeric: true }) > 0;

function showVersion() {
  const link = $("version");
  const hasUpdate = Boolean(latestVersion) && isNewer(latestVersion);
  link.textContent = hasUpdate ? `v${VERSION} · ${t("newVersion")}` : `v${VERSION}`;
  link.title = hasUpdate ? t("newVersionHint", { version: latestVersion }) : t("releases");
  link.classList.toggle("new", hasUpdate);
}

// 一天最多查一次新版，查不到就沿用上次的結果
async function loadLatestVersion() {
  const { release } = await store.get("release");
  latestVersion = release?.version ?? null;
  showVersion();
  if (release && Math.abs(Date.now() - release.time) < DAY_MS) return;

  await store.set({ release: { time: Date.now(), version: latestVersion } });
  try {
    const response = await fetch(LATEST_RELEASE, {
      credentials: "omit",
      signal: AbortSignal.timeout(10000),
    });
    const version = (await response.json()).tag_name?.match(/^v(\d+\.\d+\.\d+)$/)?.[1];
    if (!version) return;
    latestVersion = version;
    await store.set({ release: { time: Date.now(), version } });
    showVersion();
  } catch {
    // 沒有網路或 GitHub 無法連線，明天再查
  }
}

function showLanguage() {
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  document.title = t("appName");
  showVersion();
  for (const element of document.querySelectorAll("[data-text]")) {
    element.textContent = t(element.dataset.text);
  }
  $("role").setAttribute("aria-label", t("roleLabel"));
  for (const button of document.querySelectorAll(".close-sheet")) {
    button.title = t("close");
    button.setAttribute("aria-label", t("close"));
  }
  $("code").setAttribute("aria-label", t("codeHint"));
  $("code").placeholder = t("codeHint");
  $("player-uid").setAttribute("aria-label", t("playerHint"));
  $("player-uid").placeholder = t("playerHint");
  $("remark").setAttribute("aria-label", t("remark"));
  $("remark").placeholder = t("remarkHint");

  // 按鈕顯示要切換過去的語言，並用那個語言說明
  const [short, label, code] =
    lang === "zh" ? ["EN", "Switch to English", "en"] : ["中", "切換為中文", "zh-Hant"];
  $("lang").textContent = short;
  $("lang").title = label;
  $("lang").setAttribute("aria-label", label);
  $("lang").lang = code;

  showNotices();
  showUidState();
  showThemeLabel();
  showAccount(account.key, account.state);
  showRoles(roles ? $("role").value : "");
  showMessage(message);
  showCheckin();
  showNotes();
  showMyPlayer();
  showFavorites();
  showPlayerMessage(playerMessage);
  showPlayer();
  showHistory();
  showAuto();
}

$("lang").addEventListener("click", async () => {
  lang = lang === "zh" ? "en" : "zh";
  showLanguage();
  await store.set({ lang });
  // 章節和活動的名稱由官方提供；查詢便箋後會接著查詢活動
  if (notesLoading || notes?.notes?.quests?.chapter) loadNotes();
  else if (calendar || calendarLoading) loadEvents(!$("events-sheet").hidden);
  if (checkin) await loadCheckin(); // 獎勵名稱由官方提供，要用新的語言重新查詢
});

// 自動兌換進行時，紀錄會即時更新
chrome.storage.onChanged.addListener((changes) => {
  if (changes.history || changes.rewards || changes.items) showHistory();
  if (changes.newCheckin) newCheckin = changes.newCheckin.newValue;
  if (changes.newRedeems) newRedeems = changes.newRedeems.newValue ?? {};
  if (changes.newCheckin || changes.newRedeems) showDots();
  if (changes.lastCheck) showAuto();
  if (changes.lastCheckin) loadCheckin();
  if (changes.captchaDay || changes.checkinSignedOut || changes.autoCheckin) updateCheckinAlert();
  if (changes.redeemSignedOut || changes.autoEnabled) updateRedeemAlert();
});

// 官方啟動器的原神圖示，瀏覽器會暫存一年
const LOGO =
  "https://fastcdn.hoyoverse.com/static-resource-v2/2024/05/30/2e81b12276a2260c10133124e6ead00e_127960437642481968.png";
$("logo").addEventListener("error", () => {
  $("logo").src = "/icon128.png"; // 官方圖示無法載入時改用擴充功能圖示
}, { once: true });
// Chrome 會等頁面載入完才顯示小視窗，所以之後才開始載入官方圖片，網路慢時不會拖住
if (document.readyState !== "complete") {
  await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
}
$("logo").src = LOGO;

({
  savedRole = null,
  notices = "all",
  showUid = false,
  characters = null,
  myPlayers = {},
  favorites = [],
  newCheckin,
  newRedeems = {},
  seen = {},
  seenEvents = {},
} = await store.get([
  "savedRole",
  "notices",
  "showUid",
  "characters",
  "myPlayers",
  "favorites",
  "newCheckin",
  "newRedeems",
  "seen",
  "seenEvents",
]));
({ exportTimes = {} } = await chrome.storage.session.get("exportTimes"));
showLanguage();
setInterval(showCountdown, 1000);
setInterval(showNotes, 30 * 1000); // 推算樹脂與派遣，不會重新查詢
fillRewards();
loadLatestVersion();
updateRedeemAlert();
showPlayerAccess();
resumePlayer();
if (savedRole) loadNotes();
loadCheckin();
loadRoles().catch((error) => showMessage(pluginError(error)));
