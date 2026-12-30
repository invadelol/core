import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
import { defineComponent as ue, computed as h, openBlock as a, createElementBlock as n, createElementVNode as l, toDisplayString as r, unref as s, Fragment as v, renderList as _, normalizeClass as k, createCommentVNode as p, createTextVNode as S, createVNode as G, normalizeStyle as x, createBlock as K } from "vue";
import { useInvadeUi as ce, useFormat as de, useNames as ve } from "../context.js";
import { hideBroken as m } from "../dom.js";
import { junglePet as pe } from "../logic/shop.js";
import { provideStatGroups as me } from "../fit.js";
import { skillMatrix as _e, skillPriority as he, relation as J, laneLead as be, PINGS as U, SCORE_PARTS as ke } from "../logic/detail.js";
import { positionName as ge } from "../logic/labels.js";
import ye from "./PerfDial.vue.js";
/* empty css              */
import fe from "./RankTag.vue.js";
/* empty css             */
import we from "./RoleIcon.vue.js";
import X from "./StatLabel.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                   */
const Ie = { class: "iv-pd" }, Se = { class: "iv-pd-grid" }, Ne = { class: "iv-pd-col" }, De = { class: "iv-label" }, je = { class: "iv-pd-items" }, Ce = ["src", "alt", "title"], Ee = { class: "iv-pd-kit" }, $e = { class: "iv-label" }, xe = { class: "iv-pd-spells" }, Pe = ["src", "alt", "title"], Te = { key: 0 }, Ge = { class: "iv-label" }, Me = { class: "iv-pd-prio" }, Ve = { key: 0 }, Be = {
  key: 0,
  class: "iv-pd-block"
}, Oe = { class: "iv-label" }, ze = { class: "iv-pd-skills" }, Le = {
  key: 1,
  class: "iv-pd-block iv-pd-runes"
}, Re = { class: "iv-pd-tree" }, We = ["src"], Ae = { class: "iv-pd-rune key" }, Fe = ["src"], Ke = ["src"], Je = { key: 0 }, Ue = { class: "iv-pd-tree" }, Xe = ["src"], qe = ["src"], He = {
  key: 0,
  class: "iv-pd-shards"
}, Qe = ["src", "alt", "title"], Ye = { class: "iv-pd-col" }, Ze = {
  key: 0,
  class: "iv-pd-score"
}, el = { key: 0 }, ll = {
  key: 1,
  class: "iv-pd-parts"
}, sl = { class: "iv-pd-meter" }, tl = ["title"], al = {
  key: 2,
  class: "iv-pd-block iv-pd-rank"
}, ol = { class: "iv-label" }, nl = { class: "iv-label" }, il = { class: "iv-pd-stats" }, rl = {
  key: 0,
  class: "iv-pd-meter"
}, ul = {
  key: 0,
  class: "iv-pd-col"
}, cl = { key: 0 }, dl = { class: "iv-label" }, vl = { class: "iv-pd-vs" }, pl = { class: "iv-pd-who" }, ml = ["src"], _l = ["title"], hl = { class: "iv-brk-vs" }, bl = { class: "iv-pd-who right" }, kl = ["title"], gl = ["src"], yl = { class: "iv-brk-rows" }, fl = { class: "iv-brk-row-label" }, wl = { class: "iv-brk-split" }, Il = { class: "iv-pd-after" }, Sl = {
  key: 0,
  class: "iv-pd-block iv-pd-rule"
}, Nl = { class: "iv-label" }, Dl = { class: "iv-pd-check" }, jl = { class: "iv-label" }, Cl = {
  key: 0,
  class: "iv-pd-stats"
}, El = { class: "iv-pd-meter" }, $l = {
  key: 1,
  class: "iv-pf-note"
}, Ul = /* @__PURE__ */ ue({
  __name: "PlayerDetail",
  props: {
    detail: {},
    player: {},
    me: {}
  },
  setup(M) {
    const g = M, { t: i } = ce(), { compact: b, num: y, ordinal: q, score100: H, signedGold: V } = de(), { champIcon: B, champName: P, itemIcon: Q, itemName: O, runeIcon: C, runeName: j, spellIcon: Y, spellName: z, styleIcon: L, styleName: R } = ve();
    me();
    const c = h(() => g.player), f = h(() => g.detail.players.find((o) => o.participantId === c.value.opponent)), Z = h(() => Math.max(g.detail.duration / 60, 1)), ee = h(() => c.value.badges.includes("mvp") ? "mvp" : c.value.badges.includes("ace") ? "ace" : ""), le = h(() => _e(c.value.skills)), W = h(() => he(c.value.skills)), w = h(() => {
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
      return [10, 15].flatMap((d) => be(o, e, u, d) ?? []);
    }), T = (o) => o > 0 ? "iv-up" : o < 0 ? "iv-down" : "", ie = (o) => `${o > 0 ? "+" : ""}${y(o)}`, D = h(() => {
      const o = c.value.pings;
      if (!o) return null;
      const t = Object.keys(U).filter((u) => o[u] > 0).map((u) => ({ label: i(U[u]), n: o[u] }));
      return { total: t.reduce((u, d) => u + d.n, 0), rows: t.sort((u, d) => d.n - u.n) };
    }), E = (o) => o.gameName || P(o.championId);
    return (o, t) => (a(), n("div", Ie, [
      l("div", Se, [
        l("section", Ne, [
          l("h4", De, r(s(i)("Build")), 1),
          l("span", je, [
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
              l("h4", $e, r(s(i)("Spells")), 1),
              l("span", xe, [
                (a(!0), n(v, null, _(c.value.spells, (e, u) => (a(), n("img", {
                  key: u,
                  src: s(Y)(e, s(pe)(c.value.purchases)),
                  alt: s(z)(e),
                  title: s(z)(e),
                  onError: t[1] || (t[1] = //@ts-ignore
                  (...d) => s(m) && s(m)(...d))
                }, null, 40, Pe))), 128))
              ])
            ]),
            W.value.length ? (a(), n("div", Te, [
              l("h4", Ge, r(s(i)("Skill priority")), 1),
              l("span", Me, [
                (a(!0), n(v, null, _(W.value, (e, u) => (a(), n(v, { key: e }, [
                  u ? (a(), n("i", Ve, "›")) : p("", !0),
                  l("b", null, r(e), 1)
                ], 64))), 128))
              ])
            ])) : p("", !0)
          ]),
          c.value.skills.length ? (a(), n("div", Be, [
            l("h4", Oe, r(s(i)("Skill order")), 1),
            l("div", ze, [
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
          w.value.keystone ? (a(), n("div", Le, [
            l("div", null, [
              l("h4", Re, [
                l("img", {
                  src: s(L)(w.value.primary),
                  alt: "",
                  onError: t[2] || (t[2] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, We),
                S(r(s(R)(w.value.primary)), 1)
              ]),
              l("p", Ae, [
                l("img", {
                  src: s(C)(w.value.keystone),
                  alt: "",
                  onError: t[3] || (t[3] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, Fe),
                S(r(s(j)(w.value.keystone)), 1)
              ]),
              (a(!0), n(v, null, _(w.value.minor, (e) => (a(), n("p", {
                key: e,
                class: "iv-pd-rune"
              }, [
                l("img", {
                  src: s(C)(e),
                  alt: "",
                  onError: t[4] || (t[4] = //@ts-ignore
                  (...u) => s(m) && s(m)(...u))
                }, null, 40, Ke),
                S(r(s(j)(e)), 1)
              ]))), 128))
            ]),
            w.value.secondary ? (a(), n("div", Je, [
              l("h4", Ue, [
                l("img", {
                  src: s(L)(w.value.secondary),
                  alt: "",
                  onError: t[5] || (t[5] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, Xe),
                S(r(s(R)(w.value.secondary)), 1)
              ]),
              (a(!0), n(v, null, _(w.value.picks, (e) => (a(), n("p", {
                key: e,
                class: "iv-pd-rune"
              }, [
                l("img", {
                  src: s(C)(e),
                  alt: "",
                  onError: t[6] || (t[6] = //@ts-ignore
                  (...u) => s(m) && s(m)(...u))
                }, null, 40, qe),
                S(r(s(j)(e)), 1)
              ]))), 128)),
              c.value.shards ? (a(), n("p", He, [
                (a(!0), n(v, null, _(c.value.shards, (e, u) => (a(), n("img", {
                  key: u,
                  src: s(C)(e),
                  alt: s(j)(e),
                  title: s(j)(e),
                  onError: t[7] || (t[7] = //@ts-ignore
                  (...d) => s(m) && s(m)(...d))
                }, null, 40, Qe))), 128))
              ])) : p("", !0)
            ])) : p("", !0)
          ])) : p("", !0)
        ]),
        l("section", Ye, [
          c.value.score !== null ? (a(), n("div", Ze, [
            G(ye, {
              score: s(H)(c.value.score),
              rank: c.value.rank,
              tag: ee.value
            }, null, 8, ["score", "rank", "tag"]),
            l("span", null, [
              l("b", null, r(s(i)("Score")), 1),
              c.value.rank ? (a(), n("small", el, r(s(i)("{place} of {n} in this game", { place: s(q)(c.value.rank), n: M.detail.players.length })), 1)) : p("", !0)
            ])
          ])) : p("", !0),
          c.value.parts.length ? (a(), n("ul", ll, [
            (a(!0), n(v, null, _(c.value.parts, (e) => (a(), n("li", {
              key: e.key
            }, [
              l("span", null, r(s(i)(s(ke)[e.key])), 1),
              l("i", sl, [
                l("em", {
                  style: x({ width: `${e.value}%` })
                }, null, 4)
              ]),
              l("b", null, r(e.value), 1),
              l("small", {
                title: s(i)("{n}% of the score for this role", { n: e.weight })
              }, "×" + r(e.weight) + "%", 9, tl)
            ]))), 128))
          ])) : p("", !0),
          c.value.solo ? (a(), n("div", al, [
            l("h4", ol, r(s(i)("Ranked Solo/Duo")), 1),
            l("p", null, [
              G(fe, {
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
            l("h4", nl, [
              G(X, {
                stat: e.icon,
                label: e.title,
                size: 13
              }, null, 8, ["stat", "label"])
            ]),
            l("ul", il, [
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
                u.bar !== void 0 ? (a(), n("i", rl, [
                  l("em", {
                    style: x({ width: `${u.bar}%` })
                  }, null, 4)
                ])) : p("", !0)
              ]))), 128))
            ])
          ]))), 128))
        ]),
        f.value || D.value ? (a(), n("section", ul, [
          f.value ? (a(), n("div", cl, [
            l("h4", dl, r(s(i)("Lane matchup")), 1),
            l("header", vl, [
              l("span", pl, [
                l("img", {
                  src: s(B)(c.value.championId),
                  alt: ""
                }, null, 8, ml),
                l("span", null, [
                  l("b", {
                    title: E(c.value)
                  }, r(E(c.value)), 9, _l),
                  l("small", null, [
                    c.value.position ? (a(), K(we, {
                      key: 0,
                      lane: c.value.position,
                      size: 11
                    }, null, 8, ["lane"])) : p("", !0),
                    S(r(c.value.position ? s(ge)(c.value.position, s(i)) : s(P)(c.value.championId)), 1)
                  ])
                ])
              ]),
              l("span", hl, r(s(i)("vs")), 1),
              l("span", bl, [
                l("span", null, [
                  l("b", {
                    title: E(f.value)
                  }, r(E(f.value)), 9, kl),
                  l("small", null, r(s(P)(f.value.championId)), 1)
                ]),
                l("img", {
                  src: s(B)(f.value.championId),
                  alt: ""
                }, null, 8, gl)
              ])
            ]),
            l("ul", yl, [
              (a(!0), n(v, null, _(ae.value, (e) => (a(), n("li", {
                key: e.label,
                class: "iv-brk-row",
                style: x({ "--a": `${e.share}%` })
              }, [
                l("span", {
                  class: k(["iv-brk-n", { win: e.lead > 0 }])
                }, r(e.mine), 3),
                l("span", fl, [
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
                l("span", wl, [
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
          l("div", Il, [
            A.value.length ? (a(), n("div", Sl, [
              l("h4", Nl, r(s(i)("Lane checkpoints")), 1),
              l("div", Dl, [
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
              l("h4", jl, r(s(i)("Pings")) + " · " + r(D.value.total), 1),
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
              ])) : (a(), n("p", $l, r(s(i)("No pings this game.")), 1))
            ], 2)) : p("", !0)
          ])
        ])) : p("", !0)
      ])
    ]));
  }
});
export {
  Ul as default
};
