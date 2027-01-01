import { LANGS, networkError } from "../shared/hoyo.js";

// 讀取自己的祈願紀錄，使用瀏覽器在官方兌換頁的登入狀態。
// 金鑰（authkey）可以讀取祈願紀錄，所以只留在記憶體，不儲存，也不放進錯誤訊息或 console。
const AUTHKEY_URL =
  "https://api-account-os.hoyoverse.com/binding/api/genAuthKeyByCookieToken";
const WISHES_URL =
  "https://public-operation-hk4e-sg.hoyoverse.com/gacha_info/api/getGachaLog";
/** 讀取紀錄需要的權限，第一次更新時才要求。 */
export const WISH_ACCESS = { origins: ["https://public-operation-hk4e-sg.hoyoverse.com/*"] };

const GAME = { game_biz: "hk4e_global", auth_appid: "webview_gacha" };
const TIMEOUT_MS = 15000;
const PAGE_SIZE = 20; // 官方一次最多 20 筆
const PAGE_GAP_MS = 500; // 每個請求的間隔，換祈願池時也一樣，避免請求太頻繁
const TOO_OFTEN = -110;
const MAX_RETRIES = 4;
const NETWORK_RETRIES = 2; // 連線中斷時再試，才不用整池重讀
const NETWORK_WAIT_MS = 3000;
const LOGIN_CODES = [-100, -1071, 10001];
const KEY_CODES = [-100, -101]; // 讀取紀錄時，-100 是金鑰錯誤，-101 是金鑰過期

const FORMAT_CHANGED = { status: "error", key: "wishFormat" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 請求失敗時丟出，result 是要顯示的訊息。 */
class WishError extends Error {
  constructor(result, offline = false) {
    super(result.key);
    this.result = result;
    this.offline = offline;
  }
}

async function request(url, options) {
  let text;
  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error", // 網址裡有金鑰，不能跟著轉到別的網站
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...options,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    text = await response.text();
  } catch (error) {
    throw new WishError(networkError(error), true);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new WishError(FORMAT_CHANGED); // 原本的錯誤訊息會引用內容，可能包含金鑰
  }
}

async function requestAgain(url, options) {
  for (let retries = 0; ; retries++) {
    try {
      return await request(url, options);
    } catch (error) {
      if (!error.offline || retries >= NETWORK_RETRIES) throw error;
      await sleep(NETWORK_WAIT_MS);
    }
  }
}

const unknown = ({ message, retcode }) =>
  new WishError({ status: "error", key: "unknown", params: { message, code: retcode } });

/** 換取這個角色的金鑰，約一天後失效。失敗時丟出有 result 的錯誤。 */
export async function getAuthkey({ uid, region }) {
  const body = await request(AUTHKEY_URL, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...GAME, game_uid: uid, region }),
  });
  if (LOGIN_CODES.includes(body?.retcode)) {
    throw new WishError({ status: "login", key: "needLogin" });
  }
  if (body?.retcode !== 0) throw unknown(body ?? {});
  const key = body.data?.authkey;
  if (!key) throw new WishError(FORMAT_CHANGED);
  return key.includes("%") ? decodeURIComponent(key) : key; // 避免重複編碼
}

let lastPage = -Infinity; // 上次讀完一頁的時間，不受電腦時間調整影響
async function getPage(authkey, type, endId, lang) {
  const query = new URLSearchParams({
    authkey_ver: "1",
    sign_type: "2",
    ...GAME,
    authkey,
    lang: LANGS[lang],
    gacha_type: type,
    size: String(PAGE_SIZE),
    end_id: endId,
  });
  await sleep(Math.max(0, lastPage + PAGE_GAP_MS - performance.now()));
  for (let retries = 0; ; retries++) {
    const body = await requestAgain(`${WISHES_URL}?${query}`, { credentials: "omit" });
    lastPage = performance.now();
    if (body?.retcode === 0) {
      if (!Array.isArray(body.data?.list)) throw new WishError(FORMAT_CHANGED);
      return body.data.list;
    }
    if (KEY_CODES.includes(body?.retcode)) throw new WishError({ status: "error", key: "wishKey" });
    if (body?.retcode !== TOO_OFTEN) throw unknown(body ?? {});
    if (retries >= MAX_RETRIES) throw new WishError({ status: "error", key: "tooOften" });
    await sleep(2000 * 2 ** retries);
  }
}

function parse(item, uid, lang) {
  const valid =
    /^\d+$/.test(item.id) &&
    /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(item.time) &&
    /^[345]$/.test(item.rank_type) &&
    item.gacha_type &&
    item.name &&
    (item.uid === undefined || String(item.uid) === uid);
  if (!valid) throw new WishError(FORMAT_CHANGED);
  return {
    id: String(item.id), // 19 位數，超過整數的安全範圍，必須用文字
    type: String(item.gacha_type),
    time: item.time, // 伺服器當地時間，照官方的文字保存
    name: item.name,
    kind: item.item_type ?? "",
    item: String(item.item_id ?? ""),
    rank: Number(item.rank_type),
    lang: LANGS[lang],
  };
}

/**
 * 讀取一個祈願池，新的在前。遇到 until（上次讀到的最新一筆）就停止，沒有時讀到最後。
 * reached 代表有接上上次的紀錄。中途失敗會丟出錯誤，不回傳一部分，才不會留下缺口。
 */
export async function getWishes(authkey, type, { uid, lang, until, onPage }) {
  const records = new Map();
  let endId = "0";
  for (;;) {
    const list = await getPage(authkey, type, endId, lang);
    for (const item of list) {
      const record = parse(item, uid, lang);
      if (record.id === until) return { records: [...records.values()], reached: true };
      if (records.has(record.id)) throw new WishError(FORMAT_CHANGED); // 沒有往下一頁，避免一直重複
      records.set(record.id, record);
    }
    onPage?.(records.size);
    if (list.length < PAGE_SIZE) return { records: [...records.values()], reached: false };
    endId = list.at(-1).id;
  }
}
