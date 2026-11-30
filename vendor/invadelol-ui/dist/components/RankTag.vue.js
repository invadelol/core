import '../styles/base.css';
import './RankTag.css';
import { defineComponent as d, computed as c, openBlock as o, createElementBlock as l, createVNode as h, createElementVNode as u, normalizeStyle as v, unref as a, toDisplayString as r, createCommentVNode as m, normalizeClass as p } from "vue";
import { useInvadeUi as y, useFormat as z } from "../context.js";
import { rankLabel as g, tierColor as S, rankShort as w } from "../logic/labels.js";
import C from "./RankCrest.vue.js";
/* empty css               */
/* empty css                 */
const $ = ["title"], B = {
  key: 0,
  class: "iv-rank-full"
}, D = {
  key: 0,
  class: "iv-rank-lp"
}, L = {
  key: 1,
  class: "iv-rank-now"
}, I = /* @__PURE__ */ d({
  __name: "RankTag",
  props: {
    rank: {},
    size: { default: 14 },
    short: { type: Boolean, default: !1 }
  },
  setup(e) {
    const n = e, { t } = y(), { num: k } = z(), i = c(() => g({ tier: n.rank.tier, division: n.rank.division, lp: 0 }, !1, t)), f = c(() => {
      const s = n.rank.lp === null ? i.value : `${i.value} ${k(n.rank.lp)} ${t("LP")}`;
      return n.rank.at === "game" ? t("Solo/Duo rank around the time of this game: {rank}", { rank: s }) : t("Solo/Duo rank now, not from the time of this game: {rank}", { rank: s });
    });
    return (s, N) => (o(), l("span", {
      class: "iv-rank",
      title: f.value
    }, [
      h(C, {
        tier: e.rank.tier,
        size: e.size
      }, null, 8, ["tier", "size"]),
      u("b", {
        style: v({ color: a(S)(e.rank.tier) })
      }, [
        e.short ? m("", !0) : (o(), l("span", B, r(i.value), 1)),
        u("span", {
          class: p(["iv-rank-short", { on: e.short }])
        }, r(a(w)(e.rank)), 3)
      ], 4),
      e.rank.lp !== null ? (o(), l("small", D, r(a(k)(e.rank.lp)) + " " + r(a(t)("LP")), 1)) : m("", !0),
      e.rank.at === "now" ? (o(), l("small", L, r(a(t)("now")), 1)) : m("", !0)
    ], 8, $));
  }
});
export {
  I as default
};
