// 計算已墊幾抽和歪不歪。官方不提供，只能由紀錄和過去的卡池推算。不使用 chrome API，也不連線。

/** 各池最多幾抽一定有五星。 */
export const HARD_PITY = { 301: 90, 302: 80, 200: 90, 500: 90, 100: 90 };
// 有分期的池
const BANNERS = { 301: "characters", 302: "weapons", 500: "chronicled" };
// 有小保底和大保底的池。集錄祈願的規則不同，不判斷
const HAS_UP = ["301", "302"];

const HOUR_MS = 60 * 60 * 1000;
/** 把時間加上幾小時。 */
export const shift = (time, hours) =>
  new Date(Date.parse(`${time.replace(" ", "T")}Z`) + hours * HOUR_MS)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");

/**
 * 準備查詢某個時間的卡池。data 是 banners.json，timezone 是伺服器時區。
 * 回傳 find(pool, time)：{ start, end, banner }，時間是伺服器當地時間；沒有資料時是 undefined。
 * 兩個角色池同時開放時是同一期。
 */
export function createFindBanner(data, timezone) {
  const local = (time, isUtc8) => (isUtc8 ? shift(time, timezone - 8) : time);
  const periods = Object.fromEntries(
    Object.values(BANNERS).map((kind) => [
      kind,
      (data[kind] ?? []).map((banner) => ({
        start: local(banner.start, banner.startUtc8),
        end: local(banner.end, banner.endUtc8),
        banner,
      })),
    ]),
  );
  return (pool, time) =>
    periods[BANNERS[pool]]?.findLast(({ start, end }) => start <= time && time <= end);
}

/**
 * 回傳 isUp(pool, record)：true 是當期 UP，false 是歪了，null 是無法判斷（沒有這一期或不認得名稱）。
 * 不可能在其中一個角色池抽到另一池的 UP，所以兩池的 UP 都算。
 */
export function createIsUp(data, findBanner) {
  const ids = new Map();
  for (const [id, names] of Object.entries(data.names)) for (const name of names) ids.set(name, id);
  return (pool, { time, name }) => {
    const found = findBanner(pool, time);
    const id = ids.get(name);
    return found && id ? found.banner.up.includes(id) : null;
  };
}

/**
 * 計算一個祈願池。records 新的在前，gaps 是這一池可能缺少紀錄的區段。
 * 回傳 { count, atLeast, guaranteed, fives }，fives 新的在前：{ record, pulls, atLeast, result }。
 * - atLeast：更早的紀錄不完整，實際可能更多。
 * - guaranteed：下一個五星是不是大保底，null 是不確定。
 * - result：win 不歪、lost 歪了、guaranteed 大保底、uncertain 是 UP 但不知道是哪一種、
 *   unknown 無法判斷；不分歪不歪的池是 null。
 * 「捕獲明光」從紀錄看不出來，算 win。
 */
export function analyze(pool, records, gaps, isUp) {
  const fives = [];
  let count = 0;
  let atLeast = true; // 官方已經刪掉更早的紀錄
  let guaranteed = null;
  let previous = null;
  for (const record of records.toReversed()) {
    // 缺口裡可能有檔案補上的幾筆，所以只要重疊就重新計算
    const missing = gaps.some(({ from, to }) => previous && previous.time < to && record.time > from);
    if (missing) [count, atLeast, guaranteed] = [0, true, null];
    previous = record;
    count++;
    if (record.rank !== 5) continue;
    let result = null;
    if (HAS_UP.includes(pool)) {
      const up = isUp(pool, record);
      if (up === null || (!up && guaranteed)) {
        // 大保底不可能歪，代表卡池資料或紀錄有問題，不要猜
        [result, guaranteed] = ["unknown", null];
      } else if (up) {
        result = guaranteed === null ? "uncertain" : guaranteed ? "guaranteed" : "win";
        guaranteed = false;
      } else {
        [result, guaranteed] = ["lost", true];
      }
    }
    fives.unshift({ record, pulls: count, atLeast, result });
    [count, atLeast] = [0, false];
  }
  return { count, atLeast, guaranteed, fives };
}

/**
 * 把一個祈願池的紀錄分成每一期，新的在前：[{ records, period }]。
 * 沒有分期的池只有一組。查不到卡池的紀錄，連續的合成一組，period 是 undefined。
 */
export function groupByBanner(pool, records, findBanner) {
  const groups = [];
  for (const record of records) {
    const period = findBanner(pool, record.time);
    const last = groups.at(-1);
    if (last && last.period === period) last.records.push(record);
    else groups.push({ records: [record], period });
  }
  return groups;
}

/** 統計五星。fives 是 analyze 的 fives，可以是一池或全部。 */
export function summarize(fives) {
  // 最早的一個五星不知道實際抽數，不列入平均
  const counted = fives.filter(({ atLeast }) => !atLeast);
  const won = fives.filter(({ result }) => result === "win").length;
  const lost = fives.filter(({ result }) => result === "lost").length;
  return {
    average: counted.length ? counted.reduce((sum, { pulls }) => sum + pulls, 0) / counted.length : null,
    won,
    lost,
  };
}
