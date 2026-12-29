import { getRedeemAlert, getRoles, giftPage, parseCode, pickRole, redeem } from "./hoyo.js";
import { getEvents } from "./events.js";
import {
  CHECKIN_UTC_OFFSET_MS,
  checkIn,
  checkinDay,
  checkinPage,
  DAY_MS,
  getCheckin,
  getCheckinAlert,
  getRecords,
  getSigned,
} from "./hoyolab.js";
import { getLang, translate } from "./i18n.js";
import { fetchItems, findItem } from "./items.js";
import { getNotes } from "./notes.js";
import { fetchCharacters, getPlayer, isMissing } from "./players.js";
import { fetchCodes } from "./sources.js";

const ALARM = "check-codes";
const CHECK_MINUTES = 180;
const REDEEM_GAP_MS = 6000; // 兩次兌換的間隔，避免請求太頻繁
const MAX_PER_RUN = 20;
const MAX_FAILURES = 5; // 同一組碼一直得到不明結果時，最多試幾次
const HISTORY_LIMIT = 200; // 每個角色最多保留幾筆紀錄
const MINUTE_MS = 60 * 1000;
const NOTES_CACHE_MS = 5 * MINUTE_MS;
const HOUR_MS = 60 * MINUTE_MS;
const PLAYERS_LIMIT = 30; // 暫存幾位查過的玩家
const CHARACTERS_VERSION = 2; // 對照表的格式，2 起包含星級

const CHECKIN_ALARM = "auto-checkin";
const BADGE_ALARM = "clear-badge";
const CHECKIN_RETRY_MAX_MS = 3 * HOUR_MS;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const store = chrome.storage.local;

// ---- 圖示上的驚嘆號 ----

const nextCheckinDay = () => (checkinDay() + 1) * DAY_MS - CHECKIN_UTC_OFFSET_MS;

// 簽到或兌換需要使用者處理時顯示
async function showBadge() {
  const [checkinAlert, redeemAlert] = await Promise.all([getCheckinAlert(), getRedeemAlert()]);
  await chrome.action.setBadgeBackgroundColor({ color: "#d92d36" });
  await chrome.action.setBadgeTextColor({ color: "#ffffff" });
  await chrome.action.setBadgeText({ text: checkinAlert || redeemAlert ? "!" : "" });
  // 人機驗證只影響當天，換日時清除
  if (checkinAlert === "captcha") {
    await chrome.alarms.create(BADGE_ALARM, { when: nextCheckinDay() });
  }
}

// ---- 紀錄 ----

// 處理過的碼，依角色分開：{ [uid]: { [大寫兌換碼]: status } }
async function getDone() {
  const { done, history = [] } = await store.get(["done", "history"]);
  if (done) return done;
  // 從 0.1.0 升級：沿用手動兌換的紀錄
  const migrated = {};
  for (const entry of history) {
    if (entry.final) (migrated[entry.uid] ??= {})[entry.code.toUpperCase()] = entry.status;
  }
  return migrated;
}

async function writeRecord(entry) {
  const done = await getDone();
  const { history = [], failures = {} } = await store.get(["history", "failures"]);
  const code = entry.code.toUpperCase();
  const failureKey = `${entry.uid}:${code}`;
  let finished = entry.final;

  if (finished) {
    delete failures[failureKey];
  } else if (entry.auto && (entry.status === "error" || entry.status === "level")) {
    failures[failureKey] = (failures[failureKey] ?? 0) + 1;
    finished = failures[failureKey] >= MAX_FAILURES;
    if (finished) delete failures[failureKey];
  }
  if (finished) (done[entry.uid] ??= {})[code] = entry.status;

  const entries = [entry, ...history];
  const oldest = entries.filter((item) => item.uid === entry.uid)[HISTORY_LIMIT];
  await store.set({ done, failures, history: entries.filter((item) => item !== oldest) });
}

// 排隊寫入，避免手動與自動同時兌換時互相覆蓋
let writing = Promise.resolve();
function record(entry) {
  const result = writing.then(() => writeRecord(entry));
  writing = result.catch(() => {});
  return result;
}

