import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as ee, computed as m, shallowRef as O, onBeforeUnmount as ae, openBlock as t, createElementBlock as n, normalizeStyle as P, normalizeClass as N, createCommentVNode as c, createElementVNode as i, unref as e, toDisplayString as a, createVNode as k, createTextVNode as v, Fragment as b, renderList as F, createBlock as le } from "vue";
import { useInvadeUi as te, useFormat as se, useNames as ne } from "../context.js";
import { positionName as W, tierRgb as ie, tierColor as Y, rankLabel as V, count as oe } from "../logic/labels.js";
import { tk as z } from "../logic/i18n.js";
import { mainRole as ue, mainChampions as re } from "../logic/profile.js";
import C from "./Icon.vue.js";
import A from "./RankCrest.vue.js";
/* empty css               */
import H from "./RoleIcon.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                    */
const ce = ["src"], ve = { class: "iv-pf-id" }, pe = ["title"], me = ["src"], de = { class: "iv-pf-name" }, fe = ["title", "aria-label"], he = {
  key: 0,
  class: "iv-pf-chip brand"
}, ke = {
  key: 1,
  class: "iv-pf-chip brand"
}, ye = {
  key: 2,
  class: "iv-pf-chip"
}, be = {
  key: 3,
  class: "iv-pf-chip"
}, ge = {
  key: 4,
  class: "iv-pf-mains-t"
}, _e = {
  key: 0,
  class: "iv-pf-social"
}, we = {
  key: 1,
  class: "iv-pf-meta"
}, ze = {
  key: 2,
  class: "iv-pf-acts"
}, Ce = ["title"], Le = { class: "iv-pf-emb" }, xe = { class: "iv-pf-rank-t" }, Te = { key: 0 }, Ue = { class: "iv-pf-lp" }, Ne = { class: "iv-unit" }, Be = { key: 1 }, $e = { class: "iv-pf-tier iv-pf-unranked" }, Re = {
  key: 2,
  class: "iv-pf-rec"
}, Se = { class: "w" }, Ie = { class: "l" }, Pe = { class: "iv-pf-standing" }, Fe = ["title"], Ve = ["title"], De = { class: "iv-pf-accts-pics" }, Ee = ["src"], Xe = /* @__PURE__ */ ee({
  __name: "PlayerHeader",
  props: {
    profile: {},
    games: {},
    badges: { default: () => [] },
    standing: { default: null },
    mains: { type: Boolean, default: !1 },
    lastGame: { type: Boolean, default: !0 },
    social: { default: null },
    shareUrl: { default: null },
    editable: { type: Boolean, default: !1 },
    accounts: { default: null }
  },
  emits: ["share", "edit", "accounts"],
  setup(r, { emit: q }) {
    const p = r, B = q, L = te(), { t: l } = L, { ago: J, num: g, pct: K } = se(), { champName: Q } = ne(), d = m(() => p.profile.card), x = m(() => d.value.solo), T = m(() => d.value.flex), D = m(() => {
      const s = p.games[0];
      return s ? J(Math.min(Date.now(), s.creation + s.duration * 1e3)) : "";
    }), y = m(() => ue(p.profile.lanes)), E = m(() => {
      if (!p.mains) return "";
      const s = re(p.profile).map((u) => Q(u)), f = s.length > 1 ? l("{a} and {b}", { a: s[0], b: s[1] }) : s[0] ?? "";
      return [y.value ? W(y.value, l) : "", f].filter(Boolean).join(", ");
    }), $ = m(() => {
      const s = p.social;
      return s ? [
        { n: s.followers, label: z("followers") },
        { n: s.following, label: z("following") },
        { n: s.friends, label: z("friends") }
      ].filter((u) => typeof u.n == "number") : [];
    }), _ = m(() => p.accounts && p.accounts.length > 1 ? p.accounts : []), j = m(() => {
      const s = p.profile.champions[0]?.championId ?? d.value.mastery[0]?.championId;
      return s ? L.assetUrl("splash", s) : void 0;
    }), o = m(
      () => x.value || !T.value ? { rank: x.value, label: z("Ranked Solo/Duo") } : { rank: T.value, label: z("Ranked Flex") }
    ), h = m(() => x.value && T.value ? T.value : null), R = m(() => ie(o.value.rank?.tier)), G = (s) => s?.previous ? l("Last season: {tier}", { tier: V({ ...s, tier: s.previous, division: "" }, !1, l) }) : void 0, M = (s) => s.losses > 0, w = O(!1);
    let S;
    async function X() {
      try {
        await navigator.clipboard?.writeText(`${d.value.gameName}#${d.value.tagLine}`), w.value = !0, clearTimeout(S), S = setTimeout(() => w.value = !1, 1400);
      } catch {
      }
    }
    const U = O(!1);
    let I;
    async function Z() {
      const s = p.shareUrl;
      if (s) {
        B("share", s);
        try {
          await navigator.clipboard?.writeText(s), U.value = !0, clearTimeout(I), I = setTimeout(() => U.value = !1, 1400);
        } catch {
        }
      }
    }
    return ae(() => {
      clearTimeout(S), clearTimeout(I);
    }), (s, f) => (t(), n("section", {
      class: N(["iv-pf-head", { lit: !!R.value }]),
      style: P(R.value ? { "--iv-pf-tier": R.value } : void 0)
    }, [
      j.value ? (t(), n("img", {
        key: 0,
        class: "iv-pf-splash",
        src: j.value,
        alt: "",
        loading: "lazy",
        decoding: "async"
      }, null, 8, ce)) : c("", !0),
      i("div", ve, [
        i("span", {
          class: "iv-pf-icon",
          title: e(l)("Level {n}", { n: d.value.level })
        }, [
          i("img", {
            src: e(L).assetUrl("profileIcon", d.value.icon),
            alt: ""
          }, null, 8, me),
          i("b", null, a(e(g)(d.value.level)), 1)
        ], 8, pe),
        i("div", {
          class: N(["iv-pf-who", { more: r.mains || $.value.length || r.shareUrl || r.editable }])
        }, [
          i("h2", null, [
            i("span", de, a(d.value.gameName), 1),
            i("small", null, "#" + a(d.value.tagLine), 1),
            i("button", {
              type: "button",
              class: "iv-pf-copy",
              title: w.value ? e(l)("Copied") : e(l)("Copy"),
              "aria-label": w.value ? e(l)("Copied") : e(l)("Copy"),
              onClick: X
            }, [
              k(C, {
                name: w.value ? "check" : "copy",
                size: 14
              }, null, 8, ["name"])
            ], 8, fe)
          ]),
          i("p", {
            class: N(["iv-pf-chips", { "iv-pf-mains": r.mains }])
          }, [
            r.profile.isSelf ? (t(), n("span", he, a(e(l)("You")), 1)) : r.profile.isOwn ? (t(), n("span", ke, a(e(l)("Your account")), 1)) : c("", !0),
            y.value && !r.mains ? (t(), n("span", ye, [
              k(H, {
                lane: y.value,
                size: 14
              }, null, 8, ["lane"]),
              v(a(e(W)(y.value, e(l))), 1)
            ])) : c("", !0),
            (t(!0), n(b, null, F(r.badges, (u) => (t(), n("span", {
              key: u,
              class: "iv-pf-chip"
            }, a(u), 1))), 128)),
            d.value.private ? (t(), n("span", be, [
              k(C, {
                name: "eye",
                size: 13
              }),
              v(a(e(l)("Private profile")), 1)
            ])) : c("", !0),
            E.value ? (t(), n("span", ge, [
              y.value ? (t(), le(H, {
                key: 0,
                lane: y.value,
                size: 14
              }, null, 8, ["lane"])) : c("", !0),
              v(a(E.value), 1)
            ])) : c("", !0)
          ], 2),
          $.value.length ? (t(), n("p", _e, [
            (t(!0), n(b, null, F($.value, (u) => (t(), n("span", {
              key: u.label
            }, [
              i("b", null, a(e(g)(u.n)), 1),
              v(" " + a(e(l)(u.label)), 1)
            ]))), 128))
          ])) : c("", !0),
          p.lastGame && D.value ? (t(), n("p", we, a(e(l)("Last game {when}", { when: D.value })), 1)) : c("", !0),
          r.shareUrl || r.editable ? (t(), n("p", ze, [
            r.shareUrl ? (t(), n("button", {
              key: 0,
              type: "button",
              class: "iv-btn sm",
              onClick: Z
            }, [
              k(C, {
                name: U.value ? "check" : "link",
                size: 13
              }, null, 8, ["name"]),
              v(a(U.value ? e(l)("Link copied") : e(l)("Share profile")), 1)
            ])) : c("", !0),
            r.editable ? (t(), n("button", {
              key: 1,
              type: "button",
              class: "iv-btn sm",
              onClick: f[0] || (f[0] = (u) => B("edit"))
            }, [
              k(C, {
                name: "pencil",
                size: 13
              }),
              v(a(e(l)("Edit")), 1)
            ])) : c("", !0)
          ])) : c("", !0)
        ], 2)
      ]),
      i("div", {
        class: N(["iv-pf-rank", { none: !o.value.rank }]),
        title: G(o.value.rank)
      }, [
        i("span", Le, [
          k(A, {
            tier: o.value.rank?.tier,
            size: o.value.rank ? 72 : 36,
            emblem: ""
          }, null, 8, ["tier", "size"])
        ]),
        i("div", xe, [
          i("small", null, a(e(l)(o.value.label)), 1),
          o.value.rank ? (t(), n("p", Te, [
            i("b", {
              class: "iv-pf-tier",
              style: P({ color: e(Y)(o.value.rank.tier) })
            }, a(e(V)(o.value.rank, !1, e(l))), 5),
            i("span", Ue, [
              v(a(e(g)(o.value.rank.lp)), 1),
              i("span", Ne, a(e(l)("LP")), 1)
            ])
          ])) : (t(), n("p", Be, [
            i("b", $e, a(e(l)("Unranked")), 1)
          ])),
          o.value.rank ? (t(), n("span", Re, [
            M(o.value.rank) ? (t(), n(b, { key: 0 }, [
              i("b", Se, a(e(g)(o.value.rank.wins)) + a(e(l)("W")), 1),
              f[2] || (f[2] = v()),
              i("b", Ie, a(e(g)(o.value.rank.losses)) + a(e(l)("L")), 1),
              v(" · " + a(e(K)(o.value.rank.wins / Math.max(1, o.value.rank.wins + o.value.rank.losses))), 1)
            ], 64)) : (t(), n(b, { key: 1 }, [
              v(a(e(oe)(o.value.rank.wins, "wins", e(l))), 1)
            ], 64)),
            o.value.rank === x.value && r.standing ? (t(), n(b, { key: 2 }, [
              f[3] || (f[3] = v(" · ", -1)),
              i("span", Pe, a(r.standing), 1)
            ], 64)) : c("", !0)
          ])) : c("", !0),
          h.value ? (t(), n("span", {
            key: 3,
            class: "iv-pf-flex",
            title: G(h.value)
          }, [
            v(a(e(l)("Flex")), 1),
            k(A, {
              tier: h.value.tier,
              size: 16
            }, null, 8, ["tier"]),
            i("b", {
              style: P({ color: e(Y)(h.value.tier) })
            }, a(e(V)(h.value, !1, e(l))), 5),
            i("span", null, [
              v(a(e(g)(h.value.lp)) + " " + a(e(l)("LP")), 1),
              M(h.value) ? (t(), n(b, { key: 0 }, [
                v(" · " + a(e(l)("{w}W {l}L", { w: h.value.wins, l: h.value.losses })), 1)
              ], 64)) : c("", !0)
            ])
          ], 8, Fe)) : c("", !0),
          _.value.length ? (t(), n("button", {
            key: 4,
            type: "button",
            class: "iv-pf-accts",
            title: _.value.map((u) => u.name).join(", "),
            onClick: f[1] || (f[1] = (u) => B("accounts"))
          }, [
            i("span", De, [
              (t(!0), n(b, null, F(_.value.slice(0, 3), (u) => (t(), n("img", {
                key: u.name,
                src: e(L).assetUrl("profileIcon", u.icon),
                alt: ""
              }, null, 8, Ee))), 128))
            ]),
            v(" " + a(r.profile.isOwn ? e(l)("{n} accounts on your profile", { n: _.value.length }) : e(l)("{n} accounts on this profile", { n: _.value.length })) + " ", 1),
            k(C, {
              name: "down",
              size: 12
            })
          ], 8, Ve)) : c("", !0)
        ])
      ], 10, Ce)
    ], 6));
  }
});
export {
  Xe as default
};
