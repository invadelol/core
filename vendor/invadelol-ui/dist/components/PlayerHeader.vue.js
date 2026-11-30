import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as G, computed as v, shallowRef as H, onBeforeUnmount as O, openBlock as n, createElementBlock as o, normalizeStyle as R, normalizeClass as P, createCommentVNode as p, createElementVNode as l, unref as e, toDisplayString as a, createVNode as h, createTextVNode as c, Fragment as y, renderList as j } from "vue";
import { useInvadeUi as q, useFormat as A } from "../context.js";
import { tierRgb as J, positionName as K, tierColor as V, rankLabel as S, count as Q } from "../logic/labels.js";
import { tk as B } from "../logic/i18n.js";
import D from "./Icon.vue.js";
import E from "./RankCrest.vue.js";
/* empty css               */
import X from "./RoleIcon.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                    */
const Z = ["src"], ee = { class: "iv-pf-id" }, ae = ["title"], se = ["src"], le = { class: "iv-pf-who" }, te = { class: "iv-pf-name" }, ne = ["title", "aria-label"], oe = { class: "iv-pf-chips" }, ie = {
  key: 0,
  class: "iv-pf-chip brand"
}, re = {
  key: 1,
  class: "iv-pf-chip brand"
}, ce = {
  key: 2,
  class: "iv-pf-chip"
}, ue = {
  key: 3,
  class: "iv-pf-chip"
}, ve = {
  key: 0,
  class: "iv-pf-meta"
}, pe = ["title"], de = { class: "iv-pf-emb" }, me = { class: "iv-pf-rank-t" }, fe = { key: 0 }, _e = { class: "iv-pf-lp" }, ke = { class: "iv-unit" }, he = { key: 1 }, ye = { class: "iv-pf-tier iv-pf-unranked" }, ge = {
  key: 2,
  class: "iv-pf-rec"
}, be = { class: "w" }, we = { class: "l" }, Le = { class: "iv-pf-standing" }, xe = ["title"], Ve = /* @__PURE__ */ G({
  __name: "PlayerHeader",
  props: {
    profile: {},
    games: {},
    badges: {},
    standing: {}
  },
  setup(m) {
    const g = m, L = q(), { t: s } = L, { ago: M, num: _, pct: W } = A(), r = v(() => g.profile.card), b = v(() => r.value.solo), w = v(() => r.value.flex), U = v(() => {
      const i = g.games[0];
      return i ? M(Math.min(Date.now(), i.creation + i.duration * 1e3)) : "";
    }), x = v(() => {
      const i = g.profile.lanes, d = i.reduce((N, [, T]) => N + T, 0), f = [...i].sort((N, T) => T[1] - N[1])[0];
      return f && d >= 3 && f[1] / d >= 0.4 ? f[0] : null;
    }), $ = v(() => {
      const i = g.profile.champions[0]?.championId ?? r.value.mastery[0]?.championId;
      return i ? L.assetUrl("splash", i) : void 0;
    }), t = v(
      () => b.value || !w.value ? { rank: b.value, label: B("Ranked Solo/Duo") } : { rank: w.value, label: B("Ranked Flex") }
    ), u = v(() => b.value && w.value ? w.value : null), z = v(() => J(t.value.rank?.tier)), F = (i) => i?.previous ? s("Last season: {tier}", { tier: S({ ...i, tier: i.previous, division: "" }, !1, s) }) : void 0, I = (i) => i.losses > 0, k = H(!1);
    let C;
    async function Y() {
      try {
        await navigator.clipboard?.writeText(`${r.value.gameName}#${r.value.tagLine}`), k.value = !0, clearTimeout(C), C = setTimeout(() => k.value = !1, 1400);
      } catch {
      }
    }
    return O(() => clearTimeout(C)), (i, d) => (n(), o("section", {
      class: P(["iv-pf-head", { lit: !!z.value }]),
      style: R(z.value ? { "--iv-pf-tier": z.value } : void 0)
    }, [
      $.value ? (n(), o("img", {
        key: 0,
        class: "iv-pf-splash",
        src: $.value,
        alt: "",
        loading: "lazy",
        decoding: "async"
      }, null, 8, Z)) : p("", !0),
      l("div", ee, [
        l("span", {
          class: "iv-pf-icon",
          title: e(s)("Level {n}", { n: r.value.level })
        }, [
          l("img", {
            src: e(L).assetUrl("profileIcon", r.value.icon),
            alt: ""
          }, null, 8, se),
          l("b", null, a(e(_)(r.value.level)), 1)
        ], 8, ae),
        l("div", le, [
          l("h2", null, [
            l("span", te, a(r.value.gameName), 1),
            l("small", null, "#" + a(r.value.tagLine), 1),
            l("button", {
              type: "button",
              class: "iv-pf-copy",
              title: k.value ? e(s)("Copied") : e(s)("Copy"),
              "aria-label": k.value ? e(s)("Copied") : e(s)("Copy"),
              onClick: Y
            }, [
              h(D, {
                name: k.value ? "check" : "copy",
                size: 14
              }, null, 8, ["name"])
            ], 8, ne)
          ]),
          l("p", oe, [
            m.profile.isSelf ? (n(), o("span", ie, a(e(s)("You")), 1)) : m.profile.isOwn ? (n(), o("span", re, a(e(s)("Your account")), 1)) : p("", !0),
            x.value ? (n(), o("span", ce, [
              h(X, {
                lane: x.value,
                size: 14
              }, null, 8, ["lane"]),
              c(a(e(K)(x.value, e(s))), 1)
            ])) : p("", !0),
            (n(!0), o(y, null, j(m.badges, (f) => (n(), o("span", {
              key: f,
              class: "iv-pf-chip"
            }, a(f), 1))), 128)),
            r.value.private ? (n(), o("span", ue, [
              h(D, {
                name: "eye",
                size: 13
              }),
              c(a(e(s)("Private profile")), 1)
            ])) : p("", !0)
          ]),
          U.value ? (n(), o("p", ve, a(e(s)("Last game {when}", { when: U.value })), 1)) : p("", !0)
        ])
      ]),
      l("div", {
        class: P(["iv-pf-rank", { none: !t.value.rank }]),
        title: F(t.value.rank)
      }, [
        l("span", de, [
          h(E, {
            tier: t.value.rank?.tier,
            size: t.value.rank ? 72 : 36,
            emblem: ""
          }, null, 8, ["tier", "size"])
        ]),
        l("div", me, [
          l("small", null, a(e(s)(t.value.label)), 1),
          t.value.rank ? (n(), o("p", fe, [
            l("b", {
              class: "iv-pf-tier",
              style: R({ color: e(V)(t.value.rank.tier) })
            }, a(e(S)(t.value.rank, !1, e(s))), 5),
            l("span", _e, [
              c(a(e(_)(t.value.rank.lp)), 1),
              l("span", ke, a(e(s)("LP")), 1)
            ])
          ])) : (n(), o("p", he, [
            l("b", ye, a(e(s)("Unranked")), 1)
          ])),
          t.value.rank ? (n(), o("span", ge, [
            I(t.value.rank) ? (n(), o(y, { key: 0 }, [
              l("b", be, a(e(_)(t.value.rank.wins)) + a(e(s)("W")), 1),
              d[0] || (d[0] = c()),
              l("b", we, a(e(_)(t.value.rank.losses)) + a(e(s)("L")), 1),
              c(" · " + a(e(W)(t.value.rank.wins / Math.max(1, t.value.rank.wins + t.value.rank.losses))), 1)
            ], 64)) : (n(), o(y, { key: 1 }, [
              c(a(e(Q)(t.value.rank.wins, "wins", e(s))), 1)
            ], 64)),
            t.value.rank === b.value && m.standing ? (n(), o(y, { key: 2 }, [
              d[1] || (d[1] = c(" · ", -1)),
              l("span", Le, a(m.standing), 1)
            ], 64)) : p("", !0)
          ])) : p("", !0),
          u.value ? (n(), o("span", {
            key: 3,
            class: "iv-pf-flex",
            title: F(u.value)
          }, [
            c(a(e(s)("Flex")), 1),
            h(E, {
              tier: u.value.tier,
              size: 16
            }, null, 8, ["tier"]),
            l("b", {
              style: R({ color: e(V)(u.value.tier) })
            }, a(e(S)(u.value, !1, e(s))), 5),
            l("span", null, [
              c(a(e(_)(u.value.lp)) + " " + a(e(s)("LP")), 1),
              I(u.value) ? (n(), o(y, { key: 0 }, [
                c(" · " + a(e(s)("{w}W {l}L", { w: u.value.wins, l: u.value.losses })), 1)
              ], 64)) : p("", !0)
            ])
          ], 8, xe)) : p("", !0)
        ])
      ], 10, pe)
    ], 6));
  }
});
export {
  Ve as default
};
