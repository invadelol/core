function m(l) {
  const t = [];
  let n = -1 / 0;
  for (const e of [...l].sort((o, c) => o.t - c.t)) {
    (e.t - n > 45 || !t.length) && t.push({ t: e.t, items: [] }), n = e.t;
    const o = t[t.length - 1], c = o.items.find((s) => s.item === e.item && s.sold === e.sold);
    c ? c.count++ : o.items.push({ item: e.item, sold: e.sold, count: 1, t: e.t });
  }
  for (const e of t) e.items.sort((o, c) => Number(o.sold) - Number(c.sold));
  return t;
}
const f = [1101, 1102, 1103], p = 11;
function d(l) {
  let t = null;
  for (const n of [...l ?? []].sort((e, o) => e.t - o.t))
    f.includes(n.item) && (n.sold ? t === n.item && (t = null) : t = n.item);
  return t;
}
const u = /* @__PURE__ */ new Set([2003, 2010, 2031, 2033, 2055, 2138, 2139, 2140, 2150, 2151, 2152, ...f]);
function h(l, t, n) {
  if (!l?.length) return [];
  const e = /* @__PURE__ */ new Map();
  for (const s of [...l].sort((i, r) => i.t - r.t)) {
    const i = e.get(s.item) ?? [];
    s.sold ? i.pop() : i.push(s.t), e.set(s.item, i);
  }
  const o = [...t.slice(0, 6), ...n ? [n] : []].filter((s) => s > 0 && !u.has(s)), c = [];
  for (const s of o) {
    const i = e.get(s);
    c.push({ item: s, t: i?.length ? i.pop() : null });
  }
  return c.sort((s, i) => (s.t ?? 1 / 0) - (i.t ?? 1 / 0));
}
function g(l) {
  const t = l.slice(0, 6), n = t.filter(Boolean);
  return [...n, ...t.map(() => 0).slice(n.length), ...l.slice(6)];
}
export {
  f as JUNGLE_PETS,
  p as SMITE,
  h as itemOrder,
  d as junglePet,
  g as packItems,
  m as shopVisits
};
