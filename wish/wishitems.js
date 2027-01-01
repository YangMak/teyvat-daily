// 角色和武器的編號、名稱與圖示，來自 Project Amber。只有祈願日誌使用。
const API = "https://gi.yatta.moe/api/v2/cht";
const ICONS = "https://gi.yatta.moe/assets/UI";

async function getTable(type) {
  const response = await fetch(`${API}/${type}`, {
    credentials: "omit",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Object.values((await response.json()).data.items);
}

/** 下載對照表：[[編號, 中文, 英文, 圖示檔名, 星級]]。 */
export async function fetchItemTable() {
  const tables = await Promise.all(["avatar", "weapon"].map(getTable));
  return tables
    .flat()
    .filter(({ id, name, route, icon }) => /^\d+$/.test(id) && name && route && icon) // 不含旅行者
    .map(({ id, name, route, icon, rank }) => [String(id), name, route, icon, rank]);
}

/**
 * 準備查詢物品。table 是對照表，names 是 banners.json 的三種語言名稱。
 * 回傳 find(名稱)：{ zh, en, id, icon }，缺少的資料是 undefined。
 */
export function createFind(table, names) {
  const items = new Map();
  for (const [id, zh, en, icon] of table) {
    const item = { id, zh, en, icon };
    items.set(zh, item).set(en, item);
  }
  for (const [en, zh, cn] of Object.values(names)) {
    const item = items.get(zh) ?? items.get(en) ?? { zh, en };
    for (const name of [en, zh, cn]) if (!items.has(name)) items.set(name, item);
  }
  return (name) => items.get(name) ?? { zh: name, en: name };
}

export const iconOf = ({ icon }) => icon && `${ICONS}/${icon}.png`;

/** 角色的名片圖，武器沒有。 */
export function cardOf({ icon }) {
  const name = /^UI_AvatarIcon_(\w+)$/.exec(icon)?.[1];
  // 只有八重神子的檔名不同
  return name && `${ICONS}/namecard/UI_NameCardPic_${name === "Yae" ? "Yae1" : name}_P.png`;
}
