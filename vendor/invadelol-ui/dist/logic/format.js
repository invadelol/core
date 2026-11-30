const s = /* @__PURE__ */ new Map();
function o(t, n = 0, e = "en") {
  const r = `${e}|${n}`;
  let a = s.get(r);
  return a || s.set(r, a = new Intl.NumberFormat(e, { minimumFractionDigits: n, maximumFractionDigits: n })), a.format(t);
}
function f(t) {
  const n = Math.max(0, Math.floor(t));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}
function c(t, n = "en") {
  const e = t > 0 ? "+" : t < 0 ? "-" : "", r = Math.abs(t);
  return e + (r >= 1e3 ? `${o(r / 1e3, 1, n)}k` : o(r, 0, n));
}
function h(t, n = "en") {
  return `${o(Math.round(t * 100), 0, n)}%`;
}
function d(t, n = "en") {
  return t >= 1e5 ? `${o(Math.round(t / 1e3), 0, n)}k` : t >= 1e3 ? `${o(t / 1e3, 1, n)}k` : o(t, 0, n);
}
function M(t, n = "en") {
  if (n.startsWith("en")) {
    const e = t % 100, r = e >= 11 && e <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[t % 10] ?? "th";
    return `${t}${r}`;
  }
  return n.startsWith("fr") ? t === 1 ? "1er" : `${t}e` : `#${t}`;
}
const g = (t) => Math.round(Math.max(0, Math.min(10, t)) * 10), $ = (t, n, e, r = "en") => n === 0 ? t + e > 0 ? "∞" : "0" : o((t + e) / n, 2, r), l = (t) => `${t > 0 ? "+" : t < 0 ? "−" : "±"}${Math.abs(t)}`;
function w(t, n = "en") {
  const e = Math.min(0, (t - Date.now()) / 1e3), r = new Intl.RelativeTimeFormat(n, { numeric: "auto", style: "short" }), a = Math.abs(e);
  return a < 3600 ? r.format(Math.min(-1, Math.round(e / 60)), "minute") : a < 86400 ? r.format(Math.round(e / 3600), "hour") : a < 86400 * 30 ? r.format(Math.round(e / 86400), "day") : r.format(Math.round(e / (86400 * 30)), "month");
}
function D(t, n, e, r = "en") {
  const a = new Date(t), u = /* @__PURE__ */ new Date();
  u.setHours(0, 0, 0, 0);
  const i = Math.round((u.getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 864e5);
  if (i <= 0) return n;
  if (i === 1) return e;
  const m = a.getFullYear() === u.getFullYear();
  return new Intl.DateTimeFormat(r, { weekday: "long", day: "numeric", month: "long", year: m ? void 0 : "numeric" }).format(a);
}
const y = (t) => {
  const n = new Date(t);
  return `${n.getFullYear()}-${n.getMonth()}-${n.getDate()}`;
};
export {
  w as ago,
  d as compact,
  y as dayKey,
  D as dayLabel,
  $ as kdaRatio,
  f as mmss,
  o as num,
  M as ordinal,
  h as pct,
  g as score100,
  c as signedGold,
  l as signedLp
};
