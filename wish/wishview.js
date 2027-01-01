import { HARD_PITY, summarize } from "./pity.js";
import { cardOf, iconOf } from "./wishitems.js";

// 祈願日誌的畫面元件。只產生元素，不讀取資料。

const ARROW = "M6 9l6 6 6-6";

// 常駐祈願沒有祈願公告。這是 6.0 版活動快報的圖，只顯示有常駐五星角色的那一塊
const STANDARD = {
  art: "https://fastcdn.hoyoverse.com/content-v2/hk4e/159285/708354046cf140f0ff97d345fed7ae0c_413486293193707780.jpg",
  names: ["迪盧克", "刻晴", "琴", "莫娜"], // 圖片讀不到時顯示
};

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter(Boolean));
  return node;
}

const day = (time) => time.slice(0, 10).replaceAll("-", "/");

function svg(path) {
  const ns = "http://www.w3.org/2000/svg";
  const node = document.createElementNS(ns, "svg");
  node.setAttribute("viewBox", "0 0 24 24");
  node.setAttribute("aria-hidden", "true");
  const line = document.createElementNS(ns, "path");
  line.setAttribute("d", path);
  node.append(line);
  return node;
}

/** 依序嘗試每個網址，都無法顯示時換成 fallback。 */
function picture(urls, fallback) {
  const [first, ...rest] = urls.filter(Boolean);
  if (!first) return fallback();
  const image = new Image();
  image.alt = "";
  image.loading = "lazy"; // 捲到附近才下載
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => {
    if (rest.length) image.src = rest.shift();
    else image.replaceWith(fallback());
  });
  image.src = first;
  return image;
}

const RESULTS = {
  win: ["won", "wishWon"],
  lost: ["lost", "wishLost"],
  guaranteed: ["sure", "wishGuaranteed"],
  uncertain: ["unsure", "wishUncertain"],
  unknown: ["unsure", "wishUnknown"],
};
// 離一定有五星還有多遠
const levelOf = (part) => (part < 0.6 ? "low" : part < 0.82 ? "middle" : "high");

