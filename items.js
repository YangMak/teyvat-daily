// 物品的繁中名稱與圖示，來自玩家維護的 Project Amber。
const API = "https://gi.yatta.moe/api/v2";
const ICONS = "https://gi.yatta.moe/assets/UI";

/** 用物品編號取得圖示網址。 */
export const itemIcon = (id) => `${ICONS}/UI_ItemIcon_${id}.png`;

const normalize = (name) =>
  name
    .trim()
    .toLowerCase()
    .replace(/^"|"$/g, "")
    .replace(/’/g, "'");

/** 拆出名稱與數量，支援「Mora*20000」「Mora ×20,000」「100 Primogems」「Mora 20000」。 */
export function parseReward(text) {
  const value = String(text).trim();
  const match =
    value.match(/^(?<name>.+?)\s*[*×]\s*(?<count>[\d,]+)$/) ??
    value.match(/^(?<name>.+?)\s+x?(?<count>[\d,]+)$/i) ??
    value.match(/^(?<count>[\d,]+)\s+(?<name>.+)$/);
  if (!match) return { name: value, count: 1 };
  return { name: match.groups.name, count: Number(match.groups.count.replaceAll(",", "")) };
}

/** 在對照表中找物品；找不到時回傳 undefined。 */
export function findItem(items, name) {
  const key = normalize(name);
  for (const candidate of [key, key.replace(/s$/, "")]) {
    if (items && Object.hasOwn(items, candidate)) {
      const [label, icon] = items[candidate];
      return { label, icon: `${ICONS}/${icon}.png` };
    }
  }
  return undefined;
}

async function getItems(type) {
  const response = await fetch(`${API}/cht/${type}`, {
    credentials: "omit",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Object.values((await response.json()).data.items);
}

/** 下載對照表：{ [英文名稱小寫]: [繁中名稱, 圖示檔名] }。繁中資料的 route 就是英文名稱。 */
export async function fetchItems() {
  const items = {};
  for (const table of await Promise.all(["material", "food"].map(getItems))) {
    for (const { route, name, icon } of table) {
      if (!route || !icon) continue;
      items[normalize(route)] ??= [name || route, icon];
    }
  }
  return items;
}
