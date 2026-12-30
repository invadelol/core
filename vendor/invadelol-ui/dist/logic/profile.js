function r(a) {
  const o = a.reduce((t, [, n]) => t + n, 0), e = [...a].sort((t, n) => n[1] - t[1])[0];
  return e && o >= 3 && e[1] / o >= 0.4 ? e[0] : null;
}
function m(a, o = 2) {
  const e = a.champions.filter((t) => t.games >= 2).sort((t, n) => n.games - t.games);
  return (e.length ? e.map((t) => t.championId) : a.card.mastery.map((t) => t.championId)).slice(0, o);
}
function h(a, o) {
  const e = a.filter((s) => !s.remake), t = [...e].sort((s, i) => i.creation - s.creation).slice(0, Math.max(0, o)), n = (s) => t.reduce((i, l) => i + s(l), 0), c = t.filter((s) => s.win).length;
  return {
    /** Games in the list, remakes aside. */
    kept: e.length,
    /** Games summed up (`n` at most). */
    games: t.length,
    wins: c,
    losses: t.length - c,
    kills: n((s) => s.kills),
    deaths: n((s) => s.deaths),
    assists: n((s) => s.assists)
  };
}
export {
  h as lastRecord,
  m as mainChampions,
  r as mainRole
};
