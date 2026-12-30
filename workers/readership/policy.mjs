// Worker 和站点构建共用。浏览、累计、排行和反馈各自判断，不互相限制。
export const ARTICLE_VIEWS = 1;
export const TOTAL_VIEWS = 1;
export const RANK_VIEWS = 3;
export const RANK_MIN = 2;
export const RANK_MAX = 3;
export const MIN_VOTES = 5;

export const TTL = 300_000;
export const DAY = 86_400_000;
const OFFSET = 8 * 3_600_000;
export const dayAt = time => Math.floor((time + OFFSET) / DAY);
export const nextMidnight = time => (dayAt(time) + 1) * DAY - OFFSET;
