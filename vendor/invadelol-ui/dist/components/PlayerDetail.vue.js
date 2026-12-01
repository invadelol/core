import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
import { defineComponent as ue, computed as h, openBlock as a, createElementBlock as n, createElementVNode as l, toDisplayString as r, unref as s, Fragment as v, renderList as _, normalizeClass as k, createCommentVNode as p, createTextVNode as S, createVNode as G, normalizeStyle as x, createBlock as K } from "vue";
import { useInvadeUi as ce, useFormat as de, useNames as ve } from "../context.js";
import { hideBroken as m } from "../dom.js";
import { provideStatGroups as pe } from "../fit.js";
import { skillMatrix as me, skillPriority as _e, relation as J, laneLead as he, PINGS as U, SCORE_PARTS as be } from "../logic/detail.js";
import { positionName as ke } from "../logic/labels.js";
import ge from "./PerfDial.vue.js";
/* empty css              */
import ye from "./RankTag.vue.js";
/* empty css             */
import fe from "./RoleIcon.vue.js";
import X from "./StatLabel.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                   */
const we = { class: "iv-pd" }, Ie = { class: "iv-pd-grid" }, Se = { class: "iv-pd-col" }, Ne = { class: "iv-label" }, De = { class: "iv-pd-items" }, Ce = ["src", "alt", "title"], Ee = { class: "iv-pd-kit" }, je = { class: "iv-label" }, $e = { class: "iv-pd-spells" }, xe = ["src", "alt", "title"], Pe = { key: 0 }, Te = { class: "iv-label" }, Ge = { class: "iv-pd-prio" }, Me = { key: 0 }, Ve = {
  key: 0,
  class: "iv-pd-block"
}, Be = { class: "iv-label" }, Oe = { class: "iv-pd-skills" }, ze = {
  key: 1,
  class: "iv-pd-block iv-pd-runes"
}, Le = { class: "iv-pd-tree" }, Re = ["src"], We = { class: "iv-pd-rune key" }, Ae = ["src"], Fe = ["src"], Ke = { key: 0 }, Je = { class: "iv-pd-tree" }, Ue = ["src"], Xe = ["src"], qe = {
  key: 0,
  class: "iv-pd-shards"
}, He = ["src", "alt", "title"], Qe = { class: "iv-pd-col" }, Ye = {
  key: 0,
  class: "iv-pd-score"
}, Ze = { key: 0 }, el = {
  key: 1,
  class: "iv-pd-parts"
}, ll = { class: "iv-pd-meter" }, sl = ["title"], tl = {
  key: 2,
  class: "iv-pd-block iv-pd-rank"
}, al = { class: "iv-label" }, ol = { class: "iv-label" }, nl = { class: "iv-pd-stats" }, il = {
  key: 0,
  class: "iv-pd-meter"
}, rl = {
  key: 0,
  class: "iv-pd-col"
}, ul = { key: 0 }, cl = { class: "iv-label" }, dl = { class: "iv-pd-vs" }, vl = { class: "iv-pd-who" }, pl = ["src"], ml = ["title"], _l = { class: "iv-brk-vs" }, hl = { class: "iv-pd-who right" }, bl = ["title"], kl = ["src"], gl = { class: "iv-brk-rows" }, yl = { class: "iv-brk-row-label" }, fl = { class: "iv-brk-split" }, wl = { class: "iv-pd-after" }, Il = {
  key: 0,
  class: "iv-pd-block iv-pd-rule"
}, Sl = { class: "iv-label" }, Nl = { class: "iv-pd-check" }, Dl = { class: "iv-label" }, Cl = {
  key: 0,
  class: "iv-pd-stats"
}, El = { class: "iv-pd-meter" }, jl = {
  key: 1,
  class: "iv-pf-note"
}, Kl = /* @__PURE__ */ ue({
  __name: "PlayerDetail",
  props: {
    detail: {},
    player: {},
    me: {}
  },
  setup(M) {
    const g = M, { t: i } = ce(), { compact: b, num: y, ordinal: q, score100: H, signedGold: V } = de(), { champIcon: B, champName: P, itemIcon: Q, itemName: O, runeIcon: E, runeName: C, spellIcon: Y, spellName: z, styleIcon: L, styleName: R } = ve();
    pe();
    const c = h(() => g.player), f = h(() => g.detail.players.find((o) => o.participantId === c.value.opponent)), Z = h(() => Math.max(g.detail.duration / 60, 1)), ee = h(() => c.value.badges.includes("mvp") ? "mvp" : c.value.badges.includes("ace") ? "ace" : ""), le = h(() => me(c.value.skills)), W = h(() => _e(c.value.skills)), w = h(() => {
      const [o, t] = c.value.styles, [e, ...u] = c.value.perks.filter(Boolean);
      return { primary: o, keystone: e, minor: u.slice(0, 3), secondary: t, picks: u.slice(3) };
    }), se = (o) => Math.max(1, ...g.detail.players.map(o)), I = (o) => o(c.value) / se(o) * 100, te = h(() => {
      const o = c.value;
      return [
        {
          title: i("Combat"),
          icon: "damage",
          rows: [
            { label: i("Damage to champions"), value: b(o.damage), bar: I((t) => t.damage) },
            { label: i("Damage taken"), value: b(o.damageTaken), bar: I((t) => t.damageTaken) },
            { label: i("Physical"), value: b(o.physical), dot: 1 },
            { label: i("Magic"), value: b(o.magic), dot: 2 },
            { label: i("True"), value: b(o.trueDamage), dot: 3 }
          ]
        },
        {
          title: i("Vision & objectives"),
          icon: "vision",
          rows: [
            { label: i("Vision score"), value: y(o.vision), bar: I((t) => t.vision) },
            { label: i("Wards placed"), value: y(o.wardsPlaced), bar: I((t) => t.wardsPlaced) },
            { label: i("Wards destroyed"), value: y(o.wardsKilled), bar: I((t) => t.wardsKilled) },
            { label: i("Control wards"), value: y(o.controlWards), bar: I((t) => t.controlWards) },
            { label: i("Objective damage"), value: b(o.objectiveDamage), bar: I((t) => t.objectiveDamage) },
            { label: i("Turret damage"), value: b(o.turretDamage), bar: I((t) => t.turretDamage) }
          ]
        },
        {
          title: i("Economy"),
          icon: "gold",
          rows: [
            { label: i("Gold"), value: b(o.gold), bar: I((t) => t.gold) },
            { label: i("Gold per minute"), value: y(o.gold / Z.value) },
            { label: i("CS"), value: y(o.cs), bar: I((t) => t.cs) },
            { label: i("CS per minute"), value: y(o.csMin, 1) },
            { label: i("Lane minions"), value: y(o.cs - o.jungleCs) },
            { label: i("Jungle monsters"), value: y(o.jungleCs) }
          ]
        }
      ];
    }), ae = h(() => {
      const o = c.value, t = f.value;
      if (!t) return [];
      const e = (d, N, $, F, re) => ({
        label: d,
        icon: re,
        mine: F(N),
        theirs: F($),
        lead: Math.sign(N - $),
        share: N + $ > 0 ? N / (N + $) * 100 : 50
      }), u = (d) => y(d);
      return [
        e(i("Damage"), o.damage, t.damage, b, "damage"),
        e(i("Taken"), o.damageTaken, t.damageTaken, b, "taken"),
        e(i("Gold"), o.gold, t.gold, b, "gold"),
        e(i("CS"), o.cs, t.cs, u, "cs"),
        e(i("Vision"), o.vision, t.vision, u, "vision"),
        e(i("Objectives"), o.objectiveDamage, t.objectiveDamage, b)
      ];
    }), oe = h(() => f.value ? J(f.value.teamId, g.me) : "enemy"), ne = h(() => g.me && c.value.participantId === g.me.participantId ? "self" : J(c.value.teamId, g.me)), A = h(() => {
      const o = g.detail.timeline, t = f.value;
      if (!o || !t) return [];
      const e = g.detail.players.indexOf(c.value), u = g.detail.players.indexOf(t);
      return [10, 15].flatMap((d) => he(o, e, u, d) ?? []);
    }), T = (o) => o > 0 ? "iv-up" : o < 0 ? "iv-down" : "", ie = (o) => `${o > 0 ? "+" : ""}${y(o)}`, D = h(() => {
      const o = c.value.pings;
      if (!o) return null;
      const t = Object.keys(U).filter((u) => o[u] > 0).map((u) => ({ label: i(U[u]), n: o[u] }));
      return { total: t.reduce((u, d) => u + d.n, 0), rows: t.sort((u, d) => d.n - u.n) };
    }), j = (o) => o.gameName || P(o.championId);
    return (o, t) => (a(), n("div", we, [
      l("div", Ie, [
        l("section", Se, [
          l("h4", Ne, r(s(i)("Build")), 1),
          l("span", De, [
            (a(!0), n(v, null, _(c.value.items, (e, u) => (a(), n(v, { key: u }, [
              e ? (a(), n("img", {
                key: 0,
                src: s(Q)(e),
                alt: s(O)(e),
                title: s(O)(e),
                class: k({ trinket: u === 6 }),
                onError: t[0] || (t[0] = //@ts-ignore
                (...d) => s(m) && s(m)(...d))
              }, null, 42, Ce)) : (a(), n("i", {
                key: 1,
                class: k({ trinket: u === 6 })
              }, null, 2))
            ], 64))), 128))
          ]),
          l("div", Ee, [
            l("div", null, [
              l("h4", je, r(s(i)("Spells")), 1),
              l("span", $e, [
                (a(!0), n(v, null, _(c.value.spells, (e, u) => (a(), n("img", {
                  key: u,
                  src: s(Y)(e),
                  alt: s(z)(e),
                  title: s(z)(e),
                  onError: t[1] || (t[1] = //@ts-ignore
                  (...d) => s(m) && s(m)(...d))
                }, null, 40, xe))), 128))
              ])
            ]),
            W.value.length ? (a(), n("div", Pe, [
              l("h4", Te, r(s(i)("Skill priority")), 1),
              l("span", Ge, [
                (a(!0), n(v, null, _(W.value, (e, u) => (a(), n(v, { key: e }, [
                  u ? (a(), n("i", Me, "›")) : p("", !0),
                  l("b", null, r(e), 1)
                ], 64))), 128))
              ])
            ])) : p("", !0)
          ]),
          c.value.skills.length ? (a(), n("div", Ve, [
            l("h4", Be, r(s(i)("Skill order")), 1),
            l("div", Oe, [
              (a(!0), n(v, null, _(le.value, (e, u) => (a(), n("div", {
                key: u,
                class: "iv-pd-skill-row"
              }, [
                l("span", null, r(u), 1),
                (a(!0), n(v, null, _(e, (d, N) => (a(), n("i", {
                  key: N,
                  class: k({ on: d, r: u === "R" })
                }, r(d), 3))), 128))
              ]))), 128))
            ])
          ])) : p("", !0),
          w.value.keystone ? (a(), n("div", ze, [
            l("div", null, [
              l("h4", Le, [
                l("img", {
                  src: s(L)(w.value.primary),
                  alt: "",
                  onError: t[2] || (t[2] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, Re),
                S(r(s(R)(w.value.primary)), 1)
              ]),
              l("p", We, [
                l("img", {
                  src: s(E)(w.value.keystone),
                  alt: "",
                  onError: t[3] || (t[3] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, Ae),
                S(r(s(C)(w.value.keystone)), 1)
              ]),
              (a(!0), n(v, null, _(w.value.minor, (e) => (a(), n("p", {
                key: e,
                class: "iv-pd-rune"
              }, [
                l("img", {
                  src: s(E)(e),
                  alt: "",
                  onError: t[4] || (t[4] = //@ts-ignore
                  (...u) => s(m) && s(m)(...u))
                }, null, 40, Fe),
                S(r(s(C)(e)), 1)
              ]))), 128))
            ]),
            w.value.secondary ? (a(), n("div", Ke, [
              l("h4", Je, [
                l("img", {
                  src: s(L)(w.value.secondary),
                  alt: "",
                  onError: t[5] || (t[5] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, Ue),
                S(r(s(R)(w.value.secondary)), 1)
              ]),
              (a(!0), n(v, null, _(w.value.picks, (e) => (a(), n("p", {
                key: e,
                class: "iv-pd-rune"
              }, [
                l("img", {
                  src: s(E)(e),
                  alt: "",
                  onError: t[6] || (t[6] = //@ts-ignore
                  (...u) => s(m) && s(m)(...u))
                }, null, 40, Xe),
                S(r(s(C)(e)), 1)
              ]))), 128)),
              c.value.shards ? (a(), n("p", qe, [
                (a(!0), n(v, null, _(c.value.shards, (e, u) => (a(), n("img", {
                  key: u,
                  src: s(E)(e),
                  alt: s(C)(e),
                  title: s(C)(e),
                  onError: t[7] || (t[7] = //@ts-ignore
                  (...d) => s(m) && s(m)(...d))
                }, null, 40, He))), 128))
              ])) : p("", !0)
            ])) : p("", !0)
          ])) : p("", !0)
        ]),
        l("section", Qe, [
          c.value.score !== null ? (a(), n("div", Ye, [
            G(ge, {
              score: s(H)(c.value.score),
              rank: c.value.rank,
              tag: ee.value
            }, null, 8, ["score", "rank", "tag"]),
            l("span", null, [
              l("b", null, r(s(i)("Score")), 1),
              c.value.rank ? (a(), n("small", Ze, r(s(i)("{place} of {n} in this game", { place: s(q)(c.value.rank), n: M.detail.players.length })), 1)) : p("", !0)
            ])
          ])) : p("", !0),
          c.value.parts.length ? (a(), n("ul", el, [
            (a(!0), n(v, null, _(c.value.parts, (e) => (a(), n("li", {
              key: e.key
            }, [
              l("span", null, r(s(i)(s(be)[e.key])), 1),
              l("i", ll, [
                l("em", {
                  style: x({ width: `${e.value}%` })
                }, null, 4)
              ]),
              l("b", null, r(e.value), 1),
              l("small", {
                title: s(i)("{n}% of the score for this role", { n: e.weight })
              }, "×" + r(e.weight) + "%", 9, sl)
            ]))), 128))
          ])) : p("", !0),
          c.value.solo ? (a(), n("div", tl, [
            l("h4", al, r(s(i)("Ranked Solo/Duo")), 1),
            l("p", null, [
              G(ye, {
                rank: c.value.solo,
                size: 16
              }, null, 8, ["rank"]),
              l("small", null, r(c.value.solo.at === "game" ? s(i)("Around the time of this game") : s(i)("Now, not from the time of this game")), 1)
            ])
          ])) : p("", !0),
          (a(!0), n(v, null, _(te.value, (e) => (a(), n("div", {
            key: e.title,
            class: "iv-pd-block"
          }, [
            l("h4", ol, [
              G(X, {
                stat: e.icon,
                label: e.title,
                size: 13
              }, null, 8, ["stat", "label"])
            ]),
            l("ul", nl, [
              (a(!0), n(v, null, _(e.rows, (u) => (a(), n("li", {
                key: u.label
              }, [
                l("span", null, [
                  u.dot ? (a(), n("i", {
                    key: 0,
                    class: k(["iv-pd-dot", `d${u.dot}`])
                  }, null, 2)) : p("", !0),
                  S(r(u.label), 1)
                ]),
                l("b", null, r(u.value), 1),
                u.bar !== void 0 ? (a(), n("i", il, [
                  l("em", {
                    style: x({ width: `${u.bar}%` })
                  }, null, 4)
                ])) : p("", !0)
              ]))), 128))
            ])
          ]))), 128))
        ]),
        f.value || D.value ? (a(), n("section", rl, [
          f.value ? (a(), n("div", ul, [
            l("h4", cl, r(s(i)("Lane matchup")), 1),
            l("header", dl, [
              l("span", vl, [
                l("img", {
                  src: s(B)(c.value.championId),
                  alt: ""
                }, null, 8, pl),
                l("span", null, [
                  l("b", {
                    title: j(c.value)
                  }, r(j(c.value)), 9, ml),
                  l("small", null, [
                    c.value.position ? (a(), K(fe, {
                      key: 0,
                      lane: c.value.position,
                      size: 11
                    }, null, 8, ["lane"])) : p("", !0),
                    S(r(c.value.position ? s(ke)(c.value.position, s(i)) : s(P)(c.value.championId)), 1)
                  ])
                ])
              ]),
              l("span", _l, r(s(i)("vs")), 1),
              l("span", hl, [
                l("span", null, [
                  l("b", {
                    title: j(f.value)
                  }, r(j(f.value)), 9, bl),
                  l("small", null, r(s(P)(f.value.championId)), 1)
                ]),
                l("img", {
                  src: s(B)(f.value.championId),
                  alt: ""
                }, null, 8, kl)
              ])
            ]),
            l("ul", gl, [
              (a(!0), n(v, null, _(ae.value, (e) => (a(), n("li", {
                key: e.label,
                class: "iv-brk-row",
                style: x({ "--a": `${e.share}%` })
              }, [
                l("span", {
                  class: k(["iv-brk-n", { win: e.lead > 0 }])
                }, r(e.mine), 3),
                l("span", yl, [
                  e.icon ? (a(), K(X, {
                    key: 0,
                    stat: e.icon,
                    label: e.label,
                    group: "duel"
                  }, null, 8, ["stat", "label"])) : (a(), n(v, { key: 1 }, [
                    S(r(e.label), 1)
                  ], 64))
                ]),
                l("span", {
                  class: k(["iv-brk-n right", { win: e.lead < 0 }])
                }, r(e.theirs), 3),
                l("span", fl, [
                  l("i", {
                    class: k(["a", [ne.value, { "iv-brk-ahead": e.lead > 0, "iv-brk-even": !e.lead }]])
                  }, null, 2),
                  l("i", {
                    class: k(["b", [oe.value, { "iv-brk-ahead": e.lead < 0, "iv-brk-even": !e.lead }]])
                  }, null, 2)
                ])
              ], 4))), 128))
            ])
          ])) : p("", !0),
          l("div", wl, [
            A.value.length ? (a(), n("div", Il, [
              l("h4", Sl, r(s(i)("Lane checkpoints")), 1),
              l("div", Nl, [
                l("span", null, r(s(i)("At")), 1),
                l("span", null, r(s(i)("Gold")), 1),
                l("span", null, r(s(i)("CS")), 1),
                l("span", null, r(s(i)("XP")), 1),
                (a(!0), n(v, null, _(A.value, (e) => (a(), n(v, {
                  key: e.minute
                }, [
                  l("b", null, r(s(i)("{n} min", { n: e.minute })), 1),
                  l("b", {
                    class: k(T(e.gold))
                  }, r(s(V)(e.gold)), 3),
                  l("b", {
                    class: k(T(e.cs))
                  }, r(ie(e.cs)), 3),
                  l("b", {
                    class: k(T(e.xp))
                  }, r(s(V)(e.xp)), 3)
                ], 64))), 128))
              ])
            ])) : p("", !0),
            D.value ? (a(), n("div", {
              key: 1,
              class: k(["iv-pd-block", { "iv-pd-rule": f.value }])
            }, [
              l("h4", Dl, r(s(i)("Pings")) + " · " + r(D.value.total), 1),
              D.value.rows.length ? (a(), n("ul", Cl, [
                (a(!0), n(v, null, _(D.value.rows, (e) => (a(), n("li", {
                  key: e.label
                }, [
                  l("span", null, r(e.label), 1),
                  l("b", null, r(e.n), 1),
                  l("i", El, [
                    l("em", {
                      style: x({ width: `${e.n / D.value.total * 100}%` })
                    }, null, 4)
                  ])
                ]))), 128))
              ])) : (a(), n("p", jl, r(s(i)("No pings this game.")), 1))
            ], 2)) : p("", !0)
          ])
        ])) : p("", !0)
      ])
    ]));
  }
});
export {
  Kl as default
};
