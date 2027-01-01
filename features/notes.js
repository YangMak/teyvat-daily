import { networkError } from "../shared/hoyo.js";

// HoYoLAB 即時便箋，使用瀏覽器在 hoyolab.com 的登入狀態。
const API = "https://sg-public-api.hoyolab.com/event/game_record/app/genshin/api/dailyNote";
export const LANGS = { zh: "zh-tw", en: "en-us" };
const TIMEOUT_MS = 15000;
const RESIN_MS = 8 * 60 * 1000; // 每 8 分鐘回復 1 點

/** 官方戰績頁，可以在這裡開啟即時便箋或完成驗證。 */
export const NOTES_PAGE = "https://act.hoyolab.com/app/community-game-records-sea/index.html#/ys";

const CAPTCHA = { status: "captcha", key: "notesCaptcha" };
/** 戰績相關 API 共用的錯誤代碼。 */
export const RECORD_RESULTS = {
  [-100]: { status: "login", key: "notesLogin" },
  10001: { status: "login", key: "notesLogin" },
  10102: { status: "private", key: "notesPrivate" },
  10103: { status: "error", key: "noCharacter" },
  10104: { status: "error", key: "notesOther" },
  1034: CAPTCHA,
  5003: CAPTCHA,
  10035: CAPTCHA,
  10041: CAPTCHA,
  [-110]: { status: "error", key: "tooOften" },
  1028: { status: "error", key: "tooOften" },
  10101: { status: "error", key: "tooOften" },
};

/** 礪行修遠：一週七天中完成幾天。不在活動期間或還沒解鎖時回傳 null。 */
function parsePractice(data) {
  if (!data?.is_active_period || !data.unlock) return null;
  return {
    done: Math.min(data.progress_current, data.progress_total),
    total: data.progress_total,
    periodDone: data.period_progress_current,
    periodTotal: data.period_progress_total,
    days: data.progress_current_arr ?? [], // 已完成的是星期幾，星期一是 1
    today: data.current_weekday,
  };
}

/** 魔神任務：是否全部完成，沒完成時附上目前的章節。 */
function parseQuests(data) {
  if (!data) return null;
  const { chapter_num: number, chapter_title: title } = data.list?.[0] ?? {};
  return {
    open: Boolean(data.is_open_archon_quest),
    done: Boolean(data.is_finish_all_mainline && data.is_finish_all_interchapter),
    chapter: [number, title].filter(Boolean).join(" "),
  };
}

// 把官方的剩餘秒數換成固定的時刻，之後不用重新查詢也能推算
function parse(data, time) {
  const at = (seconds) => time + Number(seconds) * 1000;
  const { obtained, recovery_time: recovery } = data.transformer ?? {};
  const unit = ["Day", "Hour", "Minute", "Second"].find((name) => recovery?.[name] > 0);
  return {
    time,
    resin: {
      current: data.current_resin,
      max: data.max_resin,
      fullAt: at(data.resin_recovery_time),
    },
    coin: {
      current: data.current_home_coin,
      max: data.max_home_coin,
      fullAt: at(data.home_coin_recovery_time),
    },
    transformer: {
      obtained: Boolean(obtained),
      ready: Boolean(recovery?.reached),
      unit,
      count: recovery?.[unit],
    },
    tasks: {
      done: data.finished_task_num,
      total: data.total_task_num,
      claimed: data.is_extra_task_reward_received,
    },
    bosses: { left: data.remain_resin_discount_num, max: data.resin_discount_num_limit },
    expeditions: {
      max: data.max_expedition_num,
      list: data.expeditions.map((item) => ({
        icon: item.avatar_side_icon,
        doneAt: item.status === "Finished" ? time : at(item.remained_time),
      })),
    },
    practice: parsePractice(data.week_active_progress),
    quests: parseQuests(data.archon_quest_progress),
  };
}

/** 回傳 { notes } 或 { error }，章節名稱使用指定的語言。 */
export async function getNotes({ uid, region }, lang) {
  try {
    const response = await fetch(`${API}?${new URLSearchParams({ server: region, role_id: uid })}`, {
      credentials: "include",
      cache: "no-store",
      headers: { "x-rpc-language": LANGS[lang] },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { retcode, message, data } = await response.json();
    if (retcode === 0) return { notes: parse(data, Date.now()) };
    const params = { message, code: retcode };
    return { error: RECORD_RESULTS[retcode] ?? { status: "error", key: "unknown", params } };
  } catch (error) {
    return { error: networkError(error) };
  }
}

/** 推算現在的樹脂；超過上限（例如使用脆弱樹脂）時維持查到的數字。 */
export function currentResin({ current, max, fullAt }, now = Date.now()) {
  const missing = Math.max(0, Math.ceil((fullAt - now) / RESIN_MS));
  return Math.max(current, max - missing);
}
