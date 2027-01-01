// 合併、匯出和匯入祈願紀錄。不使用 chrome API，也不連線。
//
// 一個角色的資料：{ pools: { [祈願池]: { records, synced, checked } }, gaps, updated }
// records 新的在前；從檔案匯入的紀錄有 file: true。
// synced 是上次從官方讀到的最新一筆，下次讀到這裡就能停止。
// checked 是上次讀完這一池的時間，沒有新紀錄時也會更新。
// updated 是上次從官方更新的時間，imported 是上次匯入檔案的時間。
// gaps 是太久沒更新，官方可能已經刪掉的區段：{ pool, from, to }。

import { shift } from "./pity.js";

/** 依顯示順序。301 包含第二個角色池 400，兩者共用保底。 */
export const POOLS = ["301", "302", "200", "500", "100"];
const poolOf = (type) => (type === "400" ? "301" : type);

const UIGF_VERSION = "v4.2";
// 官方至少保留這麼久，這段時間內讀過就不會有缺口。實測保留將近一年，這裡取比較短的時間
const SAFE_MS = 150 * 24 * 60 * 60 * 1000;
const LANG_CODES = ["zh-tw", "zh-cn", "en-us"];

/** 國際服 UID 的伺服器；其他 UID 回傳 null。 */
export function regionOf(uid) {
  const server = /^(1?\d)\d{8}$/.exec(uid)?.[1];
  return { 6: "os_usa", 7: "os_euro", 8: "os_asia", 18: "os_asia", 9: "os_cht" }[server] ?? null;
}
/** 伺服器時區，紀錄的時間都是伺服器當地時間。 */
export const timezoneOf = (region) => ({ os_usa: -5, os_euro: 1 })[region] ?? 8;

const compareIds = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
// 同一次十連的時間相同，再用編號排列
const newestFirst = (a, b) =>
  a.time === b.time ? compareIds(b.id, a.id) : a.time < b.time ? 1 : -1;

const countAt = (records, time) => records.filter((record) => record.time === time).length;

export const emptyLog = () => ({ pools: {}, gaps: [], updated: null });
const poolData = (log, pool) => log.pools[pool] ?? { records: [], synced: null };
export const recordsOf = (log, pool) => poolData(log, pool).records;
export const countAll = (log) => POOLS.reduce((sum, pool) => sum + recordsOf(log, pool).length, 0);

/**
 * 加入從官方讀到的一整段紀錄（新的在前），回傳 { log, added }。
 * 官方的內容最準確：同一段時間裡，檔案有但官方沒有的紀錄會移除，避免重複計算。
 */
export function addOfficial(log, pool, { records, reached }, now = Date.now()) {
  const saved = poolData(log, pool);
  if (!records.length) {
    return { log: { ...log, pools: { ...log.pools, [pool]: { ...saved, checked: now } } }, added: [] };
  }
  const oldest = records.at(-1);
  const ids = new Set(records.map(({ id }) => id));
  const known = new Set(saved.records.map(({ id }) => id));
  // 最舊的一次十連可能只剩幾筆，檔案只補上缺少的數量
  let missing = countAt(saved.records, oldest.time) - countAt(records, oldest.time);
  const kept = saved.records
    .toReversed()
    .filter((record) => {
      if (ids.has(record.id)) return false;
      if (!record.file || record.time < oldest.time) return true;
      return record.time === oldest.time && missing-- > 0;
    });
  const gaps = [...log.gaps];
  const last = saved.records[0];
  const recent = now - (saved.checked ?? 0) < SAFE_MS;
  // 沒有接上存下來的最新一筆，中間的紀錄可能已經被官方刪除
  if (last && !reached && !recent && last.time < oldest.time) {
    gaps.push({ pool, from: last.time, to: oldest.time });
  }
  const merged = {
    records: [...records, ...kept].sort(newestFirst),
    synced: records[0].id,
    checked: now,
  };
  return {
    log: { ...log, gaps, pools: { ...log.pools, [pool]: merged } },
    added: records.filter(({ id }) => !known.has(id)),
  };
}

// 有些工具的編號每次都從同一個數字開始，所以和時間一起比對
const keyOf = ({ id, time }) => `${id} ${time}`;

