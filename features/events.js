import { networkError } from "../shared/hoyo.js";
import { LANGS, RECORD_RESULTS } from "./notes.js";

// HoYoLAB 戰績的活動日曆，使用瀏覽器在 hoyolab.com 的登入狀態。
const API = "https://sg-public-api.hoyolab.com/event/game_record/app/genshin/api/act_calendar";
const TIMEOUT_MS = 15000;
const MINUTE_MS = 60 * 1000;
const FORMAT_CHANGED = { status: "error", key: "eventsFormat" };

// 官方戰績頁、HoYoWiki 與互動地圖的圖片，無法載入時改用自己畫的圖示
const PAGE = "https://act.hoyolab.com/app/community-game-records-sea/images";
const MAP = "https://act-webstatic.hoyoverse.com/map_manage";
const WIKI = "https://act-upload.hoyoverse.com/event-ugc-hoyowiki";
export const ICONS = {
  tasks: `${PAGE}/commission.329bb7d5.png`,
  bosses: `${MAP}/20240726/3a8e4a03a49bae0a6cbab041c69fa282_5293688420901461881.png`,
  quests: `${PAGE}/god-mission@3x.ed5b046a.png`,
  practice: `${PAGE}/weekly_progress_icon.f443b08b.png`,
  theater: `${WIKI}/2024/08/03/142453215/3a7e2d2c12d795fbb6e6ceb679cfc0e4_3980120309767554265.png`,
  abyss: `${WIKI}/2024/08/02/142453215/d23012dcc8d8734d7d2736a4fb422189_4986047963558718890.png`,
  stygian:
    "https://upload-os-bbs.hoyolab.com/upload/2026/04/15/a28ed0cd36a91703f46e9a61d2d6c9de_9205348535854419181.png",
  prestige: `${PAGE}/hard_challenge_sub.b9d12473.png`,
};
export const PRIMOGEM =
  "https://act-webstatic.hoyoverse.com/hk4e/e20200928calculate/item_icon/67c7f6c8/a862d7fc50ffe15c045de4f6799a357b.png";
const PRIMOGEM_ID = 201;
export const ABYSS_STAR = `${PAGE}/UI_Icon_Tower_Star@2x.c1794f1f.png`;

const THEATER_BADGES = ["1.4e456b5e", "2.3b5e7c80", "3.d3c03e1a", "4.0097b91f", "5.0ae98c9e"];
const STYGIAN_BADGES = [
  "i.c6ea4d61",
  "ii.b0a6fab2",
  "iii.22740476",
  "iv.bd56867e",
  "v.52436eb0",
  "vi.5eeda40a",
];
const FAST_SECONDS = 180; // 最高難度在這個時間內完成時，徽章不同

/** 難度的圖示，不認得的難度回傳 null。 */
export function theaterBadge({ difficulty }) {
  const file = THEATER_BADGES[difficulty - 1];
  return file ? `${PAGE}/heraldry-icon-${file}.png` : null;
}

export function stygianBadge({ difficulty, seconds }) {
  const fast = difficulty === STYGIAN_BADGES.length && seconds <= FAST_SECONDS;
  const file = fast ? "vi_plus.0f168720" : STYGIAN_BADGES[difficulty - 1];
  return file ? `${PAGE}/medal_${file}.png` : null;
}

const READERS = {
  ActTypeTower: ({ tower_detail: detail }) =>
    detail?.is_unlock && { id: "abyss", stars: detail.max_star, max: detail.total_star },
  ActTypeRoleCombat: ({ role_combat_detail: detail }) =>
    detail?.is_unlock && {
      id: "theater",
      act: detail.max_round_id,
      difficulty: detail.difficulty_id,
      cards: detail.tarot_finished_cnt ?? 0,
    },
  ActTypeHardChallenge: ({ hard_challenge_detail: detail }) =>
    detail?.is_unlock && { id: "stygian", difficulty: detail.difficulty, seconds: detail.second },
  // 祝聖移湧：剩餘的雙倍獎勵次數
  ActTypeDouble: ({ double_detail: detail }) =>
    detail?.total > 0 && { id: "favor", left: detail.left, total: detail.total },
  // 其他活動只顯示有原石的，七聖召喚的例行活動沒有原石
  ActTypeOther: ({ id, name, reward_list: rewards }) => {
    const primogems = rewards?.find(({ item_id }) => item_id === PRIMOGEM_ID)?.num;
    return primogems > 0 && { id: "special", act: id, name, primogems };
  },
};

// 用官方的剩餘秒數推算，取到分鐘，每次查詢才會得到相同的時刻
const endOf = (seconds, time) => Math.round((time + seconds * 1000) / MINUTE_MS) * MINUTE_MS;

function parse(data, time) {
  const events = [];
  for (const act of [...data.fixed_act_list, ...data.act_list]) {
    const values = act.countdown_seconds > 0 && READERS[act.type]?.(act);
    if (!values) continue;
    const period = String(act.start_timestamp); // 換新一期時會改變
    events.push({ ...values, period, end: endOf(act.countdown_seconds, time) });
    const outbreak = act.hard_challenge_detail?.sub; // 紊亂爆發期，危戰勛望只在這段時間累積
    if (values.id === "stygian" && outbreak?.seconds > 0) {
      const end = endOf(outbreak.seconds, time);
      events.push({ id: "prestige", current: outbreak.x, max: outbreak.y, period, end });
    }
  }
  return events;
}

/** 進行中且已解鎖的活動，回傳 { events } 或 { error }，活動名稱使用指定的語言。 */
export async function getEvents({ uid, region }, lang) {
  try {
    const response = await fetch(API, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "x-rpc-language": LANGS[lang] },
      body: JSON.stringify({ role_id: uid, server: region }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { retcode, message, data } = await response.json();
    if (retcode !== 0) {
      const params = { message, code: retcode };
      return { error: RECORD_RESULTS[retcode] ?? { status: "error", key: "unknown", params } };
    }
    if (!Array.isArray(data?.act_list) || !Array.isArray(data.fixed_act_list)) {
      return { error: FORMAT_CHANGED };
    }
    return { events: parse(data, Date.now()) };
  } catch (error) {
    return { error: networkError(error) };
  }
}