// ---- 獎勵內容 ----

// 只影響顯示，失敗時不能中斷兌換
async function saveRewards({ codes, rewards }) {
  try {
    const { rewards: saved = {}, items, itemsTime = 0 } = await store.get([
      "rewards",
      "items",
      "itemsTime",
    ]);
    await store.set({ rewards: { ...saved, ...rewards }, rewardsTime: Date.now() });

    // 對照表沒有的物品可能是新版本才加入的，但一天最多重新下載一次
    const names = codes.flatMap((code) => rewards[code] ?? []).map((reward) => reward.name);
    const outdated =
      Date.now() - itemsTime > 24 * HOUR_MS && names.some((name) => !findItem(items, name));
    if (!items || outdated) await store.set({ items: await fetchItems(), itemsTime: Date.now() });
  } catch (error) {
    console.warn("無法更新獎勵內容", error);
  }
}

// 小視窗發現有紀錄缺少獎勵內容時呼叫，一小時最多查一次
async function refreshRewards() {
  const { items, rewardsTime = 0 } = await store.get(["items", "rewardsTime"]);
  if (items && Date.now() - rewardsTime < HOUR_MS) return;
  await saveRewards(await fetchCodes());
}

// ---- 兌換 ----

const signedOut = () => store.set({ redeemSignedOut: true });

// 查詢角色，同時記下登入是否過期；連線問題時不變
async function loadRoles() {
  const reply = await getRoles();
  if (reply.error?.status === "login") await signedOut();
  if (reply.roles || reply.error?.key === "noCharacter") await store.remove("redeemSignedOut");
  return reply;
}

async function redeemManually(input, role) {
  const code = parseCode(input);
  if (!code) return { status: "invalid", final: false, key: "badInput" };
  if (!role?.uid || !role?.region) return { status: "error", final: false, key: "roleFirst" };

  const entry = { ...(await redeem(code, role)), code, uid: role.uid, time: Date.now() };
  if (entry.status === "login") await signedOut();
  await record(entry);
  return entry;
}

// 通知中心還留著相同代號的通知時，Windows 只會取代內容，不會跳出來，所以每次都用新的代號
async function notify(kind, key, params) {
  const lang = await getLang();
  const shown = Object.keys(await chrome.notifications.getAll());
  const older = shown.filter((id) => id.split(":")[0] === kind);
  await Promise.all(older.map((id) => chrome.notifications.clear(id)));
  await chrome.notifications.create(`${kind}:${Date.now()}`, {
    type: "basic",
    iconUrl: "icon128.png",
    title: translate(lang, "appName"),
    message: translate(lang, key, params),
  });
}

// 使用者選的通知程度：all（全部）、minimal（只通知需要使用者處理的）、off（關閉）
async function getNotices() {
  const { notices = "all" } = await store.get("notices");
  return notices;
}

// 登入過期只提醒一次，重新登入後才會再提醒
async function remindLogin() {
  const { loginReminded } = await store.get("loginReminded");
  if (loginReminded || (await getNotices()) === "off") return;
  await store.set({ loginReminded: true });
  await notify("login", "loginNotice");
}

