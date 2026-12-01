import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as re, useSlots as ce, useModel as N, computed as b, shallowRef as x, watch as de, nextTick as me, openBlock as n, createElementBlock as i, createElementVNode as u, toDisplayString as a, unref as l, Fragment as k, createTextVNode as v, createCommentVNode as f, renderList as L, normalizeClass as E, createVNode as w, withDirectives as A, vModelSelect as F, renderSlot as ve, createBlock as he, mergeModels as G } from "vue";
import { useInvadeUi as pe, useFormat as fe, useNames as ye } from "../context.js";
import { dayKey as ge } from "../logic/format.js";
import { QUEUE_FILTERS as K, QUEUE_SHORT as ke, count as P, positionName as W } from "../logic/labels.js";
import { lastRecord as be } from "../logic/profile.js";
import T from "./Icon.vue.js";
import we from "./MatchRow.vue.js";
/* empty css              */
import Ie from "./MatchRowSkeleton.vue.js";
/* empty css                      */
import _e from "./MoreMatches.vue.js";
import Me from "./RoleIcon.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                    */
const qe = {
  key: 0,
  class: "iv-pf-feed-head iv-pf-feed-last"
}, Ce = { class: "iv-pf-last" }, $e = {
  key: 1,
  class: "iv-pf-feed-head"
}, Le = {
  key: 0,
  class: "iv-pf-sum-figs"
}, Se = { class: "w" }, Te = { class: "l" }, Ne = ["title"], Ee = ["title"], Ue = ["title"], Re = {
  key: 2,
  class: "iv-pf-bar"
}, Be = { class: "iv-seg" }, Oe = ["onClick"], Ve = { key: 0 }, ze = {
  key: 0,
  class: "iv-seg iv-pf-roleseg"
}, De = ["title", "aria-label", "aria-pressed", "onClick"], xe = ["aria-label"], Ae = { value: 0 }, Fe = ["value"], Ge = ["aria-label"], Ke = { value: "recent" }, Pe = { value: "champion" }, We = {
  key: 3,
  class: "iv-pf-feed-skel"
}, Qe = {
  key: 4,
  class: "iv-pf-state"
}, He = { key: 0 }, Je = { class: "iv-error" }, je = {
  key: 5,
  class: "iv-pf-state"
}, Xe = { key: 0 }, Ye = { key: 1 }, Ze = {
  key: 6,
  class: "iv-pf-state"
}, et = { class: "iv-mr-day" }, tt = { class: "iv-mr-list" }, st = ["data-game"], gt = /* @__PURE__ */ re({
  __name: "MatchList",
  props: /* @__PURE__ */ G({
    puuid: {},
    games: {},
    scores: {},
    lp: { default: () => /* @__PURE__ */ new Map() },
    status: {},
    error: { default: "" },
    private: { type: Boolean, default: !1 },
    more: { type: Boolean, default: !1 },
    loadMore: { type: Function, default: void 0 },
    focus: { default: null },
    lastGames: { default: null }
  }, {
    queue: { required: !0 },
    queueModifiers: {},
    champion: { required: !0 },
    championModifiers: {},
    role: { required: !0 },
    roleModifiers: {},
    order: { required: !0 },
    orderModifiers: {}
  }),
  emits: /* @__PURE__ */ G(["retry"], ["update:queue", "update:champion", "update:role", "update:order"]),
  setup(c, { emit: Q }) {
    const p = c, H = Q, J = ce(), { t: o } = pe(), { dayLabel: j, kdaRatio: R, num: X, pct: B, score100: Y, signedLp: Z } = fe(), { champName: I } = ye(), M = N(c, "queue"), g = N(c, "champion"), y = N(c, "role"), q = N(c, "order"), ee = (t) => K.find((s) => s.id === t)?.queues, O = (t, s) => {
      const e = ee(s);
      return !e || e.includes(t.queueId);
    }, te = b(
      () => K.map((t) => ({ id: t.id, label: ke[t.id] ?? t.label, n: p.games.filter((s) => O(s, t.id)).length })).filter(
        (t) => t.id === "all" || t.n > 0 || t.id === M.value
      )
    ), se = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"], V = b(() => se.filter((t) => t === y.value || p.games.some((s) => s.lane === t))), ae = b(() => {
      const t = /* @__PURE__ */ new Map();
      for (const s of p.games) t.set(s.championId, (t.get(s.championId) ?? 0) + 1);
      return g.value && !t.has(g.value) && t.set(g.value, 0), [...t].sort((s, e) => I(s[0]).localeCompare(I(e[0]))).map(([s, e]) => ({ id: s, n: e }));
    }), le = b(() => M.value !== "all" || !!g.value || !!y.value);
    function U() {
      M.value = "all", g.value = 0, y.value = "";
    }
    const C = b(() => {
      const t = p.games.filter(
        (s) => O(s, M.value) && (!g.value || s.championId === g.value) && (!y.value || s.lane === y.value)
      );
      return q.value === "champion" ? [...t].sort((s, e) => I(s.championId).localeCompare(I(e.championId)) || e.creation - s.creation) : [...t].sort((s, e) => e.creation - s.creation);
    }), h = b(() => {
      const t = C.value.filter((r) => !r.remake), s = t.filter((r) => r.win).length, e = (r) => t.reduce((S, ue) => S + r(ue), 0), d = e((r) => r.duration) / 60, m = t.map((r) => p.scores.get(r.gameId)?.score).filter((r) => r != null);
      return {
        games: t.length,
        wins: s,
        losses: t.length - s,
        kda: R(e((r) => r.kills), e((r) => r.deaths), e((r) => r.assists)),
        csMin: d ? e((r) => r.cs) / d : 0,
        score: m.length ? Y(m.reduce((r, S) => r + S, 0) / m.length) : null,
        /** Oldest to newest, the latest 20. */
        form: [...C.value.slice(0, 20)].sort((r, S) => r.creation - S.creation)
      };
    }), _ = b(() => {
      const t = be(C.value, p.lastGames ?? 0);
      return { kept: t.kept, n: t.games, wins: t.wins, losses: t.losses, rate: t.games ? B(t.wins / t.games) : "", kda: R(t.kills, t.deaths, t.assists) };
    }), oe = b(() => {
      const t = [], s = /* @__PURE__ */ new Map();
      for (const e of C.value) {
        const d = q.value === "champion" ? String(e.championId) : ge(e.creation);
        let m = s.get(d);
        if (!m) {
          const r = q.value === "champion" ? I(e.championId) : j(e.creation);
          m = { key: d, label: r, games: [], wins: 0, losses: 0, lp: null }, s.set(d, m), t.push(m);
        }
        m.games.push(e), e.remake || (e.win ? m.wins++ : m.losses++);
      }
      for (const e of t) {
        const d = e.games.filter((m) => !m.remake && (m.queueId === 420 || m.queueId === 440));
        d.length && d.every((m) => p.lp.has(m.gameId)) && (e.lp = d.reduce((m, r) => m + p.lp.get(r.gameId), 0));
      }
      return t;
    }), $ = x(null), ne = (t) => J.detail && ($.value = $.value === t ? null : t), z = x(null);
    let D = null;
    de(
      () => [p.focus, p.games],
      async ([t]) => {
        if (!t || t === D) return;
        const s = p.games.find((e) => e.gameId === t);
        s && (D = t, C.value.includes(s) || U(), q.value = "recent", $.value = t, await me(), z.value?.querySelector(`[data-game="${t}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
      },
      { immediate: !0 }
    );
    const ie = (t) => `${I(t.championId)} · ${t.remake ? o("Remake") : t.win ? o("Win") : o("Loss")} · ${t.kills}/${t.deaths}/${t.assists}`;
    return (t, s) => (n(), i("section", {
      ref_key: "root",
      ref: z,
      class: "iv-pf-feed"
    }, [
      c.lastGames ? (n(), i("header", qe, [
        u("h3", null, a(l(o)("Match history")), 1),
        c.status === "ready" && _.value.n ? (n(), i(k, { key: 0 }, [
          u("small", null, a(l(P)(_.value.kept, "games", l(o))), 1),
          u("span", Ce, [
            v(a(l(o)("Last {n}:", { n: _.value.n })) + " ", 1),
            u("b", null, a(_.value.wins) + a(l(o)("W")) + " " + a(_.value.losses) + a(l(o)("L")), 1),
            v(", " + a(_.value.rate) + ", " + a(_.value.kda) + " " + a(l(o)("KDA")), 1)
          ])
        ], 64)) : f("", !0)
      ])) : (n(), i("header", $e, [
        u("h3", null, a(l(o)("Match history")), 1),
        c.status === "ready" && h.value.games ? (n(), i("span", Le, [
          u("span", null, a(l(P)(h.value.games, "games", l(o))), 1),
          u("span", null, [
            u("b", Se, a(h.value.wins) + a(l(o)("W")), 1),
            s[3] || (s[3] = v()),
            u("b", Te, a(h.value.losses) + a(l(o)("L")), 1),
            v(" " + a(l(B)(h.value.wins / h.value.games)), 1)
          ]),
          u("span", null, [
            u("b", null, a(h.value.kda), 1),
            v(" " + a(l(o)("KDA")), 1)
          ]),
          u("span", null, [
            u("b", null, a(l(X)(h.value.csMin, 1)), 1),
            v(" " + a(l(o)("CS/min")), 1)
          ]),
          h.value.score !== null ? (n(), i("span", {
            key: 0,
            title: l(o)("Average Invade score")
          }, [
            u("b", null, a(h.value.score), 1),
            v(" " + a(l(o)("avg score")), 1)
          ], 8, Ne)) : f("", !0)
        ])) : f("", !0),
        c.status === "ready" && h.value.games ? (n(), i("span", {
          key: 1,
          class: "iv-form iv-pf-form",
          title: l(o)("Oldest to newest")
        }, [
          (n(!0), i(k, null, L(h.value.form, (e) => (n(), i("i", {
            key: e.gameId,
            class: E(e.remake ? "r" : e.win ? "w" : "l"),
            title: ie(e)
          }, null, 10, Ue))), 128))
        ], 8, Ee)) : f("", !0)
      ])),
      c.games.length ? (n(), i("div", Re, [
        u("div", Be, [
          (n(!0), i(k, null, L(te.value, (e) => (n(), i("button", {
            key: e.id,
            type: "button",
            class: E({ on: M.value === e.id }),
            onClick: (d) => M.value = e.id
          }, [
            v(a(l(o)(e.label)), 1),
            e.id !== "all" ? (n(), i("small", Ve, a(e.n), 1)) : f("", !0)
          ], 10, Oe))), 128))
        ]),
        V.value.length > 1 || y.value ? (n(), i("div", ze, [
          (n(!0), i(k, null, L(V.value, (e) => (n(), i("button", {
            key: e,
            type: "button",
            class: E({ on: y.value === e }),
            title: l(W)(e, l(o)),
            "aria-label": l(W)(e, l(o)),
            "aria-pressed": y.value === e,
            onClick: (d) => y.value = y.value === e ? "" : e
          }, [
            w(Me, { lane: e }, null, 8, ["lane"])
          ], 10, De))), 128))
        ])) : f("", !0),
        le.value ? (n(), i("button", {
          key: 1,
          type: "button",
          class: "iv-btn ghost sm iv-pf-clear",
          onClick: U
        }, [
          w(T, {
            name: "x",
            size: 13
          }),
          v(a(l(o)("Clear filters")), 1)
        ])) : f("", !0),
        A(u("select", {
          "onUpdate:modelValue": s[0] || (s[0] = (e) => g.value = e),
          class: "iv-select iv-pf-select",
          "aria-label": l(o)("Filter games by champion")
        }, [
          u("option", Ae, a(l(o)("All champions")), 1),
          (n(!0), i(k, null, L(ae.value, (e) => (n(), i("option", {
            key: e.id,
            value: e.id
          }, a(l(I)(e.id)) + " (" + a(e.n) + ")", 9, Fe))), 128))
        ], 8, xe), [
          [
            F,
            g.value,
            void 0,
            { number: !0 }
          ]
        ]),
        A(u("select", {
          "onUpdate:modelValue": s[1] || (s[1] = (e) => q.value = e),
          class: "iv-select iv-pf-select iv-pf-order",
          "aria-label": l(o)("Sort games")
        }, [
          u("option", Ke, a(l(o)("By date")), 1),
          u("option", Pe, a(l(o)("By champion")), 1)
        ], 8, Ge), [
          [F, q.value]
        ])
      ])) : f("", !0),
      c.status === "loading" ? (n(), i("div", We, [
        s[4] || (s[4] = u("span", { class: "iv-skel iv-pf-skel-day" }, null, -1)),
        w(Ie, { count: 7 })
      ])) : c.status === "error" ? (n(), i("div", Qe, [
        c.private ? (n(), i("p", He, [
          w(T, {
            name: "eye",
            size: 15
          }),
          v(a(l(o)("This player's match history is private.")), 1)
        ])) : (n(), i(k, { key: 1 }, [
          u("p", Je, [
            w(T, {
              name: "x",
              size: 15
            }),
            v(a(c.error || l(o)("Something went wrong")), 1)
          ]),
          u("button", {
            type: "button",
            class: "iv-btn sm",
            onClick: s[2] || (s[2] = (e) => H("retry"))
          }, [
            w(T, {
              name: "refresh",
              size: 13
            }),
            v(a(l(o)("Try again")), 1)
          ])
        ], 64))
      ])) : c.games.length ? C.value.length ? (n(!0), i(k, { key: 7 }, L(oe.value, (e) => (n(), i("section", {
        key: e.key,
        class: "iv-pf-day"
      }, [
        u("h3", et, [
          v(a(e.label) + " ", 1),
          u("span", null, [
            v(a(l(o)("{w}W {l}L", { w: e.wins, l: e.losses })), 1),
            e.lp !== null ? (n(), i(k, { key: 0 }, [
              v(" · " + a(l(Z)(e.lp)) + " " + a(l(o)("LP")), 1)
            ], 64)) : f("", !0)
          ])
        ]),
        u("ul", tt, [
          (n(!0), i(k, null, L(e.games, (d) => (n(), i("li", {
            key: d.gameId,
            class: E(["iv-pf-match", { open: $.value === d.gameId }]),
            "data-game": d.gameId
          }, [
            w(we, {
              game: d,
              score: c.scores.get(d.gameId) ?? null,
              lp: c.lp.get(d.gameId) ?? null,
              open: $.value === d.gameId,
              puuid: c.puuid,
              onToggle: (m) => ne(d.gameId)
            }, null, 8, ["game", "score", "lp", "open", "puuid", "onToggle"]),
            $.value === d.gameId ? ve(t.$slots, "detail", { game: d }, void 0, void 0, 0) : f("", !0)
          ], 10, st))), 128))
        ])
      ]))), 128)) : (n(), i("div", Ze, [
        u("p", null, a(l(o)("No games match these filters in the {n} loaded.", { n: c.games.length })), 1),
        u("button", {
          type: "button",
          class: "iv-btn sm",
          onClick: U
        }, a(l(o)("Clear filters")), 1)
      ])) : (n(), i("div", je, [
        c.private ? (n(), i("p", Xe, [
          w(T, {
            name: "eye",
            size: 15
          }),
          v(a(l(o)("This player's match history is private.")), 1)
        ])) : (n(), i("p", Ye, a(l(o)("No games in this history yet.")), 1))
      ])),
      c.loadMore && c.status === "ready" && c.games.length ? (n(), he(_e, {
        key: c.puuid,
        more: c.more,
        load: c.loadMore
      }, null, 8, ["more", "load"])) : f("", !0)
    ], 512));
  }
});
export {
  gt as default
};
