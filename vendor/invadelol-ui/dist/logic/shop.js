function m(f) {
  const s = [];
  let e = -1 / 0;
  for (const t of [...f].sort((n, l) => n.t - l.t)) {
    (t.t - e > 45 || !s.length) && s.push({ t: t.t, items: [] }), e = t.t;
    const n = s[s.length - 1], l = n.items.find((o) => o.item === t.item && o.sold === t.sold);
    l ? l.count++ : n.items.push({ item: t.item, sold: t.sold, count: 1, t: t.t });
  }
  for (const t of s) t.items.sort((n, l) => Number(n.sold) - Number(l.sold));
  return s;
}
const c = [1101, 1102, 1103], p = 11;
function d(f) {
  let s = null;
  for (const e of [...f ?? []].sort((t, n) => t.t - n.t))
    c.includes(e.item) && (e.sold ? s === e.item && (s = null) : s = e.item);
  return s;
}
const u = /* @__PURE__ */ new Set([2003, 2010, 2031, 2033, 2055, 2138, 2139, 2140, 2150, 2151, 2152, ...c]);
function h(f, s, e) {
  if (!f?.length) return [];
  const t = /* @__PURE__ */ new Map();
  for (const o of [...f].sort((i, r) => i.t - r.t)) {
    const i = t.get(o.item) ?? [];
    o.sold ? i.pop() : i.push(o.t), t.set(o.item, i);
  }
  const n = [...s.slice(0, 6), ...e ? [e] : []].filter((o) => o > 0 && !u.has(o)), l = [];
  for (const o of n) {
    const i = t.get(o);
    l.push({ item: o, t: i?.length ? i.pop() : null });
  }
  return l.sort((o, i) => (o.t ?? 1 / 0) - (i.t ?? 1 / 0));
}
export {
  c as JUNGLE_PETS,
  p as SMITE,
  h as itemOrder,
  d as junglePet,
  m as shopVisits
};