/** 回傳要顯示的訊息：[{ key, params }]。 */
async function checkCodes() {
  const { roles, error } = await loadRoles();
  if (error) {
    if (error.status === "login") await remindLogin();
    return [error];
  }
  await store.remove("loginReminded");

  const role = await pickRole(roles);
  if (!role) return [{ key: "autoRoleFirst" }];

  const done = (await getDone())[role.uid] ?? {};
  const listed = await fetchCodes();
  await saveRewards(listed);
  const codes = listed.codes.filter((code) => !Object.hasOwn(done, code));
  if (!codes.length) return [{ key: "noNewCodes" }];

  const redeemed = [];
  let tried = 0;
  let unclear = 0; // 連續沒有確定結果的次數
  let stopped = null;
  for (const code of codes.slice(0, MAX_PER_RUN)) {
    if (tried > 0) await sleep(REDEEM_GAP_MS);
    const result = await redeem(code, role);
    if (result.status === "login") {
      await signedOut();
      await remindLogin();
      stopped = result;
      break;
    }
    if (result.retcode === undefined) {
      stopped = result; // 連線問題，下次再試
      break;
    }
    tried++;
    await record({ ...result, code, uid: role.uid, time: Date.now(), auto: true });
    if (result.status === "success") {
      redeemed.push(code);
      // 小視窗用來提示有新的紀錄，依角色分開
      const { newRedeems = {} } = await store.get("newRedeems");
      await store.set({ newRedeems: { ...newRedeems, [role.uid]: Date.now() } });
    }
    unclear = result.final ? 0 : unclear + 1;
    if (unclear >= 2) {
      stopped = { key: "paused" };
      break;
    }
  }

  if (redeemed.length && (await getNotices()) === "all") {
    const region = translate(await getLang(), role.region) ?? role.regionName;
    await notify("redeemed", "redeemedNotice", { region, codes: redeemed });
  }
  const summary = { key: "summary", params: { tried, redeemed: redeemed.length } };
  return stopped ? [summary, stopped] : [summary];
}

