// 補上插件發佈之後的新卡池。過去的卡池在 banners.json，由開發工具用同一份程式整理。
// 先讀官方網站的祈願公告，有卡池名稱和圖片；讀不到時改用 ennead 的活動日曆。

/** 官方公告的網站，和祈願紀錄的權限一起詢問。 */
export const NEWS_ACCESS = "https://sg-public-api-static.hoyoverse.com/*";
const NEWS = "https://sg-public-api-static.hoyoverse.com/content_v2_user/app/a1b1f9d3315447cc/getContentList";
const CALENDAR = "https://api.ennead.cc/mihoyo/genshin/calendar?lang=zh-tw";
const PAGE_SIZE = 50;
const MAX_PAGES = 8;
const WAIT_MS = 500; // 每頁的間隔
const DAY_MS = 24 * 60 * 60 * 1000;

const KINDS = ["characters", "weapons"];
const ALL_KINDS = [...KINDS, "chronicled"]; // 集錄祈願不是每一期都有
const utc8 = (time) => Date.parse(`${time.replace(" ", "T")}+08:00`);
const textOf = (ms) => new Date(ms + DAY_MS / 3).toISOString().slice(0, 19).replace("T", " ");

// ---- 公告內容 ----

const ENTITIES = { middot: "·", nbsp: " ", quot: '"', amp: "&", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", "#39": "'", rsquo: "’", lt: "<", gt: ">" };
const decode = (text) => text.replace(/&(#?\w+);/g, (all, name) => ENTITIES[name] ?? all);

const WORDS = {
  zh: { title: /「([^「」]+)」\s*(?:祈願|祈愿)/g, five: /五星(角色|武器)/ },
  en: { title: /Event Wish ["“]([^"“”]+)["”]/g, five: /5-star (character|weapon)/ },
};

/** 把公告依圖片分段，只留下有五星 UP 的段落：{ title, art, text }。 */
function sections({ sTitle, sContent }, lang) {
  const parts = String(sContent).split(/<img\b[^>]*?\bsrc="([^"]+)"[^>]*>/);
  const clean = (html) =>
    decode(html.replace(/<\/(?:p|div|tr|h\d|li)>|<br[^>]*>/g, "\n").replace(/<[^>]+>/g, ""));
  const titles = (text) => [...text.matchAll(WORDS[lang].title)].map(([, title]) => title.trim());
  // 卡池名稱通常在圖片前面，有些舊公告在圖片後面
  const first = titles(`${sTitle}\n${clean(parts[0])}`);
  const found = [];
  for (let i = 1; i < parts.length; i += 2) {
    const text = clean(parts[i + 1]);
    const line = text.split("\n").find((item) => /^\s*●/.test(item) && WORDS[lang].five.test(item));
    if (!line) continue;
    const near = (first.length ? (i === 1 ? first : titles(clean(parts[i - 1]))).at(-1) : titles(text)[0])
      // 英文的溯光祈願沒有標題，只寫在說明裡
      ?? /5-star items in the ["“]([^"”]+)["”]/.exec(line)?.[1];
    const art = decode(parts[i]);
    if (/^https:\/\//.test(art)) found.push({ title: near ?? "", art, text, line });
  }
  return found;
}

// 「霜冕昭蘇·安娜絲塔夏(冰)」只留下名字。達達利亞的稱號裡也有引號
const nameOf = (text) => text.split("·").at(-1).replace(/[(（][^()（）]*[)）]$/, "").trim();

const DATE = /(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d\d)(?::\d\d)?/g;
const FIRST_HALF_DAYS = 20;

/** 版本更新當天開始，早上 6 點（UTC+8）。 */
const updateOn = (time) => `${time.slice(0, 10)} 06:00:00`;

function timesOf(text, posted) {
  const dates = [...text.replace(/(\d{4})-(\d{1,2})-(\d{1,2})(?=\s+\d)/g, "$1/$2/$3").matchAll(DATE)]
    .slice(0, 2)
    .map(([, y, m, d, h, min]) =>
      `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")} ${h.padStart(2, "0")}:${min}`);
  const updated = /(?:版本更新後|版本更新后)/.test(text.slice(0, text.search(/\d{4}[/-]\d/)));
  if (!updated) {
    return dates.length === 2 ? { start: `${dates[0]}:00`, end: `${dates[1]}:59` } : null;
  }
  if (!dates.length) return null;
  // 「版本更新後」沒有寫日期。上半期通常是 20 天，一定在公告之後
  const end = `${dates[0]}:59`;
  const day = Math.max(utc8(end) - FIRST_HALF_DAYS * DAY_MS, posted + DAY_MS);
  return { start: updateOn(textOf(day)), startUtc8: true, end };
}

/**
 * 讀出一篇公告的卡池：[{ kind, up, title, titleEn, art, artEn, start, end, startUtc8 }]。
 * up 是繁中名字，集錄祈願是可以選的五星角色。english 是同一篇的英文版，沒有圖片時用中文的。
 * 看不懂的段落會略過，只有時間看不懂時沒有 start 和 end。
 */
export function readPost(post, english) {
  const other = english ? sections(english, "en") : [];
  const list = sections(post, "zh");
  const paired = other.length === list.length; // 順序相同，數量不同時不猜
  return list.flatMap(({ title, art, text, line }, index) => {
    // 集錄祈願（和溯光祈願）的角色和武器寫在同一行
    const isChronicled = /五星角色.*五星武器/.test(line);
    const kind = isChronicled ? "chronicled" : /五星角色/.test(line) ? "characters" : "weapons";
    const names = isChronicled
      ? /五星角色：([^\n]+)/.exec(text)?.[1].split(/[/、]/)
      : line.replace(/「公子」|『公子』/, "").slice(line.search(/五星/)).match(/「[^」]+」/g)?.map((name) => name.slice(1, -1));
    const times = timesOf(text, utc8(post.dtStartTime));
    if (!names) return [];
    return [{
      kind,
      up: names.map(nameOf),
      title,
      titleEn: (paired && other[index].title) || title,
      art,
      artEn: (paired && other[index].art) || art,
      ...times,
    }];
  });
}

// ---- 整理成和 banners.json 一樣的格式 ----

const lastEnd = (data) => Math.min(...KINDS.map((kind) => utc8(data[kind].at(-1).end)));

/** 是否已經沒有目前的卡池。 */
export const isOutdated = (data, now = Date.now()) => lastEnd(data) < now;

/**
 * 把同時開放的卡池合成一期，只留下比 data 新的。translate(繁中名字) 回傳英文名字。
 * 回傳 { characters, weapons, chronicled, names }。
 */
export function collect(data, found, translate) {
  const ids = new Map(Object.entries(data.names).flatMap(([id, list]) => list.map((name) => [name, id])));
  const names = {};
  const idOf = (name) => {
    if (ids.has(name)) return ids.get(name);
    names[name] = [translate(name) ?? name, name, name];
    return name;
  };
  const result = { characters: [], weapons: [], chronicled: [], names };
  for (const item of found.toSorted((a, b) => (a.start < b.start ? -1 : 1))) {
    const list = result[item.kind];
    const previous = list.at(-1) ?? data[item.kind]?.at(-1);
    const { startUtc8, end, title, titleEn, art, artEn } = item;
    let { start } = item;
    // 上一個版本的卡池結束後隔天更新，比公告推算的日期準確
    const before = [...data.characters, ...result.characters].findLast(
      (period) => period.end.slice(0, 16) < end.slice(0, 16), // 各來源的秒數不同
    );
    const next = before && textOf(utc8(before.end) + DAY_MS);
    if (startUtc8 && Math.abs(utc8(next) - utc8(start)) < 10 * DAY_MS) start = updateOn(next);
    const isSame = list.length && previous.start === start;
    if (!isSame && start < previous?.end) continue;
    const up = item.up.map(idOf);
    if (isSame && up.every((id) => previous.up.includes(id))) continue;
    if (!isSame) {
      list.push({ version: item.version ?? "", start, end, ...(startUtc8 && { startUtc8 }), names: [], zh: [], art: [], artEn: [], up: [] });
    }
    const period = list.at(-1);
    period.up.push(...up);
    // 沒有名稱或圖片也要留空位，順序才會和角色相同
    period.names.push(titleEn ?? "");
    period.zh.push(title ?? "");
    period.art.push(art ?? "");
    period.artEn.push(artEn ?? "");
  }
  // 「月之一」這種版本沒有號碼，集錄祈願可以用同時開放的角色池
  for (const period of result.chronicled) {
    period.version ||= [...data.characters, ...result.characters].find(({ start }) => start === period.start)?.version ?? "";
  }
  return result;
}

/** 內建的資料加上後來補的。插件更新後，內建已經有的就不再重複。 */
export function withNew(data, extra) {
  if (!extra) return data;
  const merged = { ...data, names: { ...extra.names, ...data.names } };
  // 補來的新角色用名字當編號。內建的資料有這個角色後，改用內建的編號
  const ids = new Map(Object.entries(data.names).flatMap(([id, list]) => list.map((name) => [name, id])));
  const idOf = (id) => (data.names[id] ? id : ids.get(extra.names[id]?.[1]) ?? id);
  const renamed = (period) => ({ ...period, up: period.up.map(idOf) });
  for (const kind of ALL_KINDS) {
    const [old, added] = [data[kind] ?? [], extra[kind] ?? []];
    const end = old.at(-1)?.end ?? "";
    merged[kind] = [...old, ...added.filter(({ start }) => start > end).map(renamed)];
  }
  return merged;
}

/** 日曆只有目前的卡池，所以接在以前補的後面。讀到官方公告時整份換掉。 */
export function mergeNew(old, fresh) {
  if (!fresh || !old || fresh.official) return fresh ?? old ?? null;
  return { ...withNew(old, fresh), official: false };
}

// ---- 連線 ----

async function getJson(url) {
  const response = await fetch(url, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function getPosts(lang, page) {
  const query = new URLSearchParams({ iAppId: 32, iChanId: 395, iPageSize: PAGE_SIZE, iPage: page, sLangKey: lang });
  const { data } = await getJson(`${NEWS}?${query}`);
  if (!Array.isArray(data?.list)) throw new Error("no list");
  return data.list;
}

/** 從官方公告讀取 since 之後的卡池。 */
async function fromNews(since) {
  const found = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    if (page > 1) await new Promise((done) => setTimeout(done, WAIT_MS));
    const [posts, english] = await Promise.all([
      getPosts("zh-tw", page),
      getPosts("en-us", page).catch(() => []), // 只影響英文的名稱和圖片
    ]);
    for (const post of posts) {
      if (!/活動祈願/.test(post.sTitle)) continue;
      const version = /^(\d+\.\d+)版本/.exec(post.sTitle)?.[1];
      const other = english.find(({ iInfoId }) => iInfoId === post.iInfoId);
      found.push(...readPost(post, other).filter(({ start }) => start).map((item) => ({ ...item, version })));
    }
    // 公告最早在開始前三週左右發佈
    if (!posts.length || utc8(posts.at(-1).dtStartTime) < since - 25 * DAY_MS) break;
  }
  return found;
}

/** ennead 的活動日曆只有目前的卡池，沒有名稱和圖片。時間以亞服為準。 */
export function readCalendar(data) {
  return (data?.banners ?? []).flatMap(({ version, characters, weapons, start_time, end_time }) =>
    [["characters", characters], ["weapons", weapons]].flatMap(([kind, items]) => {
      const up = (items ?? []).filter(({ rarity }) => rarity === 5).map(({ name }) => name);
      // 集錄祈願同時有角色和武器
      if (!up.length || (characters?.length && weapons?.length) || !(start_time < end_time)) return [];
      const start = textOf(start_time * 1000);
      // 下半期在各伺服器的下午 6 點開始。其他時間是版本更新，全球同時開始
      const startUtc8 = !start.includes(" 18:00");
      return [{ kind, version, up, start, startUtc8, end: textOf(end_time * 1000 + 59000) }];
    }),
  );
}

/**
 * 讀取比 data 新的卡池。hasNews 是有沒有官方公告的權限。
 * 回傳 { characters, weapons, chronicled, names, official }，兩個來源都讀不到時是 null。
 */
export async function getNewBanners(data, hasNews, translate) {
  const sources = [
    ...(hasNews ? [async () => fromNews(lastEnd(data))] : []),
    async () => readCalendar(await getJson(CALENDAR)),
  ];
  for (const [index, source] of sources.entries()) {
    const extra = await source().then((found) => collect(data, found, translate), () => null);
    if (extra && KINDS.every((kind) => extra[kind].length)) {
      return { ...extra, official: hasNews && index === 0 };
    }
  }
  return null;
}
