import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as ie, useSlots as ue, useModel as L, computed as w, shallowRef as V, watch as re, nextTick as ce, openBlock as n, createElementBlock as i, createElementVNode as r, toDisplayString as a, unref as l, createTextVNode as v, createCommentVNode as y, Fragment as k, renderList as C, normalizeClass as N, createVNode as b, withDirectives as z, vModelSelect as x, renderSlot as de, createBlock as me, mergeModels as D } from "vue";
import { useInvadeUi as ve, useFormat as he, useNames as pe } from "../context.js";
import { dayKey as fe } from "../logic/format.js";
import { QUEUE_FILTERS as F, QUEUE_SHORT as ye, count as ge, positionName as A } from "../logic/labels.js";
import T from "./Icon.vue.js";
import ke from "./MatchRow.vue.js";
/* empty css              */
import be from "./MatchRowSkeleton.vue.js";
/* empty css                      */
import Ie from "./MoreMatches.vue.js";
import we from "./RoleIcon.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                    */
const _e = { class: "iv-pf-feed-head" }, Me = {
  key: 0,
  class: "iv-pf-sum-figs"
}, qe = { class: "w" }, Ce = { class: "l" }, $e = ["title"], Se = ["title"], Te = ["title"], Le = {
  key: 0,
  class: "iv-pf-bar"
}, Ne = { class: "iv-seg" }, Ee = ["onClick"], Ue = { key: 0 }, Be = {
  key: 0,
  class: "iv-seg iv-pf-roleseg"
}, Oe = ["title", "aria-label", "aria-pressed", "onClick"], Re = ["aria-label"], Ve = { value: 0 }, ze = ["value"], xe = ["aria-label"], De = { value: "recent" }, Fe = { value: "champion" }, Ae = {
  key: 1,
  class: "iv-pf-feed-skel"
}, Pe = {
  key: 2,
  class: "iv-pf-state"
}, Ke = { key: 0 }, Qe = { class: "iv-error" }, We = {
  key: 3,
  class: "iv-pf-state"
}, Ge = { key: 0 }, He = { key: 1 }, Je = {
  key: 4,
  class: "iv-pf-state"
}, je = { class: "iv-mr-day" }, Xe = { class: "iv-mr-list" }, Ye = ["data-game"], vt = /* @__PURE__ */ ie({
  __name: "MatchList",
  props: /* @__PURE__ */ D({
    puuid: {},
    games: {},
    scores: {},
    lp: { default: () => /* @__PURE__ */ new Map() },
    status: {},
    error: { default: "" },
    private: { type: Boolean, default: !1 },
    more: { type: Boolean, default: !1 },
    loadMore: { type: Function, default: void 0 },
    focus: { default: null }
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
  emits: /* @__PURE__ */ D(["retry"], ["update:queue", "update:champion", "update:role", "update:order"]),
  setup(c, { emit: P }) {
    const p = c, K = P, Q = ue(), { t: o } = ve(), { dayLabel: W, kdaRatio: G, num: H, pct: J, score100: j, signedLp: X } = he(), { champName: I } = pe(), _ = L(c, "queue"), g = L(c, "champion"), f = L(c, "role"), M = L(c, "order"), Y = (t) => F.find((s) => s.id === t)?.queues, U = (t, s) => {
      const e = Y(s);
      return !e || e.includes(t.queueId);
    }, Z = w(
      () => F.map((t) => ({ id: t.id, label: ye[t.id] ?? t.label, n: p.games.filter((s) => U(s, t.id)).length })).filter(
        (t) => t.id === "all" || t.n > 0 || t.id === _.value
      )
    ), ee = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"], B = w(() => ee.filter((t) => t === f.value || p.games.some((s) => s.lane === t))), te = w(() => {
      const t = /* @__PURE__ */ new Map();
      for (const s of p.games) t.set(s.championId, (t.get(s.championId) ?? 0) + 1);
      return g.value && !t.has(g.value) && t.set(g.value, 0), [...t].sort((s, e) => I(s[0]).localeCompare(I(e[0]))).map(([s, e]) => ({ id: s, n: e }));
    }), se = w(() => _.value !== "all" || !!g.value || !!f.value);
    function E() {
      _.value = "all", g.value = 0, f.value = "";
    }
    const $ = w(() => {
      const t = p.games.filter(
        (s) => U(s, _.value) && (!g.value || s.championId === g.value) && (!f.value || s.lane === f.value)
      );
      return M.value === "champion" ? [...t].sort((s, e) => I(s.championId).localeCompare(I(e.championId)) || e.creation - s.creation) : [...t].sort((s, e) => e.creation - s.creation);
    }), h = w(() => {
      const t = $.value.filter((u) => !u.remake), s = t.filter((u) => u.win).length, e = (u) => t.reduce((S, ne) => S + u(ne), 0), d = e((u) => u.duration) / 60, m = t.map((u) => p.scores.get(u.gameId)?.score).filter((u) => u != null);
      return {
        games: t.length,
        wins: s,
        losses: t.length - s,
        kda: G(e((u) => u.kills), e((u) => u.deaths), e((u) => u.assists)),
        csMin: d ? e((u) => u.cs) / d : 0,
        score: m.length ? j(m.reduce((u, S) => u + S, 0) / m.length) : null,
        /** Oldest to newest, the latest 20. */
        form: [...$.value.slice(0, 20)].sort((u, S) => u.creation - S.creation)
      };
    }), le = w(() => {
      const t = [], s = /* @__PURE__ */ new Map();
      for (const e of $.value) {
        const d = M.value === "champion" ? String(e.championId) : fe(e.creation);
        let m = s.get(d);
        if (!m) {
          const u = M.value === "champion" ? I(e.championId) : W(e.creation);
          m = { key: d, label: u, games: [], wins: 0, losses: 0, lp: null }, s.set(d, m), t.push(m);
        }
        m.games.push(e), e.remake || (e.win ? m.wins++ : m.losses++);
      }
      for (const e of t) {
        const d = e.games.filter((m) => !m.remake && (m.queueId === 420 || m.queueId === 440));
        d.length && d.every((m) => p.lp.has(m.gameId)) && (e.lp = d.reduce((m, u) => m + p.lp.get(u.gameId), 0));
      }
      return t;
    }), q = V(null), ae = (t) => Q.detail && (q.value = q.value === t ? null : t), O = V(null);
    let R = null;
    re(
      () => [p.focus, p.games],
      async ([t]) => {
        if (!t || t === R) return;
        const s = p.games.find((e) => e.gameId === t);
        s && (R = t, $.value.includes(s) || E(), M.value = "recent", q.value = t, await ce(), O.value?.querySelector(`[data-game="${t}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
      },
      { immediate: !0 }
    );
    const oe = (t) => `${I(t.championId)} · ${t.remake ? o("Remake") : t.win ? o("Win") : o("Loss")} · ${t.kills}/${t.deaths}/${t.assists}`;
    return (t, s) => (n(), i("section", {
      ref_key: "root",
      ref: O,
      class: "iv-pf-feed"
    }, [
      r("header", _e, [
        r("h3", null, a(l(o)("Match history")), 1),
        c.status === "ready" && h.value.games ? (n(), i("span", Me, [
          r("span", null, a(l(ge)(h.value.games, "games", l(o))), 1),
          r("span", null, [
            r("b", qe, a(h.value.wins) + a(l(o)("W")), 1),
            s[3] || (s[3] = v()),
            r("b", Ce, a(h.value.losses) + a(l(o)("L")), 1),
            v(" " + a(l(J)(h.value.wins / h.value.games)), 1)
          ]),
          r("span", null, [
            r("b", null, a(h.value.kda), 1),
            v(" " + a(l(o)("KDA")), 1)
          ]),
          r("span", null, [
            r("b", null, a(l(H)(h.value.csMin, 1)), 1),
            v(" " + a(l(o)("CS/min")), 1)
          ]),
          h.value.score !== null ? (n(), i("span", {
            key: 0,
            title: l(o)("Average Invade score")
          }, [
            r("b", null, a(h.value.score), 1),
            v(" " + a(l(o)("avg score")), 1)
          ], 8, $e)) : y("", !0)
        ])) : y("", !0),
        c.status === "ready" && h.value.games ? (n(), i("span", {
          key: 1,
          class: "iv-form iv-pf-form",
          title: l(o)("Oldest to newest")
        }, [
          (n(!0), i(k, null, C(h.value.form, (e) => (n(), i("i", {
            key: e.gameId,
            class: N(e.remake ? "r" : e.win ? "w" : "l"),
            title: oe(e)
          }, null, 10, Te))), 128))
        ], 8, Se)) : y("", !0)
      ]),
      c.games.length ? (n(), i("div", Le, [
        r("div", Ne, [
          (n(!0), i(k, null, C(Z.value, (e) => (n(), i("button", {
            key: e.id,
            type: "button",
            class: N({ on: _.value === e.id }),
            onClick: (d) => _.value = e.id
          }, [
            v(a(l(o)(e.label)), 1),
            e.id !== "all" ? (n(), i("small", Ue, a(e.n), 1)) : y("", !0)
          ], 10, Ee))), 128))
        ]),
        B.value.length > 1 || f.value ? (n(), i("div", Be, [
          (n(!0), i(k, null, C(B.value, (e) => (n(), i("button", {
            key: e,
            type: "button",
            class: N({ on: f.value === e }),
            title: l(A)(e, l(o)),
            "aria-label": l(A)(e, l(o)),
            "aria-pressed": f.value === e,
            onClick: (d) => f.value = f.value === e ? "" : e
          }, [
            b(we, { lane: e }, null, 8, ["lane"])
          ], 10, Oe))), 128))
        ])) : y("", !0),
        se.value ? (n(), i("button", {
          key: 1,
          type: "button",
          class: "iv-btn ghost sm iv-pf-clear",
          onClick: E
        }, [
          b(T, {
            name: "x",
            size: 13
          }),
          v(a(l(o)("Clear filters")), 1)
        ])) : y("", !0),
        z(r("select", {
          "onUpdate:modelValue": s[0] || (s[0] = (e) => g.value = e),
          class: "iv-select iv-pf-select",
          "aria-label": l(o)("Filter games by champion")
        }, [
          r("option", Ve, a(l(o)("All champions")), 1),
          (n(!0), i(k, null, C(te.value, (e) => (n(), i("option", {
            key: e.id,
            value: e.id
          }, a(l(I)(e.id)) + " (" + a(e.n) + ")", 9, ze))), 128))
        ], 8, Re), [
          [
            x,
            g.value,
            void 0,
            { number: !0 }
          ]
        ]),
        z(r("select", {
          "onUpdate:modelValue": s[1] || (s[1] = (e) => M.value = e),
          class: "iv-select iv-pf-select iv-pf-order",
          "aria-label": l(o)("Sort games")
        }, [
          r("option", De, a(l(o)("By date")), 1),
          r("option", Fe, a(l(o)("By champion")), 1)
        ], 8, xe), [
          [x, M.value]
        ])
      ])) : y("", !0),
      c.status === "loading" ? (n(), i("div", Ae, [
        s[4] || (s[4] = r("span", { class: "iv-skel iv-pf-skel-day" }, null, -1)),
        b(be, { count: 7 })
      ])) : c.status === "error" ? (n(), i("div", Pe, [
        c.private ? (n(), i("p", Ke, [
          b(T, {
            name: "eye",
            size: 15
          }),
          v(a(l(o)("This player's match history is private.")), 1)
        ])) : (n(), i(k, { key: 1 }, [
          r("p", Qe, [
            b(T, {
              name: "x",
              size: 15
            }),
            v(a(c.error || l(o)("Something went wrong")), 1)
          ]),
          r("button", {
            type: "button",
            class: "iv-btn sm",
            onClick: s[2] || (s[2] = (e) => K("retry"))
          }, [
            b(T, {
              name: "refresh",
              size: 13
            }),
            v(a(l(o)("Try again")), 1)
          ])
        ], 64))
      ])) : c.games.length ? $.value.length ? (n(!0), i(k, { key: 5 }, C(le.value, (e) => (n(), i("section", {
        key: e.key,
        class: "iv-pf-day"
      }, [
        r("h3", je, [
          v(a(e.label) + " ", 1),
          r("span", null, [
            v(a(l(o)("{w}W {l}L", { w: e.wins, l: e.losses })), 1),
            e.lp !== null ? (n(), i(k, { key: 0 }, [
              v(" · " + a(l(X)(e.lp)) + " " + a(l(o)("LP")), 1)
            ], 64)) : y("", !0)
          ])
        ]),
        r("ul", Xe, [
          (n(!0), i(k, null, C(e.games, (d) => (n(), i("li", {
            key: d.gameId,
            class: N(["iv-pf-match", { open: q.value === d.gameId }]),
            "data-game": d.gameId
          }, [
            b(ke, {
              game: d,
              score: c.scores.get(d.gameId) ?? null,
              lp: c.lp.get(d.gameId) ?? null,
              open: q.value === d.gameId,
              puuid: c.puuid,
              onToggle: (m) => ae(d.gameId)
            }, null, 8, ["game", "score", "lp", "open", "puuid", "onToggle"]),
            q.value === d.gameId ? de(t.$slots, "detail", { game: d }, void 0, void 0, 0) : y("", !0)
          ], 10, Ye))), 128))
        ])
      ]))), 128)) : (n(), i("div", Je, [
        r("p", null, a(l(o)("No games match these filters in the {n} loaded.", { n: c.games.length })), 1),
        r("button", {
          type: "button",
          class: "iv-btn sm",
          onClick: E
        }, a(l(o)("Clear filters")), 1)
      ])) : (n(), i("div", We, [
        c.private ? (n(), i("p", Ge, [
          b(T, {
            name: "eye",
            size: 15
          }),
          v(a(l(o)("This player's match history is private.")), 1)
        ])) : (n(), i("p", He, a(l(o)("No games in this history yet.")), 1))
      ])),
      c.loadMore && c.status === "ready" && c.games.length ? (n(), me(Ie, {
        key: c.puuid,
        more: c.more,
        load: c.loadMore
      }, null, 8, ["more", "load"])) : y("", !0)
    ], 512));
  }
});
export {
  vt as default
};
