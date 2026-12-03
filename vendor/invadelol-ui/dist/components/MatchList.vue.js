import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as ie, useSlots as ue, useModel as N, computed as b, shallowRef as O, watch as re, nextTick as ce, openBlock as n, createElementBlock as i, createElementVNode as u, toDisplayString as s, unref as l, Fragment as k, createTextVNode as v, createCommentVNode as f, renderList as L, normalizeClass as E, createVNode as w, withDirectives as x, vModelSelect as A, renderSlot as de, createBlock as me, mergeModels as G } from "vue";
import { useInvadeUi as ve, useFormat as he, useNames as pe } from "../context.js";
import { dayKey as fe } from "../logic/format.js";
import { QUEUE_FILTERS as ye, QUEUE_SHORT as ge, count as K, positionName as P, inQueueFilter as ke } from "../logic/labels.js";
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
const Ce = {
  key: 0,
  class: "iv-pf-feed-head iv-pf-feed-last"
}, $e = { class: "iv-pf-last" }, qe = {
  key: 1,
  class: "iv-pf-feed-head"
}, Le = {
  key: 0,
  class: "iv-pf-sum-figs"
}, Se = { class: "w" }, Te = { class: "l" }, Ne = ["title"], Ee = ["title"], Ue = ["title"], Re = {
  key: 2,
  class: "iv-pf-bar"
}, Be = { class: "iv-seg" }, Ve = ["onClick"], ze = { key: 0 }, De = {
  key: 0,
  class: "iv-seg iv-pf-roleseg"
}, Fe = ["title", "aria-label", "aria-pressed", "onClick"], Oe = ["aria-label"], xe = { value: 0 }, Ae = ["value"], Ge = ["aria-label"], Ke = { value: "recent" }, Pe = { value: "champion" }, Qe = {
  key: 3,
  class: "iv-pf-feed-skel"
}, We = {
  key: 4,
  class: "iv-pf-state"
}, He = { key: 0 }, Je = { class: "iv-error" }, je = {
  key: 5,
  class: "iv-pf-state"
}, Xe = { key: 0 }, Ye = { key: 1 }, Ze = {
  key: 6,
  class: "iv-pf-state"
}, et = { class: "iv-mr-day" }, tt = { class: "iv-mr-list" }, st = ["data-game"], gt = /* @__PURE__ */ ie({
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
    const p = c, W = Q, H = ue(), { t: o } = ve(), { dayLabel: J, kdaRatio: R, num: j, pct: B, score100: X, signedLp: Y } = he(), { champName: I } = pe(), M = N(c, "queue"), g = N(c, "champion"), y = N(c, "role"), C = N(c, "order"), V = (t, a) => ke(t.queueId, a), Z = b(
      () => ye.map((t) => ({ id: t.id, label: ge[t.id] ?? t.label, n: p.games.filter((a) => V(a, t.id)).length })).filter(
        (t) => t.id === "all" || t.n > 0 || t.id === M.value
      )
    ), ee = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"], z = b(() => ee.filter((t) => t === y.value || p.games.some((a) => a.lane === t))), te = b(() => {
      const t = /* @__PURE__ */ new Map();
      for (const a of p.games) t.set(a.championId, (t.get(a.championId) ?? 0) + 1);
      return g.value && !t.has(g.value) && t.set(g.value, 0), [...t].sort((a, e) => I(a[0]).localeCompare(I(e[0]))).map(([a, e]) => ({ id: a, n: e }));
    }), se = b(() => M.value !== "all" || !!g.value || !!y.value);
    function U() {
      M.value = "all", g.value = 0, y.value = "";
    }
    const $ = b(() => {
      const t = p.games.filter(
        (a) => V(a, M.value) && (!g.value || a.championId === g.value) && (!y.value || a.lane === y.value)
      );
      return C.value === "champion" ? [...t].sort((a, e) => I(a.championId).localeCompare(I(e.championId)) || e.creation - a.creation) : [...t].sort((a, e) => e.creation - a.creation);
    }), h = b(() => {
      const t = $.value.filter((r) => !r.remake), a = t.filter((r) => r.win).length, e = (r) => t.reduce((S, ne) => S + r(ne), 0), d = e((r) => r.duration) / 60, m = t.map((r) => p.scores.get(r.gameId)?.score).filter((r) => r != null);
      return {
        games: t.length,
        wins: a,
        losses: t.length - a,
        kda: R(e((r) => r.kills), e((r) => r.deaths), e((r) => r.assists)),
        csMin: d ? e((r) => r.cs) / d : 0,
        score: m.length ? X(m.reduce((r, S) => r + S, 0) / m.length) : null,
        /** Oldest to newest, the latest 20. */
        form: [...$.value.slice(0, 20)].sort((r, S) => r.creation - S.creation)
      };
    }), _ = b(() => {
      const t = be($.value, p.lastGames ?? 0);
      return { kept: t.kept, n: t.games, wins: t.wins, losses: t.losses, rate: t.games ? B(t.wins / t.games) : "", kda: R(t.kills, t.deaths, t.assists) };
    }), ae = b(() => {
      const t = [], a = /* @__PURE__ */ new Map();
      for (const e of $.value) {
        const d = C.value === "champion" ? String(e.championId) : fe(e.creation);
        let m = a.get(d);
        if (!m) {
          const r = C.value === "champion" ? I(e.championId) : J(e.creation);
          m = { key: d, label: r, games: [], wins: 0, losses: 0, lp: null }, a.set(d, m), t.push(m);
        }
        m.games.push(e), e.remake || (e.win ? m.wins++ : m.losses++);
      }
      for (const e of t) {
        const d = e.games.filter((m) => !m.remake && (m.queueId === 420 || m.queueId === 440));
        d.length && d.every((m) => p.lp.has(m.gameId)) && (e.lp = d.reduce((m, r) => m + p.lp.get(r.gameId), 0));
      }
      return t;
    }), q = O(null), le = (t) => H.detail && (q.value = q.value === t ? null : t), D = O(null);
    let F = null;
    re(
      () => [p.focus, p.games],
      async ([t]) => {
        if (!t || t === F) return;
        const a = p.games.find((e) => e.gameId === t);
        a && (F = t, $.value.includes(a) || U(), C.value = "recent", q.value = t, await ce(), D.value?.querySelector(`[data-game="${t}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
      },
      { immediate: !0 }
    );
    const oe = (t) => `${I(t.championId)} · ${t.remake ? o("Remake") : t.win ? o("Win") : o("Loss")} · ${t.kills}/${t.deaths}/${t.assists}`;
    return (t, a) => (n(), i("section", {
      ref_key: "root",
      ref: D,
      class: "iv-pf-feed"
    }, [
      c.lastGames ? (n(), i("header", Ce, [
        u("h3", null, s(l(o)("Match history")), 1),
        c.status === "ready" && _.value.n ? (n(), i(k, { key: 0 }, [
          u("small", null, s(l(K)(_.value.kept, "games", l(o))), 1),
          u("span", $e, [
            v(s(l(o)("Last {n}:", { n: _.value.n })) + " ", 1),
            u("b", null, s(_.value.wins) + s(l(o)("W")) + " " + s(_.value.losses) + s(l(o)("L")), 1),
            v(", " + s(_.value.rate) + ", " + s(_.value.kda) + " " + s(l(o)("KDA")), 1)
          ])
        ], 64)) : f("", !0)
      ])) : (n(), i("header", qe, [
        u("h3", null, s(l(o)("Match history")), 1),
        c.status === "ready" && h.value.games ? (n(), i("span", Le, [
          u("span", null, s(l(K)(h.value.games, "games", l(o))), 1),
          u("span", null, [
            u("b", Se, s(h.value.wins) + s(l(o)("W")), 1),
            a[3] || (a[3] = v()),
            u("b", Te, s(h.value.losses) + s(l(o)("L")), 1),
            v(" " + s(l(B)(h.value.wins / h.value.games)), 1)
          ]),
          u("span", null, [
            u("b", null, s(h.value.kda), 1),
            v(" " + s(l(o)("KDA")), 1)
          ]),
          u("span", null, [
            u("b", null, s(l(j)(h.value.csMin, 1)), 1),
            v(" " + s(l(o)("CS/min")), 1)
          ]),
          h.value.score !== null ? (n(), i("span", {
            key: 0,
            title: l(o)("Average Invade score")
          }, [
            u("b", null, s(h.value.score), 1),
            v(" " + s(l(o)("avg score")), 1)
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
            title: oe(e)
          }, null, 10, Ue))), 128))
        ], 8, Ee)) : f("", !0)
      ])),
      c.games.length ? (n(), i("div", Re, [
        u("div", Be, [
          (n(!0), i(k, null, L(Z.value, (e) => (n(), i("button", {
            key: e.id,
            type: "button",
            class: E({ on: M.value === e.id }),
            onClick: (d) => M.value = e.id
          }, [
            v(s(l(o)(e.label)), 1),
            e.id !== "all" ? (n(), i("small", ze, s(e.n), 1)) : f("", !0)
          ], 10, Ve))), 128))
        ]),
        z.value.length > 1 || y.value ? (n(), i("div", De, [
          (n(!0), i(k, null, L(z.value, (e) => (n(), i("button", {
            key: e,
            type: "button",
            class: E({ on: y.value === e }),
            title: l(P)(e, l(o)),
            "aria-label": l(P)(e, l(o)),
            "aria-pressed": y.value === e,
            onClick: (d) => y.value = y.value === e ? "" : e
          }, [
            w(Me, { lane: e }, null, 8, ["lane"])
          ], 10, Fe))), 128))
        ])) : f("", !0),
        se.value ? (n(), i("button", {
          key: 1,
          type: "button",
          class: "iv-btn ghost sm iv-pf-clear",
          onClick: U
        }, [
          w(T, {
            name: "x",
            size: 13
          }),
          v(s(l(o)("Clear filters")), 1)
        ])) : f("", !0),
        x(u("select", {
          "onUpdate:modelValue": a[0] || (a[0] = (e) => g.value = e),
          class: "iv-select iv-pf-select",
          "aria-label": l(o)("Filter games by champion")
        }, [
          u("option", xe, s(l(o)("All champions")), 1),
          (n(!0), i(k, null, L(te.value, (e) => (n(), i("option", {
            key: e.id,
            value: e.id
          }, s(l(I)(e.id)) + " (" + s(e.n) + ")", 9, Ae))), 128))
        ], 8, Oe), [
          [
            A,
            g.value,
            void 0,
            { number: !0 }
          ]
        ]),
        x(u("select", {
          "onUpdate:modelValue": a[1] || (a[1] = (e) => C.value = e),
          class: "iv-select iv-pf-select iv-pf-order",
          "aria-label": l(o)("Sort games")
        }, [
          u("option", Ke, s(l(o)("By date")), 1),
          u("option", Pe, s(l(o)("By champion")), 1)
        ], 8, Ge), [
          [A, C.value]
        ])
      ])) : f("", !0),
      c.status === "loading" ? (n(), i("div", Qe, [
        a[4] || (a[4] = u("span", { class: "iv-skel iv-pf-skel-day" }, null, -1)),
        w(Ie, { count: 7 })
      ])) : c.status === "error" ? (n(), i("div", We, [
        c.private ? (n(), i("p", He, [
          w(T, {
            name: "eye",
            size: 15
          }),
          v(s(l(o)("This player's match history is private.")), 1)
        ])) : (n(), i(k, { key: 1 }, [
          u("p", Je, [
            w(T, {
              name: "x",
              size: 15
            }),
            v(s(c.error || l(o)("Something went wrong")), 1)
          ]),
          u("button", {
            type: "button",
            class: "iv-btn sm",
            onClick: a[2] || (a[2] = (e) => W("retry"))
          }, [
            w(T, {
              name: "refresh",
              size: 13
            }),
            v(s(l(o)("Try again")), 1)
          ])
        ], 64))
      ])) : c.games.length ? $.value.length ? (n(!0), i(k, { key: 7 }, L(ae.value, (e) => (n(), i("section", {
        key: e.key,
        class: "iv-pf-day"
      }, [
        u("h3", et, [
          v(s(e.label) + " ", 1),
          u("span", null, [
            v(s(l(o)("{w}W {l}L", { w: e.wins, l: e.losses })), 1),
            e.lp !== null ? (n(), i(k, { key: 0 }, [
              v(" · " + s(l(Y)(e.lp)) + " " + s(l(o)("LP")), 1)
            ], 64)) : f("", !0)
          ])
        ]),
        u("ul", tt, [
          (n(!0), i(k, null, L(e.games, (d) => (n(), i("li", {
            key: d.gameId,
            class: E(["iv-pf-match", { open: q.value === d.gameId }]),
            "data-game": d.gameId
          }, [
            w(we, {
              game: d,
              score: c.scores.get(d.gameId) ?? null,
              lp: c.lp.get(d.gameId) ?? null,
              open: q.value === d.gameId,
              puuid: c.puuid,
              onToggle: (m) => le(d.gameId)
            }, null, 8, ["game", "score", "lp", "open", "puuid", "onToggle"]),
            q.value === d.gameId ? de(t.$slots, "detail", { game: d }, void 0, void 0, 0) : f("", !0)
          ], 10, st))), 128))
        ])
      ]))), 128)) : (n(), i("div", Ze, [
        u("p", null, s(l(o)("No games match these filters in the {n} loaded.", { n: c.games.length })), 1),
        u("button", {
          type: "button",
          class: "iv-btn sm",
          onClick: U
        }, s(l(o)("Clear filters")), 1)
      ])) : (n(), i("div", je, [
        c.private ? (n(), i("p", Xe, [
          w(T, {
            name: "eye",
            size: 15
          }),
          v(s(l(o)("This player's match history is private.")), 1)
        ])) : (n(), i("p", Ye, s(l(o)("No games in this history yet.")), 1))
      ])),
      c.loadMore && c.status === "ready" && c.games.length ? (n(), me(_e, {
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
