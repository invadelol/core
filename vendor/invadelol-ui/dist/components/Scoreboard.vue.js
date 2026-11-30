import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
import { defineComponent as bs, computed as p, shallowRef as _s, watch as hs, useId as vs, openBlock as i, createElementBlock as n, createElementVNode as l, toDisplayString as o, unref as t, createVNode as u, Fragment as b, renderList as y, normalizeClass as f, createCommentVNode as _, createBlock as D, createTextVNode as h, withCtx as gs, normalizeStyle as F } from "vue";
import { useInvadeUi as ks, useFormat as ps, useNames as ys } from "../context.js";
import { hideBroken as g } from "../dom.js";
import { teamsOf as fs, riotId as ws, side as H } from "../logic/detail.js";
import { positionName as Is, topBadges as $s, BADGES as S } from "../logic/labels.js";
import { provideStatGroups as Ns } from "../fit.js";
import { detailTeamRating as xs } from "../logic/team.js";
import Cs from "./Icon.vue.js";
import Ds from "./Link.vue.js";
import Ss from "./ObjectiveIcon.vue.js";
import zs from "./PerfDial.vue.js";
/* empty css              */
import Bs from "./PlayerDetail.vue.js";
import Ts from "./ProTag.vue.js";
/* empty css            */
import O from "./RankTag.vue.js";
/* empty css             */
import v from "./StatLabel.vue.js";
import Es from "./TeamBadge.vue.js";
/* empty css               */
/* empty css                 */
/* empty css                       */
/* empty css                   */
const Gs = { class: "iv-sb-wrap" }, Vs = { class: "iv-table iv-sb" }, Rs = { colspan: "2" }, Ms = { class: "num" }, Ks = { class: "num" }, Ls = { class: "num iv-sb-taken" }, Ps = { class: "num" }, As = { class: "num" }, js = { class: "num iv-sb-vis" }, Fs = ["title"], Hs = { class: "iv-sb-team" }, Os = { colspan: "11" }, Us = { class: "iv-sb-team-line" }, Ws = {
  key: 0,
  class: "iv-sb-side"
}, Ys = { class: "iv-sb-obj" }, qs = ["title"], Js = ["title"], Qs = ["src", "alt", "title"], Xs = { class: "iv-sb-tot" }, Zs = ["title"], st = ["onClick"], tt = { class: "iv-sb-who" }, lt = ["title"], et = { class: "iv-sb-art" }, at = ["src"], it = { class: "iv-sb-load" }, ot = ["src", "alt", "title"], nt = ["src", "title"], dt = { key: 1 }, rt = ["src", "title"], ct = { class: "iv-sb-name" }, ut = { class: "iv-sb-line" }, mt = { key: 0 }, bt = {
  key: 0,
  class: "iv-badge brand"
}, _t = { class: "iv-sb-line iv-sb-sub" }, ht = ["title"], vt = ["title"], gt = { class: "num iv-sb-kda" }, kt = ["title"], pt = { class: "iv-sb-share" }, yt = { class: "iv-sb-bar" }, ft = ["title"], wt = { class: "iv-sb-bar taken" }, It = ["title"], $t = { class: "num iv-sb-cs" }, Nt = ["title"], xt = { class: "iv-sb-itd" }, Ct = { class: "iv-sb-items" }, Dt = ["src", "alt", "title"], St = { class: "num iv-sb-score" }, zt = {
  key: 0,
  class: "iv-sb-perf"
}, Bt = ["title"], Tt = ["title"], Et = { key: 2 }, Gt = {
  key: 1,
  class: "iv-pf-dim"
}, Vt = { class: "iv-sb-more" }, Rt = ["aria-expanded", "aria-controls", "aria-label", "onClick"], Mt = {
  key: 0,
  class: "iv-sb-detail"
}, Kt = ["id"], Lt = { class: "iv-sb-detail-in" }, rl = /* @__PURE__ */ bs({
  __name: "Scoreboard",
  props: {
    detail: {},
    puuid: {}
  },
  setup($) {
    const m = $, T = ks(), { t: e } = T, { compact: C, kdaRatio: U, num: w, ordinal: E, pct: N, score100: W, signedGold: Y } = ps(), { champIcon: G, champName: k, itemIcon: q, itemName: V, runeIcon: J, runeName: Q, spellIcon: X, spellName: R, styleIcon: Z, styleName: ss } = ys();
    Ns();
    const z = p(() => m.detail.players.find((a) => a.puuid === m.puuid)), ts = p(() => fs(m.detail, z.value)), M = p(() => xs(m.detail, m.puuid)), ls = p(() => Math.max(1, ...m.detail.players.map((a) => a.damage))), es = p(() => Math.max(1, ...m.detail.players.map((a) => a.damageTaken))), K = p(() => Math.max(1, m.detail.duration / 60)), as = (a) => {
      const d = (c) => N(c / Math.max(1, a.damage));
      return `${w(a.damage)} · ${e("{share} of the team", { share: N(a.damageShare) })} · ${e("{physical} physical · {magic} magic · {true} true", { physical: d(a.physical), magic: d(a.magic), true: d(a.trueDamage) })}`;
    }, is = p(() => m.detail.players.some((a) => a.placement > 0));
    function os(a) {
      return [
        { id: "tower", label: e("Towers"), n: a.towers },
        { id: "dragon", label: e("Dragons"), n: a.dragons },
        { id: "baron", label: e("Barons"), n: a.barons },
        { id: "grubs", label: e("Voidgrubs"), n: a.grubs },
        { id: "herald", label: e("Rift Herald"), n: a.heralds },
        { id: "inhib", label: e("Inhibitors"), n: a.inhibitors }
      ].filter((c) => c.n !== null);
    }
    const ns = (a, d) => is.value && d ? e("{place} place", { place: E(d) }) : m.detail.remake ? e("Remake") : a.win ? e("Victory") : e("Defeat"), L = (a) => H(a) === "blue" ? e("Blue side") : H(a) === "red" ? e("Red side") : "", P = (a) => a.bans.filter((d) => d > 0), ds = (a) => a >= 1e3 ? "iv-up" : a <= -1e3 ? "iv-down" : "", I = _s(null);
    hs(() => m.detail.gameId, () => I.value = null);
    const A = (a) => I.value = I.value === a.participantId ? null : a.participantId, rs = (a, d) => {
      a.target.closest("a, button") || A(d);
    }, j = vs(), cs = (a) => a.puuid && a.puuid !== m.puuid ? { kind: "player", puuid: a.puuid, gameName: a.gameName, tagLine: a.tagLine } : null;
    return (a, d) => (i(), n("div", Gs, [
      l("table", Vs, [
        d[8] || (d[8] = l("colgroup", null, [
          l("col", { class: "iv-sb-c-who" }),
          l("col", { class: "iv-sb-c-name" }),
          l("col", { class: "iv-sb-c-kda" }),
          l("col", { class: "iv-sb-c-dmg" }),
          l("col", { class: "iv-sb-c-taken iv-sb-taken" }),
          l("col", { class: "iv-sb-c-gold" }),
          l("col", { class: "iv-sb-c-cs" }),
          l("col", { class: "iv-sb-c-vis" }),
          l("col", { class: "iv-sb-c-items" }),
          l("col", { class: "iv-sb-c-score" }),
          l("col", { class: "iv-sb-c-more" })
        ], -1)),
        l("thead", null, [
          l("tr", null, [
            l("th", Rs, o(t(e)("Player")), 1),
            l("th", Ms, [
              u(v, {
                stat: "kda",
                label: t(e)("KDA"),
                group: "head"
              }, null, 8, ["label"])
            ]),
            l("th", Ks, [
              u(v, {
                stat: "damage",
                label: t(e)("Damage"),
                group: "head"
              }, null, 8, ["label"])
            ]),
            l("th", Ls, [
              u(v, {
                stat: "taken",
                label: t(e)("Taken"),
                group: "head"
              }, null, 8, ["label"])
            ]),
            l("th", Ps, [
              u(v, {
                stat: "gold",
                label: t(e)("Gold"),
                group: "head"
              }, null, 8, ["label"])
            ]),
            l("th", As, [
              u(v, {
                stat: "cs",
                label: t(e)("CS"),
                group: "head"
              }, null, 8, ["label"])
            ]),
            l("th", js, [
              u(v, {
                stat: "vision",
                label: t(e)("Vision"),
                group: "head"
              }, null, 8, ["label"])
            ]),
            l("th", null, o(t(e)("Items")), 1),
            l("th", {
              class: "num",
              title: t(e)("Invade score")
            }, o(t(e)("Score")), 9, Fs),
            d[4] || (d[4] = l("th", null, null, -1))
          ])
        ]),
        (i(!0), n(b, null, y(ts.value, ({ team: c, players: us, placement: ms }) => (i(), n("tbody", {
          key: c.teamId,
          class: f(c.win ? "won" : "lost")
        }, [
          l("tr", Hs, [
            l("td", Os, [
              l("div", Us, [
                l("b", {
                  class: f(["iv-sb-res", $.detail.remake ? "" : c.win ? "win" : "loss"])
                }, o(ns(c, ms)), 3),
                L(c.teamId) ? (i(), n("span", Ws, o(L(c.teamId)), 1)) : _("", !0),
                M.value && c.teamId === z.value?.teamId ? (i(), D(Es, {
                  key: 1,
                  verdict: M.value,
                  win: c.win
                }, null, 8, ["verdict", "win"])) : _("", !0),
                l("span", Ys, [
                  (i(!0), n(b, null, y(os(c), (s) => (i(), n("span", {
                    key: s.id,
                    title: s.label,
                    class: f({ none: !s.n })
                  }, [
                    u(Ss, {
                      name: s.id,
                      size: 16
                    }, null, 8, ["name"]),
                    h(o(s.n), 1)
                  ], 10, qs))), 128))
                ]),
                P(c).length ? (i(), n("span", {
                  key: 2,
                  class: "iv-sb-bans",
                  title: t(e)("Bans")
                }, [
                  (i(!0), n(b, null, y(P(c), (s, r) => (i(), n("img", {
                    key: r,
                    src: t(G)(s),
                    alt: t(k)(s),
                    title: t(e)("Banned: {champion}", { champion: t(k)(s) })
                  }, null, 8, Qs))), 128))
                ], 8, Js)) : _("", !0),
                l("span", Xs, [
                  l("span", null, [
                    u(v, {
                      stat: "kda",
                      label: t(e)("KDA"),
                      bare: ""
                    }, null, 8, ["label"]),
                    h(o(c.kills) + " / " + o(c.deaths) + " / " + o(c.assists), 1)
                  ]),
                  l("span", {
                    title: t(w)(c.gold)
                  }, [
                    u(v, {
                      stat: "gold",
                      label: t(e)("Gold"),
                      bare: ""
                    }, null, 8, ["label"]),
                    h(o(t(C)(c.gold)), 1)
                  ], 8, Zs)
                ])
              ])
            ])
          ]),
          (i(!0), n(b, null, y(us, (s) => (i(), n(b, {
            key: s.participantId
          }, [
            l("tr", {
              class: f(["iv-sb-row", { self: s.puuid === $.puuid, open: I.value === s.participantId }]),
              onClick: (r) => rs(r, s)
            }, [
              l("td", tt, [
                l("span", {
                  class: "iv-sb-portrait",
                  title: t(k)(s.championId)
                }, [
                  l("span", et, [
                    l("img", {
                      src: t(G)(s.championId),
                      alt: ""
                    }, null, 8, at)
                  ]),
                  l("em", null, o(s.level), 1)
                ], 8, lt),
                l("span", it, [
                  (i(!0), n(b, null, y(s.spells, (r, x) => (i(), n("img", {
                    key: x,
                    src: t(X)(r),
                    alt: t(R)(r),
                    title: t(R)(r),
                    onError: d[0] || (d[0] = //@ts-ignore
                    (...B) => t(g) && t(g)(...B))
                  }, null, 40, ot))), 128)),
                  s.perks[0] ? (i(), n("img", {
                    key: 0,
                    src: t(J)(s.perks[0]),
                    title: t(Q)(s.perks[0]),
                    alt: "",
                    class: "key",
                    onError: d[1] || (d[1] = //@ts-ignore
                    (...r) => t(g) && t(g)(...r))
                  }, null, 40, nt)) : (i(), n("i", dt)),
                  s.styles[1] ? (i(), n("img", {
                    key: 2,
                    src: t(Z)(s.styles[1]),
                    title: t(ss)(s.styles[1]),
                    alt: "",
                    class: "sub",
                    onError: d[2] || (d[2] = //@ts-ignore
                    (...r) => t(g) && t(g)(...r))
                  }, null, 40, rt)) : _("", !0)
                ])
              ]),
              l("td", ct, [
                l("span", ut, [
                  u(Ds, {
                    class: "iv-sb-link",
                    to: cs(s),
                    title: t(ws)(s) || t(k)(s.championId)
                  }, {
                    default: gs(() => [
                      h(o(s.gameName || t(k)(s.championId)), 1),
                      s.tagLine ? (i(), n("small", mt, "#" + o(s.tagLine), 1)) : _("", !0)
                    ]),
                    _: 2
                  }, 1032, ["to", "title"]),
                  s.puuid && s.puuid === t(T).viewer.value && s.puuid !== $.puuid ? (i(), n("span", bt, o(t(e)("You")), 1)) : _("", !0),
                  s.solo ? (i(), D(O, {
                    key: 1,
                    class: "iv-sb-rank wide",
                    rank: s.solo,
                    size: 13
                  }, null, 8, ["rank"])) : _("", !0)
                ]),
                l("span", _t, [
                  l("small", null, [
                    s.position ? (i(), n(b, { key: 0 }, [
                      h(o(t(Is)(s.position, t(e))), 1)
                    ], 64)) : (i(), n(b, { key: 1 }, [
                      h(o(t(k)(s.championId)), 1)
                    ], 64)),
                    s.gold15 !== null ? (i(), n(b, { key: 2 }, [
                      d[5] || (d[5] = h(" · ", -1)),
                      l("span", {
                        class: f(ds(s.gold15)),
                        title: t(e)("Gold lead over the lane opponent at 15 minutes")
                      }, o(t(e)("{gold} gold @15", { gold: t(Y)(s.gold15) })), 11, ht)
                    ], 64)) : _("", !0)
                  ]),
                  s.solo ? (i(), D(O, {
                    key: 0,
                    class: "iv-sb-rank narrow",
                    rank: s.solo,
                    size: 13,
                    short: ""
                  }, null, 8, ["rank"])) : _("", !0),
                  s.pro ? (i(), D(Ts, {
                    key: 1,
                    pro: s.pro
                  }, null, 8, ["pro"])) : _("", !0),
                  (i(!0), n(b, null, y(t($s)(s.badges), (r) => (i(), n("span", {
                    key: r,
                    class: "iv-badge",
                    title: t(e)(t(S)[r].tip)
                  }, o(t(e)(t(S)[r].label)), 9, vt))), 128))
                ])
              ]),
              l("td", gt, [
                l("b", null, [
                  h(o(s.kills), 1),
                  d[6] || (d[6] = l("i", null, "/", -1)),
                  h(o(s.deaths), 1),
                  d[7] || (d[7] = l("i", null, "/", -1)),
                  h(o(s.assists), 1)
                ]),
                l("small", null, o(t(U)(s.kills, s.deaths, s.assists)) + " · " + o(t(N)(s.kp)) + " " + o(t(e)("KP")), 1)
              ]),
              l("td", {
                class: "num iv-sb-dmg",
                title: as(s)
              }, [
                u(v, {
                  class: "iv-sb-tag",
                  stat: "damage",
                  label: t(e)("Damage"),
                  size: 12,
                  bare: ""
                }, null, 8, ["label"]),
                l("b", null, [
                  l("small", pt, o(t(N)(s.damageShare)), 1),
                  h(o(t(C)(s.damage)), 1)
                ]),
                l("i", yt, [
                  l("em", {
                    style: F({ width: `${s.damage / ls.value * 100}%` })
                  }, null, 4)
                ])
              ], 8, kt),
              l("td", {
                class: "num iv-sb-dmg iv-sb-taken",
                title: t(w)(s.damageTaken)
              }, [
                l("b", null, o(t(C)(s.damageTaken)), 1),
                l("i", wt, [
                  l("em", {
                    style: F({ width: `${s.damageTaken / es.value * 100}%` })
                  }, null, 4)
                ])
              ], 8, ft),
              l("td", {
                class: "num iv-sb-gold",
                title: `${t(e)("{share} of the team", { share: t(N)(s.goldShare) })} · ${t(e)("Gold per minute")}: ${t(w)(s.gold / K.value)}`
              }, [
                u(v, {
                  class: "iv-sb-tag",
                  stat: "gold",
                  label: t(e)("Gold"),
                  size: 12,
                  bare: ""
                }, null, 8, ["label"]),
                l("b", null, o(t(C)(s.gold)), 1),
                l("small", null, o(t(w)(s.gold / K.value)), 1)
              ], 8, It),
              l("td", $t, [
                u(v, {
                  class: "iv-sb-tag",
                  stat: "cs",
                  label: t(e)("CS"),
                  size: 12,
                  bare: ""
                }, null, 8, ["label"]),
                l("b", null, o(s.cs), 1),
                l("small", null, o(t(w)(s.csMin, 1)), 1)
              ]),
              l("td", {
                class: "num iv-sb-vis",
                title: t(e)("{placed} placed · {killed} destroyed · {control} control wards", { placed: s.wardsPlaced, killed: s.wardsKilled, control: s.controlWards })
              }, [
                l("b", null, o(s.vision), 1),
                l("small", null, o(s.wardsPlaced) + " / " + o(s.wardsKilled), 1)
              ], 8, Nt),
              l("td", xt, [
                l("span", Ct, [
                  (i(!0), n(b, null, y(s.items, (r, x) => (i(), n(b, { key: x }, [
                    r ? (i(), n("img", {
                      key: 0,
                      src: t(q)(r),
                      alt: t(V)(r),
                      title: t(V)(r),
                      class: f({ trinket: x === 6 }),
                      onError: d[3] || (d[3] = //@ts-ignore
                      (...B) => t(g) && t(g)(...B))
                    }, null, 42, Dt)) : (i(), n("i", {
                      key: 1,
                      class: f({ trinket: x === 6 })
                    }, null, 2))
                  ], 64))), 128))
                ])
              ]),
              l("td", St, [
                s.score !== null ? (i(), n("span", zt, [
                  s.badges.includes("mvp") ? (i(), n("span", {
                    key: 0,
                    class: "iv-badge gold",
                    title: t(e)(t(S).mvp.tip)
                  }, o(t(e)("MVP")), 9, Bt)) : s.badges.includes("ace") ? (i(), n("span", {
                    key: 1,
                    class: "iv-badge ace",
                    title: t(e)(t(S).ace.tip)
                  }, o(t(e)("ACE")), 9, Tt)) : (i(), n("small", Et, o(t(E)(s.rank)), 1)),
                  u(zs, {
                    score: t(W)(s.score),
                    rank: s.rank,
                    size: "sm"
                  }, null, 8, ["score", "rank"])
                ])) : (i(), n("span", Gt, "–"))
              ]),
              l("td", Vt, [
                l("button", {
                  type: "button",
                  class: "iv-sb-toggle",
                  "aria-expanded": I.value === s.participantId,
                  "aria-controls": `${t(j)}-${s.participantId}`,
                  "aria-label": t(e)("Details of {name}", { name: s.gameName || t(k)(s.championId) }),
                  onClick: (r) => A(s)
                }, [
                  u(Cs, {
                    name: "down",
                    size: 14
                  })
                ], 8, Rt)
              ])
            ], 10, st),
            I.value === s.participantId ? (i(), n("tr", Mt, [
              l("td", {
                id: `${t(j)}-${s.participantId}`,
                colspan: "11"
              }, [
                l("div", Lt, [
                  u(Bs, {
                    detail: $.detail,
                    player: s,
                    me: z.value
                  }, null, 8, ["detail", "player", "me"])
                ])
              ], 8, Kt)
            ])) : _("", !0)
          ], 64))), 128))
        ], 2))), 128))
      ])
    ]));
  }
});
export {
  rl as default
};