/** lang 是介面語言，find 是 createFind 的結果，names 是 banners.json 的名稱。 */
export function createParts({ t, lang, find, names }) {
  const nameOf = (item) => item[lang];
  const byId = (id) => find(names[id]?.[1] ?? id);
  const pulls = ({ pulls: count, atLeast }) => (atLeast ? "≥ " : "") + count;
  const join = (list) => list.join(lang === "zh" ? "、" : ", ");

  const tag = (text, kind = "") => element("span", `tag ${kind}`.trim(), text);

  /** 物品的圖示，note 是右下角的字。圖示無法顯示時改用名字的第一個字。 */
  function icon(name, rank, note) {
    const item = find(name);
    const box = element("span", `item star${rank}`);
    box.title = nameOf(item);
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", note ? `${nameOf(item)} ${note}` : nameOf(item));
    box.append(picture([iconOf(item)], () => element("b", "", [...nameOf(item)][0] ?? "")));
    if (note) box.append(element("em", "", note));
    return box;
  }

  function fiveRow({ record, result, ...five }, pool) {
    const part = Math.min(five.pulls / HARD_PITY[pool], 1);
    const bar = element("i", levelOf(part));
    bar.style.width = `${part * 100}%`;
    const title = element("div", "line", element("h3", "", nameOf(find(record.name))));
    if (result) title.append(tag(t(RESULTS[result][1], { pool }), RESULTS[result][0]));
    title.append(element("small", "", `${day(record.time)}・${t("wishShort")[pool]}`));
    const count = element("div", "pulls", t("wishCount", { count: pulls(five) }));
    return element("div", "five", icon(record.name, 5), element("div", "", title, element("div", "bar", bar)), count);
  }

  /** 一格數字。unit 是數字後面的灰色小字。 */
  function box(label, value, unit, mark, ...rest) {
    const top = element("div", "line", element("h3", "", label), mark);
    const number = element("strong", "", value, unit && " ", unit && element("small", "", unit));
    return element("section", "box", top, number, ...rest);
  }

  /** 平均幾抽出五星。不知道時是 null。 */
  const averageText = (average) => average?.toFixed(1) ?? "—";

  /** 一個祈願池目前的狀況。 */
  function pityBox(pool, records, { count, atLeast, guaranteed, fives }) {
    const limited = pool === "301" || pool === "302";
    const key = guaranteed === null ? "wishUnsure" : guaranteed ? "wishGuaranteed" : "wishFifty";
    const mark = limited && records.length ? tag(t(key, { pool }), guaranteed ? "sure" : "") : null;
    const stars = (rank) => records.filter((record) => record.rank === rank).length;
    const total = t("wishCount", { count: records.length.toLocaleString() });
    const { average, won, lost } = summarize(fives);
    const rate = `${Math.round((won / (won + lost)) * 100)}%`;
    const line = (label, value) => element("div", "", element("span", "", label), element("b", "", value));
    const pulled = [averageText(average), average !== null && t("wishPulls")].filter(Boolean).join(" ");
    const bar = element("i");
    bar.style.width = `${Math.min(count / HARD_PITY[pool], 1) * 100}%`;
    return box(
      t("wishPools")[pool],
      pulls({ pulls: count, atLeast: atLeast && records.length }),
      t("wishPity", { max: HARD_PITY[pool] }),
      mark,
      element("small", "", `${total}・${t("wishStars", { five: stars(5), four: stars(4) })}`),
      element(
        "div",
        "averages",
        line(t("wishAverage"), pulled),
        // 只有角色池和武器池能從紀錄判斷歪不歪
        limited && line(t("wishRate", { pool }), won + lost ? t("wishRateValue", { rate, won, lost }) : "—"),
      ),
      bar,
    );
  }

  /** 卡池的圖片：官方的祈願圖，沒有時用角色名片或物品圖示。新手祈願沒有圖片。 */
  function art(period, pool) {
    const tile = (list) => () =>
      element("span", "tile", ...list.slice(0, 4).map((item) => icon(nameOf(item), 5)));
    if (pool === "200") {
      return element("div", "art standard", picture([STANDARD.art], tile(STANDARD.names.map(find))));
    }
    if (!period) return null;
    const { banner } = period;
    const urls = (lang === "zh" ? banner.art : banner.artEn) ?? [];
    const items = banner.up.map(byId);
    // 名片圖沒有角色，所以把圖示放在上面
    const card = (item) => () => {
      const background = picture([cardOf(item)], () => element("span"));
      return element("span", "tile", background, icon(nameOf(item), 5));
    };
    const pictures =
      pool !== "301"
        ? [picture([urls[0]], tile(items))]
        : items.map((item, index) => picture([urls[index]], card(item)));
    return element("div", "art", ...pictures);
  }

  function details(records, fives) {
    const counts = new Map();
    for (const { rank, name } of records) {
      if (rank === 4) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const fours = [...counts].sort((a, b) => b[1] - a[1]);
    const three = records.filter(({ rank }) => rank === 3).length;
    const row = (label, content) => element("div", "row", element("small", "", label), content);
    return element(
      "div",
      "more",
      fives.length && row(t("wishFive"), element("div", "items", ...fives.map((five) => icon(five.record.name, 5, pulls(five))))),
      fours.length && row(t("wishFour"), element("div", "items", ...fours.map(([name, count]) => icon(name, 4, `×${count}`)))),
      three && row(t("wishThree"), element("small", "", t("wishCount", { count: String(three) }))),
    );
  }

  /** 一期卡池的卡片，按下後展開。opened 記住展開的卡片，重畫後維持原樣。 */
  function bannerCard({ pool, records, period, fives }, opened) {
    const key = `${pool} ${period?.start ?? records.at(-1).time}`;
    const dated = ["301", "302", "500"].includes(pool);
    const up = join(period?.banner.up.map((id) => nameOf(byId(id))) ?? []);
    const titles = join(((lang === "zh" ? period?.banner.zh : period?.banner.names) ?? []).filter(Boolean));
    // 集錄祈願的角色很多，用卡池名稱當標題
    const [name, note] = pool === "500" && titles ? [titles, up] : [up, titles];
    const undated = pool === "200" ? t("wishStandard") : t("wishPools")[pool];
    const title = name || (dated ? t("wishNoBanner") : undated);
    const pictures = art(period, pool);
    const [from, to] = period ? [period.start, period.end] : [records.at(-1).time, records[0].time];
    const dates = `${day(from)} – ${day(to)}`;
    const four = records.filter(({ rank }) => rank === 4).length;
    const label = [period?.banner.version, t("wishShort")[pool]].filter(Boolean).join(" ");
    const heading = element("div", "line", (dated || pool === "200") && tag(label), element("h3", "", title));
    const got = fives.length
      ? element("div", "items", ...fives.map((five) => icon(five.record.name, 5, pulls(five))))
      : element("small", "", t(dated ? "wishNoFive" : "wishNoFives"));
    const summary = element(
      "summary",
      pictures ? "" : "plain",
      pictures,
      element("div", "", heading, note && element("small", "", note), got),
      element(
        "div",
        "numbers",
        element("small", "", dates),
        element("strong", "pill", t("wishCount", { count: records.length.toLocaleString() })),
        element("small", "", t("wishStars", { five: fives.length, four })),
        element("span", "toggle", element("span", "", t("wishMore")), element("span", "", t("wishLess")), svg(ARROW)),
      ),
    );
    const card = element("details", "banner", summary);
    // 展開時才產生內容，卡池很多時比較快
    const fill = () => card.children.length === 1 && card.append(details(records, fives));
    card.addEventListener("toggle", () => {
      if (card.open) fill();
      opened[card.open ? "add" : "delete"](key);
    });
    if (opened.has(key)) {
      fill();
      card.open = true;
    }
    return card;
  }

  /** 換頁的按鈕：第一頁、最後一頁和目前附近的頁。只有一頁時沒有內容。 */
  function pager(page, count) {
    if (count < 2) return [];
    const button = (to, label, text) => {
      const node = element("button", "chip", text);
      node.type = "button";
      node.dataset.page = to;
      node.title = label;
      node.setAttribute("aria-label", label);
      return node;
    };
    const near = Array.from({ length: count }, (_, index) => index + 1).filter(
      (number) => number === 1 || number === count || Math.abs(number - page) <= 1,
    );
    const numbers = near.flatMap((number, index) => {
      const node = button(number, t("wishPage", { page: number }), String(number));
      if (number === page) node.setAttribute("aria-current", "page");
      return number - (near[index - 1] ?? 0) > 1 ? [element("span", "", "…"), node] : [node];
    });
    const previous = button(page - 1, t("wishPrevious"), "‹");
    const next = button(page + 1, t("wishNext"), "›");
    previous.disabled = page === 1;
    next.disabled = page === count;
    return [previous, ...numbers, next];
  }

  return { averageText, bannerCard, box, element, fiveRow, pager, pityBox };
}
