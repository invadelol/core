import { english as i, tk as e } from "./i18n.js";
const s = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"], c = {
  IRON: e("Iron"),
  BRONZE: e("Bronze"),
  SILVER: e("Silver"),
  GOLD: e("Gold"),
  PLATINUM: e("Platinum"),
  EMERALD: e("Emerald"),
  DIAMOND: e("Diamond"),
  MASTER: e("Master"),
  GRANDMASTER: e("Grandmaster"),
  CHALLENGER: e("Challenger")
};
function b(t, a = !0, l = i) {
  if (!t) return l("Unranked");
  const o = `${l(c[t.tier] ?? t.tier)}${t.division ? ` ${t.division}` : ""}`;
  return a ? `${o} · ${t.lp} ${l("LP")}` : o;
}
function N(t) {
  if (!t) return "–";
  const a = t.tier === "GRANDMASTER" ? "GM" : t.tier === "CHALLENGER" ? "C" : t.tier[0], l = { I: "1", II: "2", III: "3", IV: "4" }[t.division] ?? "";
  return a + l;
}
function D(t) {
  if (!t) return null;
  const a = s.indexOf(t.tier);
  if (a < 0) return null;
  if (a >= 7) return 28 + t.lp / 100;
  const l = { IV: 0, III: 1, II: 2, I: 3 }[t.division] ?? 0;
  return a * 4 + l + t.lp / 100;
}
function k(t) {
  return t && s.includes(t) ? `var(--tier-${t.toLowerCase()})` : "var(--text-2)";
}
const m = {
  IRON: "138 127 122",
  BRONZE: "176 113 77",
  SILVER: "159 177 189",
  GOLD: "225 183 90",
  PLATINUM: "79 184 168",
  EMERALD: "46 194 126",
  DIAMOND: "111 140 255",
  MASTER: "179 107 255",
  GRANDMASTER: "255 93 108",
  CHALLENGER: "244 210 122"
}, S = (t) => m[t ?? ""] ?? null, T = (t) => t.games ? t.wins / t.games : 0, L = (t) => (t.kills + t.assists) / Math.max(1, t.deaths), O = 65535, R = (...t) => t.flatMap((a) => typeof a == "number" ? [a] : Array.from({ length: Math.floor((a[1] - a[0]) / a[2]) + 1 }, (l, o) => a[0] + o * a[2])), n = (t, ...a) => R(...a).map((l) => [l, t]), E = Object.fromEntries([
  ...n(e("Custom"), 0, 3100, 3110),
  ...n(e("Ranked Solo/Duo"), 4, 420),
  ...n(e("Ranked Premade"), 6),
  ...n(e("Ranked Team"), 42),
  ...n(e("Ranked Dynamic"), 410),
  ...n(e("Ranked Flex"), 440),
  ...n(e("Ranked 5s"), 710),
  ...n(e("Normal Draft"), 14, 61, 400),
  ...n(e("Normal Blind"), 2, 430),
  ...n(e("Swiftplay"), 480),
  ...n(e("Quickplay"), 490),
  ...n(e("ARAM"), 65, 100, 450),
  ...n(e("ARAM: Mayhem"), 2400, 2410),
  ...n(e("Clash"), 700),
  ...n(e("ARAM Clash"), 720),
  ...n(e("Tournament Draft"), 3130),
  ...n(e("All Random"), 325, 3120),
  ...n(e("Co-op vs AI"), 7, 25, 31, 32, 33, 52, 67, 83, [800, 820, 10], [830, 850, 10], [870, 890, 10]),
  ...n(e("Doom Bots"), 91, 92, 93, 950, 960, 4200, 4210, 4220),
  ...n(e("Twisted Treeline"), 8, 9, 41, 460, 470),
  ...n(e("Dominion"), 16, 17, 317),
  ...n(e("ARURF"), 318, 900, 1010),
  ...n(e("URF"), 76, 1900),
  ...n(e("One for All"), 70, 78, 1020),
  ...n(e("Nexus Blitz"), 1200, 1300),
  ...n(e("Ultimate Spellbook"), 1400),
  ...n(e("Legend of the Poro King"), 300, 920),
  ...n(e("Arena"), 1700, 1710, 1740, 1750),
  ...n(e("Swarm"), 1810, 1820, 1830, 1840),
  ...n(e("Brawl"), 2300),
  ...n(e("Practice Tool"), 3140),
  ...n(e("Tutorial"), 2e3, 2010, 2020),
  ...n(e("Teamfight Tactics"), 1090, 1100, 1110, 1111, 1210),
  // Retired event modes: Snowdown, Hexakill, Ascension, Nemesis, Black Market Brawlers, Nexus Siege,
  // Blood Hunt, Dark Star, Star Guardian, PROJECT: Hunters, Odyssey.
  ...n(e("Featured mode"), 72, 73, 75, 96, 98, 310, 313, 315, 600, 610, 910, 940, 980, 990, 1e3, [1030, 1070, 10])
]), A = (t, a = i) => a(E[t] ?? e("Unknown queue")), r = [
  { id: e("all"), label: e("All queues"), queues: null },
  { id: e("solo"), label: e("Ranked Solo/Duo"), queues: [420] },
  { id: e("flex"), label: e("Ranked Flex"), queues: [440] },
  { id: e("normal"), label: e("Normal"), queues: [400, 430, 480, 490] },
  { id: e("aram"), label: e("ARAM"), queues: [450, 720, 2400, 2410] },
  { id: e("arena"), label: e("Arena"), queues: [1700, 1710, 1740, 1750] },
  { id: e("other"), label: e("Other"), queues: null }
], u = new Map(r.flatMap((t) => (t.queues ?? []).map((a) => [a, t.id]))), p = (t) => u.get(t) ?? "other", v = (t, a) => a === "all" || p(t) === a, M = { all: e("All"), solo: e("Solo/Duo"), flex: e("Flex") };
function U(t, a = i) {
  const l = u.get(t), o = l && r.find((d) => d.id === l);
  return o ? a(M[l] ?? o.label) : A(t, a);
}
const h = {
  TOP: e("Top"),
  JUNGLE: e("Jungle"),
  MID: e("Mid"),
  ADC: e("Bot"),
  SUPPORT: e("Support")
}, G = (t, a = i) => t ? a(h[t]) : "", w = {
  mvp: { label: e("MVP"), tip: e("Best player of the winning team") },
  ace: { label: e("ACE"), tip: e("Best player of the losing team") },
  carry_damage: { label: e("Most damage"), tip: e("Most damage to champions in the game") },
  tank: { label: e("Most tanked"), tip: e("Most damage taken and mitigated in the game") },
  vision: { label: e("Best vision"), tip: e("Highest vision score in the game") },
  cc: { label: e("Most CC"), tip: e("Most crowd control in the game") },
  objectives: { label: e("Objectives"), tip: e("Most damage to objectives in the game") },
  first_blood: { label: e("First blood"), tip: e("First blood") },
  triple: { label: e("Triple kill"), tip: e("Triple kill") },
  quadra: { label: e("Quadra kill"), tip: e("Quadra kill") },
  penta: { label: e("Penta kill"), tip: e("Penta kill") },
  deathless: { label: e("Deathless"), tip: e("No deaths in a game of 15 minutes or more") },
  lane_won: { label: e("Lane won"), tip: e("1000+ gold ahead of the lane opponent at 15 minutes") }
}, g = ["penta", "quadra", "triple", "lane_won", "carry_damage", "deathless", "first_blood", "objectives", "vision", "tank", "cc"], C = (t, a = 2) => g.filter((l) => t?.includes(l)).slice(0, a), f = {
  games: [e("{n} game"), e("{n} games")],
  wins: [e("{n} win"), e("{n} wins")],
  kills: [e("{n} kill"), e("{n} kills")],
  deaths: [e("{n} death"), e("{n} deaths")],
  events: [e("{n} event"), e("{n} events")],
  changes: [e("{n} change"), e("{n} changes")]
}, B = (t, a, l = i) => l(f[a][t === 1 ? 0 : 1], { n: t });
export {
  w as BADGES,
  h as POSITIONS,
  r as QUEUE_FILTERS,
  M as QUEUE_SHORT,
  s as TIERS,
  O as UNKNOWN_QUEUE,
  B as count,
  v as inQueueFilter,
  L as kda,
  G as positionName,
  p as queueFilterOf,
  A as queueName,
  U as queueShort,
  b as rankLabel,
  N as rankShort,
  D as rankValue,
  k as tierColor,
  S as tierRgb,
  C as topBadges,
  T as winRate
};
