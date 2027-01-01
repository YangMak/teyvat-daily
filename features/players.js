import { networkError } from "../shared/hoyo.js";

// 其他玩家公開的資料，來自 Enka.Network。只在使用者查詢時連線，不會讀取登入狀態。
const API = "https://enka.network/api/uid";
const CHARACTERS = "https://gi.yatta.moe/api/v2/cht/avatar";
const PICTURES =
  "https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/pfps.json";
const ICONS = "https://gi.yatta.moe/assets/UI";
const TIMEOUT_MS = 15000;
const MIN_TTL_SECONDS = 60;

/** 第一次查詢時才向使用者要求的網站權限。 */
export const ENKA_ACCESS = { origins: ["https://enka.network/*"] };

export const playerPage = (uid) => `https://enka.network/u/${uid}/`;

/** 接受 UID 或 Enka 的玩家網址；格式不對時回傳 null。 */
export function parseUid(input) {
  const text = String(input ?? "").replace(/\s/g, "");
  const uid = text.match(/^(?:https?:\/\/)?enka\.network\/u\/(\d+)/i)?.[1] ?? text;
  return /^\d{9,10}$/.test(uid) ? uid : null;
}

// 伺服器由倒數第 9 位數字決定，亞服的 10 位數 UID 是 18 開頭
const REGIONS = { 6: "os_usa", 7: "os_euro", 8: "os_asia", 9: "os_cht" };
export const regionOf = (uid) => REGIONS[uid.at(-9)] ?? "cn";

const RESULTS = {
  wrong_uid: "playerNotFound",
  not_found: "playerNotFound",
  profile_unavailable: "playerUnavailable",
  maintenance: "enkaMaintenance",
  upstream_busy: "enkaBusy",
  upstream_timeout: "enkaBusy",
};
const HTTP_RESULTS = { 400: "playerNotFound", 404: "playerNotFound", 424: "enkaMaintenance", 429: "enkaBusy" };

// 沒有玩過或沒有公開的項目，官方不會提供欄位
function parse(uid, info, time) {
  const picture = info.profilePicture ?? {};
  return {
    uid,
    time,
    name: info.nickname ?? "",
    signature: info.signature ?? "",
    level: info.level,
    worldLevel: info.worldLevel ?? 0,
    picture: { character: picture.avatarId, id: picture.id },
    achievements: info.finishAchievementNum,
    abyss: info.towerFloorIndex && {
      floor: info.towerFloorIndex,
      chamber: info.towerLevelIndex,
      stars: info.towerStarIndex,
    },
    theater: info.theaterActIndex && { act: info.theaterActIndex, stars: info.theaterStarIndex },
    stygian: info.stygianIndex && { difficulty: info.stygianIndex, seconds: info.stygianSeconds },
    // 沒有 talentLevel 代表 0 命，或玩家沒有公開命之座
    showcase: (info.showAvatarInfoList ?? []).map((item) => ({
      id: item.avatarId,
      level: item.level,
      element: item.energyType,
      constellation: item.talentLevel,
    })),
  };
}

// Enka 希望每個工具標明自己的名稱，但 Chrome 會忽略 fetch 設定的 User-Agent，要用規則改寫
async function identify() {
  const { version } = chrome.runtime.getManifest();
  const value = `TeyvatDaily/${version} (+https://github.com/YangMak/teyvat-daily)`;
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [1],
    addRules: [
      {
        id: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [{ header: "user-agent", operation: "set", value }],
        },
        condition: { urlFilter: "||enka.network/api/", initiatorDomains: [chrome.runtime.id] },
      },
    ],
  });
}

/** 回傳 { player, until } 或 { error }。until 之前重新查詢只會得到相同的資料。 */
export async function getPlayer(uid) {
  try {
    await identify();
    const response = await fetch(`${API}/${uid}/?info`, {
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null); // 流量限制的回應可能不是 JSON
    if (response.ok && body?.playerInfo && !body.profileUnavailable) {
      const time = Date.now();
      const seconds = Math.max(MIN_TTL_SECONDS, Number(body.ttl) || 0);
      return { player: parse(uid, body.playerInfo, time), until: time + seconds * 1000 };
    }
    if (body?.profileUnavailable) return { error: { status: "error", key: "playerUnavailable" } };
    const key = RESULTS[body?.code] ?? HTTP_RESULTS[response.status];
    if (key) return { error: { status: "error", key } };
    throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    return { error: networkError(error) };
  }
}

// ---- 角色名稱與圖示 ----

async function getJson(url) {
  const response = await fetch(url, {
    credentials: "omit",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** 下載對照表：{ list: { [角色編號]: [中文, 英文, 圖示檔名, 星級] }, pictures: { [頭像編號]: 圖示檔名 } }。 */
export async function fetchCharacters() {
  const [characters, pictures] = await Promise.all([
    getJson(CHARACTERS),
    getJson(PICTURES).catch(() => ({})), // 只影響玩家頭像
  ]);
  const list = {};
  for (const { id, name, route, icon, rank } of Object.values(characters.data.items)) {
    const [key, element] = String(id).split("-"); // 旅行者每種元素各有一筆
    list[key] ??= [name, element ? "Traveler" : route, icon, rank];
  }
  const icons = Object.entries(pictures).map(([id, { IconPath }]) => [
    id,
    IconPath?.match(/(UI_AvatarIcon_\w+?)(?:_Circle)?\.png$/)?.[1],
  ]);
  return { list, pictures: Object.fromEntries(icons.filter(([, icon]) => icon)) };
}

const iconUrl = (icon) => (icon ? `${ICONS}/${icon}.png` : null);

/** 角色的名稱與圖示；對照表沒有時回傳 undefined。 */
export function findCharacter(characters, id) {
  const found = characters?.list?.[id];
  return found && { zh: found[0], en: found[1], icon: iconUrl(found[2]), rank: found[3] };
}

const ELEMENTS = { 1: "Fire", 2: "Water", 3: "Grass", 4: "Electric", 5: "Ice", 7: "Wind", 8: "Rock" };

/** 元素圖示的網址；沒有元素（例如還沒共鳴的旅行者）時回傳 null。 */
export const elementUrl = (element) =>
  iconUrl(ELEMENTS[element] && `UI_Buff_Element_${ELEMENTS[element]}`);

/** 玩家頭像的網址；找不到時回傳 null。 */
export function pictureUrl(characters, { character, id } = {}) {
  return iconUrl(characters?.pictures?.[id]) ?? findCharacter(characters, character)?.icon ?? null;
}

/** 對照表是否缺少這位玩家用到的角色或頭像。 */
export function isMissing(characters, { picture, showcase }) {
  return (
    (Boolean(picture.id || picture.character) && !pictureUrl(characters, picture)) ||
    showcase.some(({ id }) => !findCharacter(characters, id))
  );
}
