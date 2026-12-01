import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as p, openBlock as o, createElementBlock as i, createElementVNode as a, toDisplayString as s, unref as t, Fragment as g, renderList as _, createVNode as f, withCtx as h, createTextVNode as w, createCommentVNode as d } from "vue";
import { useInvadeUi as v, useFormat as y } from "../context.js";
import k from "./Link.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                    */
const N = {
  key: 0,
  class: "iv-pf-ground iv-pf-mates"
}, L = { class: "iv-pf-ground-head" }, x = { class: "meta" }, V = {
  key: 0,
  class: "iv-pf-rows"
}, C = { class: "iv-pf-pic" }, P = ["src"], U = { class: "iv-pf-row-t" }, $ = { key: 0 }, b = { class: "iv-pf-row-v" }, B = {
  key: 1,
  class: "iv-pf-note"
}, T = /* @__PURE__ */ p({
  __name: "PlayedWithPanel",
  props: {
    data: {}
  },
  setup(l) {
    const r = v(), { t: n } = r, { ago: m, num: c, pct: u } = y();
    return (E, F) => l.data && l.data.games ? (o(), i("section", N, [
      a("header", L, [
        a("h3", null, s(t(n)("Played with")), 1),
        a("span", x, s(t(n)("Last {n} games", { n: t(c)(l.data.games) })), 1)
      ]),
      l.data.mates.length ? (o(), i("ul", V, [
        (o(!0), i(g, null, _(l.data.mates, (e) => (o(), i("li", {
          key: e.puuid
        }, [
          f(k, {
            class: "iv-pf-row",
            to: { kind: "player", puuid: e.puuid, gameName: e.gameName, tagLine: e.tagLine },
            title: t(n)("Open {name}’s profile", { name: `${e.gameName}#${e.tagLine}` })
          }, {
            default: h(() => [
              a("span", C, [
                a("img", {
                  src: t(r).assetUrl("profileIcon", e.icon),
                  alt: "",
                  loading: "lazy"
                }, null, 8, P)
              ]),
              a("span", U, [
                a("b", null, [
                  w(s(e.gameName || t(n)("Unknown player")), 1),
                  e.tagLine ? (o(), i("small", $, "#" + s(e.tagLine), 1)) : d("", !0)
                ]),
                a("small", null, s(t(n)("{n} games", { n: t(c)(e.games) })) + " · " + s(t(m)(e.last)), 1)
              ]),
              a("span", b, [
                a("b", null, s(t(u)(e.wins / e.games)), 1),
                a("small", null, s(t(n)("{w}W {l}L", { w: e.wins, l: e.games - e.wins })), 1)
              ])
            ]),
            _: 2
          }, 1032, ["to", "title"])
        ]))), 128))
      ])) : (o(), i("p", B, s(t(n)("No regular teammates in these games.")), 1))
    ])) : d("", !0);
  }
});
export {
  T as default
};
