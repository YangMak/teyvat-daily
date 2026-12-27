// 把官方的角色資料整理成 CSV。不使用 chrome API，也不連線。

// 各元素的傷害加成編號。固定值和百分比的名稱相同，所以屬性一律用編號判斷
const ELEMENTS = { Pyro: 40, Electro: 41, Hydro: 42, Dendro: 43, Anemo: 44, Geo: 45, Cryo: 46 };
// 生命值上限、攻擊力、防禦力、元素精通、暴擊率、暴擊傷害、元素充能效率、治療加成
const STATS = [2000, 2001, 2002, 28, 20, 22, 23, 26];
const PHYSICAL = 30;
const SLOTS = [1, 2, 3, 4, 5]; // 花、羽、沙、杯、冠

/** 缺少資料時中止，避免產生錯誤的檔案。 */
function need(value) {
  if (value === undefined || value === null || value === "") throw new Error("missing data");
  return value;
}

/** "17.5%" → "17.5"。暴擊率可能是負數。 */
function number(value) {
  const found = String(need(value)).match(/^(-?\d+(?:\.\d+)?)%?$/);
  if (!found) throw new Error(`not a number: ${value}`);
  return found[1];
}

const isPercent = (value) => String(value).endsWith("%");

function characterRow({ base, weapon, relics, skills, ...panels }, properties, t) {
  const nameOf = (id) => need(properties[id]?.name);
  const stat = ({ property_type: id, value, times }) => {
    number(value);
    return `${nameOf(id)} ${value}${times ? `(+${times})` : ""}`;
  };

  // 莫娜多了一個衝刺，所以爆發要取最後一個
  const talents = skills.filter((skill) => skill.skill_type === 1);
  if (talents.length < 3) throw new Error("missing talents");

  const panel = [...panels.base_properties, ...panels.extra_properties, ...panels.element_properties];
  const final = (id) => number(panel.find((item) => item.property_type === id)?.final);

  const sub = weapon.sub_property; // 有些武器沒有副屬性
  const sets = new Map();
  for (const { set } of relics) sets.set(need(set.name), (sets.get(set.name) ?? 0) + 1);
  const relicText = (slot) => {
    const relic = relics.find((item) => item.pos === slot);
    if (!relic) return "";
    return t("exportRelic", {
      set: relic.set.name,
      rarity: need(relic.rarity),
      level: need(relic.level),
      main: stat(relic.main_property),
      subs: relic.sub_property_list.map(stat),
    });
  };

  return [
    need(base.id),
    need(base.name),
    t("exportElements")[base.element] ?? "", // 還沒共鳴的旅行者沒有元素
    need(base.rarity),
    need(base.level),
    need(base.actived_constellation_num),
    need(base.fetter),
    ...[talents[0], talents[1], talents.at(-1)].map((talent) => need(talent.level)),
    need(weapon.id),
    need(weapon.name),
    need(weapon.type_name),
    need(weapon.rarity),
    need(weapon.level),
    need(weapon.affix_level),
    number(weapon.main_property.final),
    // 數值欄只有數字，所以由名稱標明是百分比
    sub ? nameOf(sub.property_type) + (isPercent(sub.final) ? "%" : "") : "",
    sub ? number(sub.final) : "",
    ...STATS.map(final),
    ELEMENTS[base.element] ? final(ELEMENTS[base.element]) : "",
    final(PHYSICAL),
    relics.length,
    [...sets].map(([name, count]) => `${name}×${count}`).join(t("exportSeparator")),
    ...SLOTS.map(relicText),
  ];
}

const cell = (value) => (/[",\r\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : value);

/**
 * 一個角色一列。t(key, params) 回傳要使用的語言的文字。
 * 資料不完整時會丟出錯誤。開頭的 BOM 讓 Excel 正確顯示中文。
 */
export function createCsv(characters, properties, t) {
  const rows = characters.map((character) => characterRow(character, properties, t));
  const lines = [t("exportColumns"), ...rows].map((row) => row.map(cell).join(","));
  return `\ufeff${lines.join("\r\n")}\r\n`;
}