// 同時間只跑一次；重複觸發會等同一次的結果
let running = null;
function runCheck() {
  running ??= checkCodes()
    .catch((error) => [
      error.key ? { key: error.key } : { key: "checkFailed", params: { reason: error.message } },
    ])
    .then(async (results) => {
      const messages = results.map(({ key, params }) => ({ key, params }));
      const lastCheck = { time: Date.now(), messages };
      await store.set({ lastCheck });
      return lastCheck;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

async function runAutomatically() {
  const { autoEnabled = false } = await store.get("autoEnabled");
  if (autoEnabled) await runCheck();
}

// ---- 簽到 ----

// 依官方的回應更新需要處理的狀態；連線問題時不變
async function rememberCheckin({ signed, error }) {
  if (error?.status === "login") await store.set({ checkinSignedOut: true });
  if (!error) await store.remove(signed ? ["checkinSignedOut", "captchaDay"] : "checkinSignedOut");
}

async function loadCheckin() {
  const checkin = await getCheckin();
  await rememberCheckin(checkin);
  return checkin;
}

// 重複觸發時等同一次的結果，不會送出兩次簽到
let checkingIn = null;
function runCheckIn() {
  checkingIn ??= checkIn()
    .then(async (reply) => {
      if (reply.result.status === "captcha") await store.set({ captchaDay: checkinDay() });
      await rememberCheckin(reply.checkin);
      return reply;
    })
    .finally(() => {
      checkingIn = null;
    });
  return checkingIn;
}

async function isAutoCheckin() {
  const { autoCheckin = false } = await store.get("autoCheckin");
  return autoCheckin;
}

// 需要使用者處理時提醒。problem 相同就不再提醒，恢復正常後才會重來
async function remindCheckin(problem, id, key) {
  const { checkinReminded } = await store.get("checkinReminded");
  if (checkinReminded === problem || (await getNotices()) === "off") return;
  await store.set({ checkinReminded: problem });
  await notify(id, key);
}

/** 今天還沒簽到才簽。回傳 done、login、captcha、retry，或 null（中途被關閉）。 */
async function tryCheckIn() {
  const today = checkinDay();
  const { signed, today: officialDate, error } = await getSigned();
  await rememberCheckin({ signed, error });
  // 電腦時鐘較快時官方還沒換日，查到的是前一天的狀態，要稍後再查一次
  const localDate = new Date(Date.now() + CHECKIN_UTC_OFFSET_MS).toISOString().slice(0, 10);
  const tooEarly = officialDate < localDate;
  let status = error?.status ?? (signed ? "used" : null);
  let award;
  if (!status) {
    // 今天已經被要求人機驗證時不再送出，等使用者自己簽到
    const { captchaDay } = await store.get("captchaDay");
    if (captchaDay === today) return "captcha";
    if (!(await isAutoCheckin())) return null;
    const { result, checkin } = await runCheckIn();
    status = result.status;
    award = checkin.award;
  }

  if (status === "login") {
    await remindCheckin("login", "checkin-login", "checkinLoginNotice");
    return "login";
  }
  if (status === "captcha") {
    await remindCheckin(`captcha-${today}`, "checkin-captcha", "checkinCaptchaNotice");
    return "captcha";
  }
  if (status !== "success" && status !== "used") return "retry";

  await store.remove("checkinReminded");
  if (status === "success") await store.set({ newCheckin: Date.now() });
  if (status === "success" && (await getNotices()) === "all") {
    await notify("checkin", "checkinNotice", { award });
  }
  return tooEarly ? "retry" : "done";
}

// 連線問題 5 分鐘後重試，之後間隔加倍；登入過期時每 3 小時看一次；其他等明天
function nextCheckin(status, retries) {
  if (status === "retry") {
    return Date.now() + Math.min(5 * MINUTE_MS * 2 ** (retries - 1), CHECKIN_RETRY_MAX_MS);
  }
  if (status === "login") return Date.now() + CHECKIN_RETRY_MAX_MS;
  return nextCheckinDay() + (1 + Math.random()) * MINUTE_MS; // 00:01 到 00:02 之間，避免都在同一秒送出
}

async function autoCheckIn() {
  if (!(await isAutoCheckin())) {
    await chrome.alarms.clear(CHECKIN_ALARM);
    return;
  }
  const status = await tryCheckIn().catch((error) => {
    console.warn("自動簽到失敗", error);
    return "retry";
  });
  if (!status || !(await isAutoCheckin())) {
    await chrome.alarms.clear(CHECKIN_ALARM);
    return;
  }
  const { lastCheckin } = await store.get("lastCheckin");
  const retries = status === "retry" ? (lastCheckin?.retries ?? 0) + 1 : 0;
  await chrome.alarms.create(CHECKIN_ALARM, { when: nextCheckin(status, retries) });
  await store.set({ lastCheckin: { time: Date.now(), status, retries } });
}

// 排隊執行，剛切換開關時也會以最後的設定為準
let autoCheckingIn = Promise.resolve();
function runAutoCheckIn() {
  const result = autoCheckingIn.then(autoCheckIn);
  autoCheckingIn = result.catch(() => {});
  return result;
}

// ---- 即時便箋 ----

// 只在小視窗需要時查詢，5 分鐘內重複打開會沿用上次的結果
async function loadNotes({ role, refresh }) {
  const lang = await getLang();
  const { notes: saved } = await chrome.storage.session.get("notes");
  const age = Date.now() - saved?.notes.time;
  // 只有魔神任務的章節名稱和語言有關
  const readable = saved?.lang === lang || !saved?.notes.quests?.chapter;
  if (!refresh && readable && saved?.uid === role.uid && age >= 0 && age < NOTES_CACHE_MS) {
    return { notes: saved.notes };
  }
  const result = await getNotes(role, lang);
  if (result.notes) {
    await chrome.storage.session.set({ notes: { uid: role.uid, lang, notes: result.notes } });
  }
  return result;
}

// 打開小視窗時每個角色一天最多查一次，有活動結束後會再查；打開活動頁時沿用 5 分鐘內的結果
async function loadEvents({ role, opened }) {
  const { calendars = {} } = await store.get("calendars");
  const saved = calendars[role.uid];
  const now = Date.now();
  const older = (time, limit) => !time || Math.abs(now - time) >= limit;
  const ended = saved?.events?.some(({ end }) => end <= now && end > saved.tried);
  const due = opened ? older(saved?.time, NOTES_CACHE_MS) : older(saved?.tried, DAY_MS) || ended;
  if (!due) return { events: saved.events, time: saved.time };

  const { events, error } = await getEvents(role);
  const entry = events ? { events, time: now, tried: now } : { ...saved, tried: now };
  const { calendars: latest = {} } = await store.get("calendars");
  await store.set({ calendars: { ...latest, [role.uid]: entry } });
  return { events: entry.events, time: entry.time, error };
}

// ---- 玩家 ----

// 只有遇到對照表沒有的角色才下載，一天最多一次。只影響名稱與圖示，失敗時仍顯示其他資料
async function updateCharacters(player) {
  const { characters } = await store.get("characters");
  if (characters?.version === CHARACTERS_VERSION) {
    if (!isMissing(characters, player)) return;
    if (Math.abs(Date.now() - characters.time) < DAY_MS) return;
  }
  try {
    const table = { ...(await fetchCharacters()), version: CHARACTERS_VERSION, time: Date.now() };
    await store.set({ characters: table });
  } catch (error) {
    console.warn("無法更新角色對照表", error);
  }
}

// 只在使用者查詢時連線，Enka 的資料還沒更新前沿用上次的結果
async function loadPlayer({ uid, mine }) {
  const { players = {} } = await chrome.storage.session.get("players");
  const saved = players[uid];
  const now = Date.now();
  const fresh = saved && now >= saved.player.time && now < saved.until;
  const result = fresh ? saved : await getPlayer(uid);
  if (result.error) return { error: result.error };

  const { player, until } = result;
  if (!fresh) {
    const others = Object.entries(players).filter(([key]) => key !== uid);
    others.sort(([, a], [, b]) => b.player.time - a.player.time);
    const kept = Object.fromEntries(others.slice(0, PLAYERS_LIMIT - 1));
    await chrome.storage.session.set({ players: { ...kept, [uid]: { player, until } } });
  }
  // 自己的資料留在電腦上，下次打開清單時不用重新查詢
  if (mine) {
    const { myPlayers = {} } = await store.get("myPlayers");
    await store.set({ myPlayers: { ...myPlayers, [uid]: player } });
  }
  await updateCharacters(player);
  return { player };
}

// ---- 事件 ----

async function ensureAlarm() {
  if (!(await chrome.alarms.get(ALARM))) {
    await chrome.alarms.create(ALARM, { periodInMinutes: CHECK_MINUTES });
  }
  // 簽到的鬧鐘只響一次，執行完才排下一次；先補上，中途被中斷時才不會停擺
  if ((await isAutoCheckin()) && !(await chrome.alarms.get(CHECKIN_ALARM))) {
    await chrome.alarms.create(CHECKIN_ALARM, { delayInMinutes: 1 });
  }
}
const alarmsReady = ensureAlarm();

showBadge(); // 重新啟動瀏覽器後，圖示上的文字不會保留
chrome.storage.onChanged.addListener((changes) => {
  const keys = ["captchaDay", "checkinSignedOut", "autoCheckin", "redeemSignedOut", "autoEnabled"];
  if (keys.some((key) => changes[key])) return showBadge();
});

for (const event of [chrome.runtime.onInstalled, chrome.runtime.onStartup]) {
  event.addListener(runAutomatically);
  event.addListener(() => alarmsReady.then(runAutoCheckIn));
}
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) return runAutomatically();
  if (alarm.name === CHECKIN_ALARM) return alarmsReady.then(runAutoCheckIn);
  if (alarm.name === BADGE_ALARM) return showBadge();
});

chrome.notifications.onClicked.addListener(async (id) => {
  chrome.notifications.clear(id);
  const [kind] = id.split(":");
  if (kind === "login") chrome.tabs.create({ url: giftPage(await getLang()) });
  if (kind === "checkin-login" || kind === "checkin-captcha") {
    chrome.tabs.create({ url: checkinPage(await getLang()) });
  }
});

const handlers = {
  roles: () => loadRoles(),
  redeem: ({ code, role }) => redeemManually(code, role),
  check: () => runCheck(),
  rewards: () => refreshRewards(),
  checkinStatus: () => loadCheckin(),
  checkinRecords: ({ page }) => getRecords(page),
  checkin: () => runCheckIn(),
  notes: (message) => loadNotes(message),
  events: (message) => loadEvents(message),
  player: (message) => loadPlayer(message),
  autoCheckin: () => alarmsReady.then(runAutoCheckIn),
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  handler(message).then(sendResponse, (error) =>
    sendResponse({
      status: "error",
      final: false,
      key: "pluginError",
      params: { reason: error.message },
    }),
  );
  return true; // 非同步回覆
});
