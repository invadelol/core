import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
import { defineComponent as ue, computed as h, openBlock as a, createElementBlock as n, createElementVNode as l, toDisplayString as r, unref as s, Fragment as v, renderList as _, normalizeClass as b, createCommentVNode as p, createTextVNode as S, createVNode as G, normalizeStyle as x, createBlock as K } from "vue";
import { useInvadeUi as ce, useFormat as de, useNames as ve } from "../context.js";
import { hideBroken as m } from "../dom.js";
import { packItems as pe, junglePet as me } from "../logic/shop.js";
import { provideStatGroups as _e } from "../fit.js";
import { skillMatrix as he, skillPriority as ke, relation as J, laneLead as be, PINGS as U, SCORE_PARTS as ge } from "../logic/detail.js";
import { positionName as ye } from "../logic/labels.js";
import fe from "./PerfDial.vue.js";
/* empty css              */
import we from "./RankTag.vue.js";
/* empty css             */
import Ie from "./RoleIcon.vue.js";
import X from "./StatLabel.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                   */
const Se = { class: "iv-pd" }, Ne = { class: "iv-pd-grid" }, De = { class: "iv-pd-col" }, je = { class: "iv-label" }, Ce = { class: "iv-pd-items" }, Ee = ["src", "alt", "title"], $e = { class: "iv-pd-kit" }, xe = { class: "iv-label" }, Pe = { class: "iv-pd-spells" }, Te = ["src", "alt", "title"], Ge = { key: 0 }, Me = { class: "iv-label" }, Ve = { class: "iv-pd-prio" }, Be = { key: 0 }, Oe = {
  key: 0,
  class: "iv-pd-block"
}, ze = { class: "iv-label" }, Le = { class: "iv-pd-skills" }, Re = {
  key: 1,
  class: "iv-pd-block iv-pd-runes"
}, We = { class: "iv-pd-tree" }, Ae = ["src"], Fe = { class: "iv-pd-rune key" }, Ke = ["src"], Je = ["src"], Ue = { key: 0 }, Xe = { class: "iv-pd-tree" }, qe = ["src"], He = ["src"], Qe = {
  key: 0,
  class: "iv-pd-shards"
}, Ye = ["src", "alt", "title"], Ze = { class: "iv-pd-col" }, el = {
  key: 0,
  class: "iv-pd-score"
}, ll = { key: 0 }, sl = {
  key: 1,
  class: "iv-pd-parts"
}, tl = { class: "iv-pd-meter" }, al = ["title"], ol = {
  key: 2,
  class: "iv-pd-block iv-pd-rank"
}, nl = { class: "iv-label" }, il = { class: "iv-label" }, rl = { class: "iv-pd-stats" }, ul = {
  key: 0,
  class: "iv-pd-meter"
}, cl = {
  key: 0,
  class: "iv-pd-col"
}, dl = { key: 0 }, vl = { class: "iv-label" }, pl = { class: "iv-pd-vs" }, ml = { class: "iv-pd-who" }, _l = ["src"], hl = ["title"], kl = { class: "iv-brk-vs" }, bl = { class: "iv-pd-who right" }, gl = ["title"], yl = ["src"], fl = { class: "iv-brk-rows" }, wl = { class: "iv-brk-row-label" }, Il = { class: "iv-brk-split" }, Sl = { class: "iv-pd-after" }, Nl = {
  key: 0,
  class: "iv-pd-block iv-pd-rule"
}, Dl = { class: "iv-label" }, jl = { class: "iv-pd-check" }, Cl = { class: "iv-label" }, El = {
  key: 0,
  class: "iv-pd-stats"
}, $l = { class: "iv-pd-meter" }, xl = {
  key: 1,
  class: "iv-pf-note"
}, Xl = /* @__PURE__ */ ue({
  __name: "PlayerDetail",
  props: {
    detail: {},
    player: {},
    me: {}
  },
  setup(M) {
    const g = M, { t: i } = ce(), { compact: k, num: y, ordinal: q, score100: H, signedGold: V } = de(), { champIcon: B, champName: P, itemIcon: Q, itemName: O, runeIcon: C, runeName: j, spellIcon: Y, spellName: z, styleIcon: L, styleName: R } = ve();
    _e();
    const c = h(() => g.player), f = h(() => g.detail.players.find((o) => o.participantId === c.value.opponent)), Z = h(() => Math.max(g.detail.duration / 60, 1)), ee = h(() => c.value.badges.includes("mvp") ? "mvp" : c.value.badges.includes("ace") ? "ace" : ""), le = h(() => he(c.value.skills)), W = h(() => ke(c.value.skills)), w = h(() => {
      const [o, t] = c.value.styles, [e, ...u] = c.value.perks.filter(Boolean);
      return { primary: o, keystone: e, minor: u.slice(0, 3), secondary: t, picks: u.slice(3) };
    }), se = (o) => Math.max(1, ...g.detail.players.map(o)), I = (o) => o(c.value) / se(o) * 100, te = h(() => {
      const o = c.value;
      return [
        {
          title: i("Combat"),
          icon: "damage",
          rows: [
            { label: i("Damage to champions"), value: k(o.damage), bar: I((t) => t.damage) },
            { label: i("Damage taken"), value: k(o.damageTaken), bar: I((t) => t.damageTaken) },
            { label: i("Physical"), value: k(o.physical), dot: 1 },
            { label: i("Magic"), value: k(o.magic), dot: 2 },
            { label: i("True"), value: k(o.trueDamage), dot: 3 }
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
            { label: i("Objective damage"), value: k(o.objectiveDamage), bar: I((t) => t.objectiveDamage) },
            { label: i("Turret damage"), value: k(o.turretDamage), bar: I((t) => t.turretDamage) }
          ]
        },
        {
          title: i("Economy"),
          icon: "gold",
          rows: [
            { label: i("Gold"), value: k(o.gold), bar: I((t) => t.gold) },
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
        e(i("Damage"), o.damage, t.damage, k, "damage"),
        e(i("Taken"), o.damageTaken, t.damageTaken, k, "taken"),
        e(i("Gold"), o.gold, t.gold, k, "gold"),
        e(i("CS"), o.cs, t.cs, u, "cs"),
        e(i("Vision"), o.vision, t.vision, u, "vision"),
        e(i("Objectives"), o.objectiveDamage, t.objectiveDamage, k)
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
    return (o, t) => (a(), n("div", Se, [
      l("div", Ne, [
        l("section", De, [
          l("h4", je, r(s(i)("Build")), 1),
          l("span", Ce, [
            (a(!0), n(v, null, _(s(pe)(c.value.items), (e, u) => (a(), n(v, { key: u }, [
              e ? (a(), n("img", {
                key: 0,
                src: s(Q)(e),
                alt: s(O)(e),
                title: s(O)(e),
                class: b({ trinket: u === 6 }),
                onError: t[0] || (t[0] = //@ts-ignore
                (...d) => s(m) && s(m)(...d))
              }, null, 42, Ee)) : (a(), n("i", {
                key: 1,
                class: b({ trinket: u === 6 })
              }, null, 2))
            ], 64))), 128))
          ]),
          l("div", $e, [
            l("div", null, [
              l("h4", xe, r(s(i)("Spells")), 1),
              l("span", Pe, [
                (a(!0), n(v, null, _(c.value.spells, (e, u) => (a(), n("img", {
                  key: u,
                  src: s(Y)(e, s(me)(c.value.purchases)),
                  alt: s(z)(e),
                  title: s(z)(e),
                  onError: t[1] || (t[1] = //@ts-ignore
                  (...d) => s(m) && s(m)(...d))
                }, null, 40, Te))), 128))
              ])
            ]),
            W.value.length ? (a(), n("div", Ge, [
              l("h4", Me, r(s(i)("Skill priority")), 1),
              l("span", Ve, [
                (a(!0), n(v, null, _(W.value, (e, u) => (a(), n(v, { key: e }, [
                  u ? (a(), n("i", Be, "›")) : p("", !0),
                  l("b", null, r(e), 1)
                ], 64))), 128))
              ])
            ])) : p("", !0)
          ]),
          c.value.skills.length ? (a(), n("div", Oe, [
            l("h4", ze, r(s(i)("Skill order")), 1),
            l("div", Le, [
              (a(!0), n(v, null, _(le.value, (e, u) => (a(), n("div", {
                key: u,
                class: "iv-pd-skill-row"
              }, [
                l("span", null, r(u), 1),
                (a(!0), n(v, null, _(e, (d, N) => (a(), n("i", {
                  key: N,
                  class: b({ on: d, r: u === "R" })
                }, r(d), 3))), 128))
              ]))), 128))
            ])
          ])) : p("", !0),
          w.value.keystone ? (a(), n("div", Re, [
            l("div", null, [
              l("h4", We, [
                l("img", {
                  src: s(L)(w.value.primary),
                  alt: "",
                  onError: t[2] || (t[2] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, Ae),
                S(r(s(R)(w.value.primary)), 1)
              ]),
              l("p", Fe, [
                l("img", {
                  src: s(C)(w.value.keystone),
                  alt: "",
                  onError: t[3] || (t[3] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, Ke),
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
                }, null, 40, Je),
                S(r(s(j)(e)), 1)
              ]))), 128))
            ]),
            w.value.secondary ? (a(), n("div", Ue, [
              l("h4", Xe, [
                l("img", {
                  src: s(L)(w.value.secondary),
                  alt: "",
                  onError: t[5] || (t[5] = //@ts-ignore
                  (...e) => s(m) && s(m)(...e))
                }, null, 40, qe),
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
                }, null, 40, He),
                S(r(s(j)(e)), 1)
              ]))), 128)),
              c.value.shards ? (a(), n("p", Qe, [
                (a(!0), n(v, null, _(c.value.shards, (e, u) => (a(), n("img", {
                  key: u,
                  src: s(C)(e),
                  alt: s(j)(e),
                  title: s(j)(e),
                  onError: t[7] || (t[7] = //@ts-ignore
                  (...d) => s(m) && s(m)(...d))
                }, null, 40, Ye))), 128))
              ])) : p("", !0)
            ])) : p("", !0)
          ])) : p("", !0)
        ]),
        l("section", Ze, [
          c.value.score !== null ? (a(), n("div", el, [
            G(fe, {
              score: s(H)(c.value.score),
              rank: c.value.rank,
              tag: ee.value
            }, null, 8, ["score", "rank", "tag"]),
            l("span", null, [
              l("b", null, r(s(i)("Score")), 1),
              c.value.rank ? (a(), n("small", ll, r(s(i)("{place} of {n} in this game", { place: s(q)(c.value.rank), n: M.detail.players.length })), 1)) : p("", !0)
            ])
          ])) : p("", !0),
          c.value.parts.length ? (a(), n("ul", sl, [
            (a(!0), n(v, null, _(c.value.parts, (e) => (a(), n("li", {
              key: e.key
            }, [
              l("span", null, r(s(i)(s(ge)[e.key])), 1),
              l("i", tl, [
                l("em", {
                  style: x({ width: `${e.value}%` })
                }, null, 4)
              ]),
              l("b", null, r(e.value), 1),
              l("small", {
                title: s(i)("{n}% of the score for this role", { n: e.weight })
              }, "×" + r(e.weight) + "%", 9, al)
            ]))), 128))
          ])) : p("", !0),
          c.value.solo ? (a(), n("div", ol, [
            l("h4", nl, r(s(i)("Ranked Solo/Duo")), 1),
            l("p", null, [
              G(we, {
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
            l("h4", il, [
              G(X, {
                stat: e.icon,
                label: e.title,
                size: 13
              }, null, 8, ["stat", "label"])
            ]),
            l("ul", rl, [
              (a(!0), n(v, null, _(e.rows, (u) => (a(), n("li", {
                key: u.label
              }, [
                l("span", null, [
                  u.dot ? (a(), n("i", {
                    key: 0,
                    class: b(["iv-pd-dot", `d${u.dot}`])
                  }, null, 2)) : p("", !0),
                  S(r(u.label), 1)
                ]),
                l("b", null, r(u.value), 1),
                u.bar !== void 0 ? (a(), n("i", ul, [
                  l("em", {
                    style: x({ width: `${u.bar}%` })
                  }, null, 4)
                ])) : p("", !0)
              ]))), 128))
            ])
          ]))), 128))
        ]),
        f.value || D.value ? (a(), n("section", cl, [
          f.value ? (a(), n("div", dl, [
            l("h4", vl, r(s(i)("Lane matchup")), 1),
            l("header", pl, [
              l("span", ml, [
                l("img", {
                  src: s(B)(c.value.championId),
                  alt: ""
                }, null, 8, _l),
                l("span", null, [
                  l("b", {
                    title: E(c.value)
                  }, r(E(c.value)), 9, hl),
                  l("small", null, [
                    c.value.position ? (a(), K(Ie, {
                      key: 0,
                      lane: c.value.position,
                      size: 11
                    }, null, 8, ["lane"])) : p("", !0),
                    S(r(c.value.position ? s(ye)(c.value.position, s(i)) : s(P)(c.value.championId)), 1)
                  ])
                ])
              ]),
              l("span", kl, r(s(i)("vs")), 1),
              l("span", bl, [
                l("span", null, [
                  l("b", {
                    title: E(f.value)
                  }, r(E(f.value)), 9, gl),
                  l("small", null, r(s(P)(f.value.championId)), 1)
                ]),
                l("img", {
                  src: s(B)(f.value.championId),
                  alt: ""
                }, null, 8, yl)
              ])
            ]),
            l("ul", fl, [
              (a(!0), n(v, null, _(ae.value, (e) => (a(), n("li", {
                key: e.label,
                class: "iv-brk-row",
                style: x({ "--a": `${e.share}%` })
              }, [
                l("span", {
                  class: b(["iv-brk-n", { win: e.lead > 0 }])
                }, r(e.mine), 3),
                l("span", wl, [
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
                  class: b(["iv-brk-n right", { win: e.lead < 0 }])
                }, r(e.theirs), 3),
                l("span", Il, [
                  l("i", {
                    class: b(["a", [ne.value, { "iv-brk-ahead": e.lead > 0, "iv-brk-even": !e.lead }]])
                  }, null, 2),
                  l("i", {
                    class: b(["b", [oe.value, { "iv-brk-ahead": e.lead < 0, "iv-brk-even": !e.lead }]])
                  }, null, 2)
                ])
              ], 4))), 128))
            ])
          ])) : p("", !0),
          l("div", Sl, [
            A.value.length ? (a(), n("div", Nl, [
              l("h4", Dl, r(s(i)("Lane checkpoints")), 1),
              l("div", jl, [
                l("span", null, r(s(i)("At")), 1),
                l("span", null, r(s(i)("Gold")), 1),
                l("span", null, r(s(i)("CS")), 1),
                l("span", null, r(s(i)("XP")), 1),
                (a(!0), n(v, null, _(A.value, (e) => (a(), n(v, {
                  key: e.minute
                }, [
                  l("b", null, r(s(i)("{n} min", { n: e.minute })), 1),
                  l("b", {
                    class: b(T(e.gold))
                  }, r(s(V)(e.gold)), 3),
                  l("b", {
                    class: b(T(e.cs))
                  }, r(ie(e.cs)), 3),
                  l("b", {
                    class: b(T(e.xp))
                  }, r(s(V)(e.xp)), 3)
                ], 64))), 128))
              ])
            ])) : p("", !0),
            D.value ? (a(), n("div", {
              key: 1,
              class: b(["iv-pd-block", { "iv-pd-rule": f.value }])
            }, [
              l("h4", Cl, r(s(i)("Pings")) + " · " + r(D.value.total), 1),
              D.value.rows.length ? (a(), n("ul", El, [
                (a(!0), n(v, null, _(D.value.rows, (e) => (a(), n("li", {
                  key: e.label
                }, [
                  l("span", null, r(e.label), 1),
                  l("b", null, r(e.n), 1),
                  l("i", $l, [
                    l("em", {
                      style: x({ width: `${e.n / D.value.total * 100}%` })
                    }, null, 4)
                  ])
                ]))), 128))
              ])) : (a(), n("p", xl, r(s(i)("No pings this game.")), 1))
            ], 2)) : p("", !0)
          ])
        ])) : p("", !0)
      ])
    ]));
  }
});
export {
  Xl as default
};
