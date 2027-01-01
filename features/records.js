import { networkError } from "../shared/hoyo.js";
import { ROLES_URL } from "./hoyolab.js";
import { RECORD_RESULTS } from "./notes.js";

// HoYoLAB 戰績的角色資料，使用瀏覽器在 hoyolab.com 的登入狀態。只在使用者按下匯出時載入和查詢。
const API = "https://sg-public-api.hoyolab.com/event/game_record/app/genshin/api/character";
const LANGS = { zh: "zh-tw", en: "en-us" }; // 戰績使用的語言代碼和兌換頁不同
const TIMEOUT_MS = 15000;

const RESULTS = { ...RECORD_RESULTS, 10102: { status: "private", key: "recordsPrivate" } };

export const FORMAT_CHANGED = { status: "error", key: "formatChanged" };

export const fileName = (lang) => `genshin-characters_${LANGS[lang]}.csv`;

/** 官方回覆的錯誤，result 是要顯示的訊息。 */
class ApiError extends Error {
  constructor(result) {
    super(result.key);
    this.result = result;
  }
}

async function request(url, options) {
  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...options,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { retcode, message, data } = await response.json();
  if (retcode === 0) return data;
  const params = { message, code: retcode };
  throw new ApiError(RESULTS[retcode] ?? { status: "error", key: "unknown", params });
}

const post = (path, lang, body) =>
  request(`${API}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-rpc-language": LANGS[lang] },
    body: JSON.stringify(body),
  });

/**
 * 自己所有角色的官方資料，名稱使用指定的語言。
 * 回傳 { characters, properties } 或 { error }；properties 是屬性名稱的對照表。
 */
export async function getCharacters({ uid, region }, lang) {
  try {
    // 其他玩家公開的戰績也可能查得到，所以先確認是目前登入的帳號
    const account = await request(`${ROLES_URL}?game_biz=hk4e_global`);
    if (!account.list.some((role) => String(role.game_uid) === uid)) {
      return { error: RESULTS[10104] };
    }
    const role = { role_id: uid, server: region };
    const { list } = await post("list", lang, role);
    const ids = list.map(({ id }) => id);
    const { list: characters, property_map: properties } = await post("detail", lang, {
      ...role,
      character_ids: ids,
    });
    const found = new Set(characters.map(({ base }) => base.id));
    if (!ids.length || characters.length !== ids.length || !ids.every((id) => found.has(id))) {
      return { error: FORMAT_CHANGED };
    }
    return { characters, properties };
  } catch (error) {
    if (error instanceof ApiError) return { error: error.result };
    if (error instanceof TypeError && !/fetch/i.test(error.message)) return { error: FORMAT_CHANGED };
    return { error: networkError(error) };
  }
}
