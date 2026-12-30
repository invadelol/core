import { roleSlot as os, SCORE_CATEGORIES as ls, PINGS as rs } from "./detail.js";
import { rankValue as ds } from "./labels.js";
const us = Object.keys(rs), j = { TOP: "TOP", JUNGLE: "JUNGLE", MIDDLE: "MID", BOTTOM: "ADC", UTILITY: "SUPPORT" }, cs = /* @__PURE__ */ new Set(["carry_damage", "tank", "vision", "cc", "objectives", "first_blood", "triple", "quadra", "penta", "deathless", "lane_won"]), $ = 300, ms = 900 * 1e3, hs = (e) => j[e ?? ""] ?? null, Q = (e, u) => !!e && !!u && Object.prototype.hasOwnProperty.call(e, u) && !!e[u], ps = (e) => Number(e.slice(e.lastIndexOf("_") + 1)) || 0, V = (e) => {
  const u = Object.keys(j).indexOf(e.position);
  return u < 0 ? 5 : u;
};
function gs(e, u) {
  if (u.position) {
    const f = e.find((i) => i.teamId !== u.teamId && i.position === u.position);
    if (f) return f;
  }
  const c = e.filter((f) => f.teamId === u.teamId), n = e.filter((f) => f.teamId !== u.teamId);
  return n[c.indexOf(u)] ?? n[0];
}
function vs(e, u = {}) {
  const c = [...e.participants].sort((s, a) => s.teamId - a.teamId || V(s) - V(a)), n = e.timeline ?? [], f = e.events ?? [], i = f.length > 0, I = Math.max(e.duration / 60, 1), g = c.some((s) => s.position in j), v = e.completeness?.pings !== !1 && c.some((s) => s.allInPings !== void 0), O = /* @__PURE__ */ new Map();
  for (const s of n) s.puuid && !O.has(s.puuid) && O.set(s.puuid, s.participantId);
  const h = (s) => O.get(s.puuid) ?? c.indexOf(s) + 1, w = [...new Set(n.map((s) => s.frameMs))].sort((s, a) => s - a), x = new Map(w.map((s, a) => [s, a])), b = (s, a) => {
    const r = new Array(w.length).fill(0);
    for (const p of n) p.puuid === s && (r[x.get(p.frameMs)] = a(p));
    for (let p = 1; p < r.length; p++) !r[p] && r[p - 1] && (r[p] = r[p - 1]);
    return r;
  }, T = c.map((s) => b(s.puuid, (a) => a.goldTotal)), t = c.map((s) => b(s.puuid, (a) => a.xp)), o = c.map((s) => b(s.puuid, (a) => a.cs + a.jungleCs)), l = c.map((s) => b(s.puuid, (a) => a.level)), y = x.get(ms), D = f.filter((s) => s.kind === "kill").map((s) => ({ t: s.t, killer: s.killer, victim: s.victim, assists: s.assists ?? [], x: s.x, y: s.y })).sort((s, a) => s.t - a.t), q = f.filter((s) => s.kind !== "kill").map((s) => ({ t: s.t, kind: s.kind, sub: s.sub, team: s.team, lane: s.lane, killer: s.killer })).sort((s, a) => s.t - a.t), G = D[0]?.killer ?? 0, S = /* @__PURE__ */ new Map();
  for (const s of e.shop ?? [])
    s.item && (S.has(s.player) || S.set(s.player, []), S.get(s.player).push({ t: s.t, item: s.item, sold: s.sold }));
  const K = /* @__PURE__ */ new Map(), U = /* @__PURE__ */ new Map(), F = /* @__PURE__ */ new Map(), H = (s, a, r) => s.set(a, (s.get(a) ?? 0) + (r || 0));
  for (const s of c)
    H(K, s.teamId, s.kills), H(U, s.teamId, s.goldEarned), H(F, s.teamId, s.totalDamageDealtToChampions);
  const N = u.scores ?? {}, W = c.filter((s) => N[s.puuid] !== void 0).sort((s, a) => N[a.puuid] - N[s.puuid]), P = e.duration < $, Z = P ? void 0 : W.find((s) => s.win), ss = P ? void 0 : W.find((s) => !s.win), Y = c.map((s, a) => {
    const r = g ? gs(c, s) : void 0, p = r ? c.indexOf(r) : -1, d = (m) => y !== void 0 && p >= 0 ? m[a][y] - m[p][y] : null, k = n.find((m) => m.puuid === s.puuid && m.perks?.keystone)?.perks, L = k?.statPerks ? [k.statPerks.offense, k.statPerks.flex, k.statPerks.defense] : [], _ = k ? k.runes.filter((m) => m > 0) : [], A = k?.keystone || s.perks.keystone, as = _.length ? (_[0] === A ? _ : [A, ..._]).slice(0, 6) : A ? [A] : [], M = [];
    s === Z ? M.push("mvp") : s === ss && M.push("ace");
    for (const m of u.badges?.[s.puuid] ?? []) cs.has(m) && !M.includes(m) && M.push(m);
    i && G === h(s) && !M.includes("first_blood") && M.push("first_blood");
    const B = P ? void 0 : N[s.puuid], R = B === void 0 ? void 0 : u.parts?.[s.puuid];
    return {
      participantId: h(s),
      teamId: s.teamId,
      win: !!s.win,
      puuid: s.puuid,
      gameName: s.gameName,
      tagLine: s.tagLine,
      championId: s.championId,
      level: s.champLevel || s.level,
      spells: s.spells,
      perks: as,
      styles: [k?.primaryStyle || s.perks.primary, k?.secondaryStyle || s.perks.sub],
      items: s.items,
      kills: s.kills,
      deaths: s.deaths,
      assists: s.assists,
      kp: K.get(s.teamId) ? (s.kills + s.assists) / K.get(s.teamId) : 0,
      cs: s.cs,
      jungleCs: s.neutralMinionsKilled,
      csMin: s.cs / I,
      gold: s.goldEarned,
      goldShare: U.get(s.teamId) ? s.goldEarned / U.get(s.teamId) : 0,
      damage: s.totalDamageDealtToChampions,
      physical: s.physicalDamageDealtToChampions,
      magic: s.magicDamageDealtToChampions,
      trueDamage: s.trueDamageDealtToChampions,
      damageShare: F.get(s.teamId) ? s.totalDamageDealtToChampions / F.get(s.teamId) : 0,
      damageTaken: s.damageTaken,
      mitigated: null,
      healing: null,
      vision: s.visionScore,
      wardsPlaced: s.wardsPlaced,
      wardsKilled: s.wardsKilled,
      controlWards: s.visionWardsBoughtInGame,
      ccTime: null,
      objectiveDamage: s.damageDealtToObjectives,
      turretDamage: s.damageDealtToTurrets,
      doubles: null,
      triples: null,
      quadras: null,
      pentas: null,
      largestSpree: null,
      largestMulti: null,
      firstBlood: i && G === h(s),
      position: g ? j[s.position] ?? null : null,
      opponent: r ? h(r) : null,
      gold15: d(T),
      xp15: d(t),
      cs15: d(o),
      score: B === void 0 ? null : B / 10,
      parts: R ? ls.filter((m) => R.weights[m] > 0).map((m) => ({ key: m, value: R.categories[m], weight: R.weights[m] })) : [],
      rank: B === void 0 ? 0 : W.indexOf(s) + 1,
      badges: M,
      skills: n.find((m) => m.puuid === s.puuid && m.skillOrder?.length)?.skillOrder ?? [],
      augments: [],
      placement: 0,
      ...L.every(Boolean) ? { shards: L } : {},
      ...S.size ? { purchases: S.get(h(s)) ?? [] } : {},
      ...os(s.roleItem) ? { roleItem: s.roleItem } : {},
      ...Q(e.pros, s.puuid) ? { pro: e.pros[s.puuid] } : {},
      ...Q(e.ranks, s.puuid) ? { solo: e.ranks[s.puuid] } : {},
      ...v ? { pings: Object.fromEntries(us.map((m) => [m, s[`${m}Pings`] ?? 0])) } : {}
    };
  }), es = new Map(Y.map((s) => [s.participantId, s])), ts = (s) => s === 100, E = (s, a, r) => s === 100 ? a : s === 200 ? r : 0, C = (s, a) => {
    if (!i) return null;
    const r = q.find((p) => p.kind === a);
    return !!r && r.team === s;
  }, ns = [...new Set(c.map((s) => s.teamId))].sort((s, a) => s - a).map((s) => {
    const a = Y.filter((d) => d.teamId === s), r = (d) => a.reduce((k, L) => k + d(L), 0), p = (d) => q.filter((k) => k.kind === d && k.team === s);
    return {
      teamId: s,
      win: a.some((d) => d.win),
      bans: ((ts(s) ? e.t1Bans : s === 200 ? e.t2Bans : []) ?? []).filter((d) => d > 0),
      kills: r((d) => d.kills),
      deaths: r((d) => d.deaths),
      assists: r((d) => d.assists),
      gold: r((d) => d.gold),
      damage: r((d) => d.damage),
      towers: E(s, e.t1Towers, e.t2Towers),
      inhibitors: E(s, e.t1Inhibs, e.t2Inhibs),
      dragons: E(s, e.t1Dragons, e.t2Dragons),
      barons: E(s, e.t1Barons, e.t2Barons),
      heralds: E(s, e.t1Heralds, e.t2Heralds),
      grubs: i ? p("grubs").length : null,
      dragonTypes: p("dragon").map((d) => d.sub),
      firstBlood: i ? es.get(G)?.teamId === s : null,
      firstTower: C(s, "tower"),
      firstDragon: C(s, "dragon"),
      firstBaron: C(s, "baron"),
      firstInhibitor: C(s, "inhibitor")
    };
  }), z = (s) => w.map((a, r) => s.reduce((p, d, k) => p + (c[k].teamId === 100 ? 1 : c[k].teamId === 200 ? -1 : 0) * d[r], 0)), is = w.length > 1 ? { t: w.map((s) => Math.round(s / 1e3)), gold: T, xp: t, cs: o, level: l, goldDiff: z(T), xpDiff: z(t), kills: D, objectives: q } : null;
  return {
    gameId: ps(e.matchId),
    creation: Number(e.gameStartMs),
    duration: e.duration,
    queueId: e.queueId,
    mapId: e.mapId,
    version: e.patch,
    remake: P,
    teams: ns,
    players: Y,
    timeline: is,
    fromCore: !0
  };
}
function ws(e, u, c = null) {
  const n = e.players.find((i) => i.puuid === u);
  if (!n) return null;
  const f = e.players.find((i) => i.participantId === n.opponent);
  return {
    gameId: e.gameId,
    matchId: c,
    creation: e.creation,
    duration: e.duration,
    queueId: e.queueId,
    mapId: e.mapId,
    championId: n.championId,
    win: n.win,
    remake: e.remake,
    kills: n.kills,
    deaths: n.deaths,
    assists: n.assists,
    cs: n.cs,
    csMin: n.csMin,
    gold: n.gold,
    damage: n.damage,
    vision: n.vision,
    level: n.level,
    items: n.items,
    spells: n.spells,
    keystone: n.perks[0] ?? 0,
    primaryStyle: n.styles[0] ?? 0,
    subStyle: n.styles[1] ?? 0,
    lane: n.position,
    placement: n.placement,
    score: n.score === null ? null : {
      gameId: e.gameId,
      score: n.score,
      rank: n.rank,
      tag: n.badges.includes("mvp") ? "mvp" : n.badges.includes("ace") ? "ace" : "",
      opponent: f?.championId ?? null,
      kp: n.kp,
      badges: n.badges.filter((i) => i !== "mvp" && i !== "ace"),
      mates: e.players.filter((i) => i.teamId === n.teamId && i !== n).map((i) => i.score)
    }
  };
}
const X = (e) => ({
  tier: e.tier,
  division: ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(e.tier) ? "" : e.division,
  lp: e.leaguePoints,
  wins: e.wins,
  losses: e.losses ?? 0,
  provisional: !1,
  previous: ""
}), J = { solo: "RANKED_SOLO_5x5", flex: "RANKED_FLEX_SR" };
function ys({ summoner: e, ranks: u, mastery: c, games: n }) {
  const f = (t) => {
    const o = u?.current.find((l) => l.queueType === J[t] && l.tier);
    return o ? X(o) : null;
  }, i = n.filter((t) => !t.remake), I = /* @__PURE__ */ new Map(), g = /* @__PURE__ */ new Map();
  for (const t of i) {
    const o = I.get(t.championId) ?? { championId: t.championId, games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, cs: 0, seconds: 0, damage: 0, gold: 0, vision: 0 };
    o.games++, t.win && o.wins++, o.kills += t.kills, o.deaths += t.deaths, o.assists += t.assists, o.cs += t.cs, o.seconds += t.duration, o.damage += t.damage, o.gold += t.gold, o.vision += t.vision, I.set(t.championId, o), t.lane && g.set(t.lane, (g.get(t.lane) ?? 0) + 1);
  }
  const v = [...I.values()].sort((t, o) => o.games - t.games || o.wins - t.wins), O = (t) => {
    const o = (l) => t.reduce((y, D) => y + l(D), 0);
    return { games: o((l) => l.games), wins: o((l) => l.wins), kills: o((l) => l.kills), deaths: o((l) => l.deaths), assists: o((l) => l.assists), cs: o((l) => l.cs), seconds: o((l) => l.seconds) };
  }, h = i.map((t) => t.win), w = h.findIndex((t) => t !== h[0]), x = h.length ? (w < 0 ? h.length : w) * (h[0] ? 1 : -1) : 0, b = [...g].sort((t, o) => o[1] - t[1]), T = (u?.history ?? []).flatMap((t) => {
    const o = t.queueType === J.solo ? "solo" : t.queueType === J.flex ? "flex" : null, l = X(t), y = ds(l), D = Date.parse(t.fetchedAt);
    return o && y !== null && D ? [{ t: D, queue: o, tier: l.tier, division: l.division, lp: l.lp, wins: l.wins, losses: l.losses, value: Math.round(y * 100) }] : [];
  }).sort((t, o) => t.t - o.t);
  return {
    card: {
      puuid: e.puuid,
      gameName: e.gameName,
      tagLine: e.tagLine,
      icon: e.profileIconId ?? 0,
      level: e.summonerLevel ?? 0,
      private: !1,
      solo: f("solo"),
      flex: f("flex"),
      recent: {
        ...O(v),
        results: h,
        streak: x,
        lanes: b,
        champions: v.map((t) => ({ championId: t.championId, games: t.games, wins: t.wins, kills: t.kills, deaths: t.deaths, assists: t.assists, cs: t.cs, seconds: t.seconds })),
        ranked: i.filter((t) => t.queueId === 420).length
      },
      mastery: [...c].sort((t, o) => o.championPoints - t.championPoints),
      offline: !1
    },
    isSelf: !1,
    isOwn: !1,
    champions: v,
    lanes: b,
    lp: T
  };
}
function bs(e, u) {
  const c = /* @__PURE__ */ new Map(), f = [...e.filter((i) => i.duration >= $ && i.participants.some((I) => I.puuid === u))].sort((i, I) => Number(I.gameStartMs) - Number(i.gameStartMs)).slice(0, 40);
  for (const i of f) {
    const I = i.participants.find((g) => g.puuid === u).teamId;
    for (const g of i.participants) {
      if (!g.puuid || g.puuid === u || g.teamId !== I) continue;
      const v = c.get(g.puuid) ?? { puuid: g.puuid, gameName: g.gameName, tagLine: g.tagLine, icon: g.profileIconId ?? 0, games: 0, wins: 0, last: Number(i.gameStartMs) };
      v.games++, g.win && v.wins++, c.set(g.puuid, v);
    }
  }
  return {
    mates: [...c.values()].filter((i) => i.games >= 2).sort((i, I) => I.games - i.games || I.last - i.last).slice(0, 8),
    games: f.length
  };
}
export {
  vs as fromCoreMatch,
  ps as gameIdOf,
  bs as playedWithFromCore,
  hs as positionOf,
  ys as profileFromCore,
  X as rankFromCore,
  ws as summaryOf
};
