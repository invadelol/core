import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as B, useModel as D, shallowRef as x, computed as y, openBlock as l, createElementBlock as i, normalizeClass as v, createElementVNode as o, toDisplayString as a, unref as t, createCommentVNode as g, Fragment as w, renderList as L, createTextVNode as k, mergeModels as E } from "vue";
import { useInvadeUi as F, useFormat as q, useNames as A } from "../context.js";
import { count as K } from "../logic/labels.js";
/* empty css                 */
/* empty css                       */
/* empty css                    */
const U = { class: "iv-pf-ground-head" }, W = {
  key: 0,
  class: "iv-seg sm"
}, j = {
  key: 1,
  class: "meta"
}, G = {
  key: 0,
  class: "iv-pf-rows"
}, H = ["aria-pressed", "title", "onClick"], J = { class: "iv-pf-pic" }, O = ["src"], Q = { class: "iv-pf-row-t" }, X = ["title"], Y = { class: "iv-pf-row-v" }, Z = {
  key: 1,
  class: "iv-pf-rows"
}, ee = ["aria-pressed", "title", "onClick"], se = { class: "iv-pf-pic" }, te = ["src"], oe = { class: "iv-pf-row-t" }, ae = { class: "iv-pf-row-v" }, C = 6, pe = /* @__PURE__ */ B({
  __name: "ChampionTable",
  props: /* @__PURE__ */ E({
    profile: {},
    games: {},
    scores: {}
  }, {
    champion: { required: !0 },
    championModifiers: {}
  }),
  emits: ["update:champion"],
  setup(u) {
    const r = u, d = D(u, "champion"), { t: n } = F(), { ago: N, compact: S, kdaRatio: T, num: _, pct: R, score100: z } = q(), { champIcon: M, champName: f } = A(), m = x(r.profile.champions.length || !r.profile.card.mastery.length ? "recent" : "mastery"), h = x(!1), b = y(() => {
      const p = /* @__PURE__ */ new Map();
      for (const s of r.games) {
        const e = r.scores.get(s.gameId);
        if (!e) continue;
        const c = p.get(s.championId) ?? [0, 0];
        p.set(s.championId, [c[0] + e.score, c[1] + 1]);
      }
      return r.profile.champions.map((s) => {
        const e = p.get(s.championId), c = Math.max(1, s.games);
        return {
          id: s.championId,
          games: s.games,
          wins: s.wins,
          wr: s.games ? s.wins / s.games : 0,
          kda: T(s.kills, s.deaths, s.assists),
          avg: `${_(s.kills / c, 1)} / ${_(s.deaths / c, 1)} / ${_(s.assists / c, 1)}`,
          csMin: s.cs / Math.max(1, s.seconds / 60),
          score: e ? z(e[0] / e[1]) : null
        };
      });
    }), P = y(() => h.value ? b.value : b.value.slice(0, C)), V = y(() => r.profile.card.mastery.slice(0, h.value ? 20 : C)), I = y(() => m.value === "recent" ? b.value.length : Math.min(20, r.profile.card.mastery.length)), $ = (p) => d.value = d.value === p ? 0 : p;
    return (p, s) => u.profile.champions.length || u.profile.card.mastery.length ? (l(), i("section", {
      key: 0,
      class: v(["iv-pf-ground iv-pf-champs", { all: h.value }])
    }, [
      o("header", U, [
        o("h3", null, a(t(n)("Champions")), 1),
        u.profile.card.mastery.length && u.profile.champions.length ? (l(), i("div", W, [
          o("button", {
            type: "button",
            class: v({ on: m.value === "recent" }),
            onClick: s[0] || (s[0] = (e) => m.value = "recent")
          }, a(t(n)("Recent")), 3),
          o("button", {
            type: "button",
            class: v({ on: m.value === "mastery" }),
            onClick: s[1] || (s[1] = (e) => m.value = "mastery")
          }, a(t(n)("Mastery")), 3)
        ])) : m.value === "mastery" ? (l(), i("span", j, a(t(n)("Mastery")), 1)) : g("", !0)
      ]),
      m.value === "recent" ? (l(), i("ul", G, [
        (l(!0), i(w, null, L(P.value, (e) => (l(), i("li", {
          key: e.id
        }, [
          o("button", {
            type: "button",
            class: v(["iv-pf-row", { on: d.value === e.id }]),
            "aria-pressed": d.value === e.id,
            title: t(n)("Show only {champion} games", { champion: t(f)(e.id) }),
            onClick: (c) => $(e.id)
          }, [
            o("span", J, [
              o("img", {
                src: t(M)(e.id),
                alt: "",
                loading: "lazy"
              }, null, 8, O)
            ]),
            o("span", Q, [
              o("b", null, a(t(f)(e.id)), 1),
              o("small", {
                title: e.avg
              }, [
                k(a(t(K)(e.games, "games", t(n))) + " · " + a(e.kda) + " " + a(t(n)("KDA")), 1),
                e.score !== null ? (l(), i(w, { key: 0 }, [
                  k(" · " + a(t(n)("score {s}", { s: e.score })), 1)
                ], 64)) : g("", !0)
              ], 8, X)
            ]),
            o("span", Y, [
              o("b", null, a(t(R)(e.wr)), 1),
              o("small", null, a(t(n)("{w}W {l}L", { w: e.wins, l: e.games - e.wins })), 1)
            ])
          ], 10, H)
        ]))), 128))
      ])) : (l(), i("ul", Z, [
        (l(!0), i(w, null, L(V.value, (e) => (l(), i("li", {
          key: e.championId
        }, [
          o("button", {
            type: "button",
            class: v(["iv-pf-row", { on: d.value === e.championId }]),
            "aria-pressed": d.value === e.championId,
            title: t(n)("Show only {champion} games", { champion: t(f)(e.championId) }),
            onClick: (c) => $(e.championId)
          }, [
            o("span", se, [
              o("img", {
                src: t(M)(e.championId),
                alt: "",
                loading: "lazy"
              }, null, 8, te)
            ]),
            o("span", oe, [
              o("b", null, a(t(f)(e.championId)), 1),
              o("small", null, [
                k(a(t(n)("Level {n}", { n: e.championLevel })), 1),
                e.lastPlayTime ? (l(), i(w, { key: 0 }, [
                  k(" · " + a(t(N)(e.lastPlayTime)), 1)
                ], 64)) : g("", !0)
              ])
            ]),
            o("span", ae, [
              o("b", null, a(t(S)(e.championPoints)), 1),
              o("small", null, a(t(n)("pts")), 1)
            ])
          ], 10, ee)
        ]))), 128))
      ])),
      I.value > 3 ? (l(), i("button", {
        key: 2,
        type: "button",
        class: v(["iv-btn ghost sm iv-pf-more-rows", { few: I.value <= C }]),
        onClick: s[2] || (s[2] = (e) => h.value = !h.value)
      }, a(h.value ? t(n)("Show less") : t(n)("Show all {n}", { n: I.value })), 3)) : g("", !0)
    ], 2)) : g("", !0);
  }
});
export {
  pe as default
};
