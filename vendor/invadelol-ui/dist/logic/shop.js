function c(i) {
  const s = [];
  let n = -1 / 0;
  for (const t of [...i].sort((o, e) => o.t - e.t)) {
    (t.t - n > 45 || !s.length) && s.push({ t: t.t, items: [] }), n = t.t;
    const o = s[s.length - 1], e = o.items.find((l) => l.item === t.item && l.sold === t.sold);
    e ? e.count++ : o.items.push({ item: t.item, sold: t.sold, count: 1, t: t.t });
  }
  for (const t of s) t.items.sort((o, e) => Number(o.sold) - Number(e.sold));
  return s;
}
function m(i) {
  const s = i.slice(0, 6), n = s.filter(Boolean);
  return [...n, ...s.map(() => 0).slice(n.length), ...i.slice(6)];
}
export {
  m as packItems,
  c as shopVisits
};