/** 加入檔案裡的紀錄和缺口，重複匯入不會增加。回傳 { log, added }。 */
export function addFile(log, records, fileGaps = []) {
  const pools = { ...log.pools };
  let gaps = log.gaps;
  let added = 0;
  for (const pool of POOLS) {
    const saved = poolData(log, pool);
    const known = new Set(saved.records.map(keyOf));
    const official = saved.records.filter(({ file }) => !file);
    const [newest, oldest] = [official[0]?.time, official.at(-1)?.time];
    const inGap = ({ time }) =>
      log.gaps.some(({ pool: where, from, to }) => where === pool && time >= from && time <= to);
    const fresh = [];
    const incoming = records.filter(({ type }) => poolOf(type) === pool).sort(newestFirst);
    // 其他工具可能自己編編號，所以同一個時間的數量不會超過檔案裡的數量
    const room = new Map();
    for (const { time } of incoming) room.set(time, (room.get(time) ?? 0) + 1);
    for (const { time } of saved.records) if (room.has(time)) room.set(time, room.get(time) - 1);
    for (const record of incoming.reverse()) {
      if (known.has(keyOf(record)) || room.get(record.time) <= 0) continue;
      // 官方已經有完整的這一段，檔案多出來的是其他工具自己編的編號
      if (oldest && record.time > oldest && record.time < newest && !inGap(record)) continue;
      known.add(keyOf(record));
      room.set(record.time, room.get(record.time) - 1);
      fresh.push({ ...record, file: true });
    }
    if (!fresh.length) continue;
    added += fresh.length;
    const [last, first] = [incoming.at(-1).time, incoming[0].time]; // 已經反過來排，舊的在前
    // 檔案橫跨整個缺口，而且補上了裡面的紀錄
    gaps = gaps.filter(
      (gap) =>
        gap.pool !== pool ||
        first > gap.from ||
        last < gap.to ||
        !fresh.some(({ time }) => time > gap.from && time < gap.to),
    );
    // 檔案比存下來的紀錄都舊或都新，而且沒有接上
    const [next, previous] = [saved.records.at(-1), saved.records[0]];
    if (next && last < next.time) gaps = [...gaps, { pool, from: last, to: next.time }];
    if (previous && first > previous.time) gaps = [...gaps, { pool, from: previous.time, to: first }];
    pools[pool] = { ...saved, records: [...saved.records, ...fresh].sort(newestFirst) };
  }
  for (const gap of fileGaps) {
    const isSame = ({ pool, from, to }) => pool === gap.pool && from === gap.from && to === gap.to;
    // 原本的紀錄橫跨整個缺口，而且裡面有紀錄，代表已經補上了
    const before = recordsOf(log, gap.pool);
    const isFilled =
      before.length &&
      before.at(-1).time <= gap.from &&
      before[0].time >= gap.to &&
      before.some(({ time }) => time > gap.from && time < gap.to);
    if (!isFilled && !gaps.some(isSame)) gaps = [...gaps, gap];
  }
  return { log: { ...log, pools, gaps }, added };
}

// ---- 檔案 ----

/**
 * 產生 UIGF 檔案的內容。每筆另外加上 lang，還原時才知道名稱是哪種語言。
 * 官方沒有提供物品編號，其他工具可能需要，所以用 findId(名稱) 補上。
 * 有缺口時加上 gaps，還原後才不會把不確定的抽數當成確定的。
 */
export function createFile(role, log, version, findId, now) {
  return createBackup([[role, log]], version, findId, now);
}

/** 把好幾個角色放進同一個檔案。entries 是 [角色, 紀錄] 的清單。 */
export function createBackup(entries, version, findId = () => "", now = Date.now()) {
  const info = {
    export_timestamp: Math.floor(now / 1000),
    export_app: "Teyvat Daily",
    export_app_version: version,
    version: UIGF_VERSION,
  };
  return JSON.stringify({ info, hk4e: entries.map(([role, log]) => createAccount(role, log, findId)) });
}

function createAccount({ uid, region }, log, findId) {
  const records = POOLS.flatMap((pool) => recordsOf(log, pool));
  const langs = new Set(records.map(({ lang }) => lang));
  const list = records.map((record) => ({
    uigf_gacha_type: poolOf(record.type),
    gacha_type: record.type,
    item_id: record.item || findId(record.name) || "",
    count: "1",
    time: record.time,
    name: record.name,
    item_type: record.kind,
    rank_type: String(record.rank),
    id: record.id,
    ...(record.lang && { lang: record.lang }),
  }));
  const [lang] = langs;
  return {
    uid,
    timezone: timezoneOf(region),
    ...(langs.size === 1 && lang && { lang }),
    ...(log.gaps.length && { gaps: log.gaps }),
    list,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** 日期存在，而且不在未來。時間是伺服器當地時間，所以多留一天。 */
function isTime(text) {
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(text)) return false;
  const time = new Date(`${text.replace(" ", "T")}Z`);
  if (Number.isNaN(time.getTime()) || time > Date.now() + DAY_MS) return false;
  return time.toISOString().startsWith(text.replace(" ", "T")); // 2 月 31 日會變成 3 月
}

const isRecord = ({ id, type, time }) =>
  /^\d{1,19}$/.test(id) && POOLS.includes(poolOf(type)) && isTime(time);
const isNamed = ({ name, rank }) => name && [3, 4, 5].includes(rank);

/** 編號寫成數字時會失真，不同的紀錄會變成同一個編號，所以當成看不懂。 */
const readId = (id) => (typeof id === "number" && !Number.isSafeInteger(id) ? "" : String(id ?? ""));

/** 缺少名稱或星級，或名稱是其他語言時，用物品編號補上。 */
function complete(record, findItem) {
  if (isNamed(record) && record.lang) return record;
  const item = record.item && findItem(record.item);
  if (!item) return record;
  return {
    ...record,
    ...(!(record.name && record.lang) && { name: item.name, lang: "zh-tw" }),
    ...(!isNamed({ name: item.name, rank: record.rank }) && { rank: item.rank }),
  };
}

// 有一筆看不懂就不匯入，避免留下不完整的紀錄。回傳 { records } 或 { key }
function readList(list, lang, fields, findItem) {
  if (!Array.isArray(list)) return { key: "wishFileBad" };
  const records = list.map((item) => {
    const values = fields(item ?? {});
    const record = {
      id: readId(values.id),
      type: String(values.type ?? ""),
      time: String(values.time ?? ""),
      name: String(values.name ?? ""),
      kind: String(values.kind ?? ""),
      item: String(values.item ?? ""),
      rank: Number(values.rank),
      lang: [values.lang, lang].find((code) => LANG_CODES.includes(code)) ?? "",
    };
    return complete(record, findItem);
  });
  if (!records.every(isRecord)) return { key: "wishFileBad" };
  return records.every(isNamed) ? { records } : { key: "wishFileNames" };
}

/** 讀取缺口。這不是 UIGF 的欄位，看不懂的略過，不影響紀錄。 */
const readGaps = (gaps) =>
  (Array.isArray(gaps) ? gaps : [])
    .map((gap) => ({ pool: String(gap?.pool), from: String(gap?.from), to: String(gap?.to) }))
    .filter(({ pool, from, to }) => POOLS.includes(pool) && isTime(from) && isTime(to) && from < to);

const fromUigf = (item) => ({
  id: item.id,
  type: item.gacha_type || item.uigf_gacha_type,
  time: item.time,
  name: item.name,
  kind: item.item_type,
  item: item.item_id,
  rank: item.rank_type,
  lang: item.lang,
});

/** 檔案的時區；沒有寫時是 null，看不懂時是 NaN。 */
function readTimezone(value) {
  if (value === undefined || value === null || value === "") return null;
  const hours = Number(value);
  return Math.abs(hours) <= 14 ? hours : NaN;
}

/** 依照 UIGF 標準，時間以檔案寫的時區為準，所以和伺服器不同時要換算。 */
function toServerTime({ records, gaps = [], timezone, ...account }) {
  const hours = timezone === null ? 0 : timezoneOf(account.region) - timezone;
  if (!hours) return { ...account, records, gaps };
  return {
    ...account,
    records: records.map((record) => ({ ...record, time: shift(record.time, hours) })),
    gaps: gaps.map(({ pool, from, to }) => ({ pool, from: shift(from, hours), to: shift(to, hours) })),
  };
}

/**
 * 讀取 UIGF（v2 到 v4），回傳 { accounts: [{ uid, region, records, gaps }] } 或 { error }。
 * 沒有 UID 就不知道是誰的紀錄，不匯入。不是國際服的角色也不匯入。
 * findItem(編號) 回傳 { name, rank }，name 是繁體中文；查不到時是 undefined。
 */
export function readFile(text, findItem = () => undefined) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: { status: "error", key: "wishFileBad" } };
  }
  let found;
  if (Array.isArray(data?.hk4e)) {
    found = data.hk4e.map((account) => ({
      uid: String(account?.uid ?? ""),
      timezone: readTimezone(account?.timezone),
      gaps: readGaps(account?.gaps),
      ...readList(account?.list, account?.lang, fromUigf, findItem),
    }));
  } else if (data?.info && Array.isArray(data.list)) {
    const { uid, lang, region_time_zone: timezone } = data.info;
    found = [
      {
        uid: String(uid ?? ""),
        timezone: readTimezone(timezone),
        ...readList(data.list, lang, fromUigf, findItem),
      },
    ];
  }
  if (!found?.length || found.some(({ timezone }) => Number.isNaN(timezone))) {
    return { error: { status: "error", key: "wishFileBad" } };
  }
  const bad = found.find(({ key }) => key);
  if (bad) return { error: { status: "error", key: bad.key } };
  if (found.some(({ uid }) => !uid)) return { error: { status: "error", key: "wishFileNoUid" } };
  const accounts = found
    .map((account) => ({ ...account, region: regionOf(account.uid) }))
    .filter(({ region, records }) => records.length && region)
    .map(toServerTime);
  return accounts.length ? { accounts } : { error: { status: "error", key: "wishFileEmpty" } };
}
