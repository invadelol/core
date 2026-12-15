import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
import { defineComponent as X, computed as f, ref as J, watch as Y, openBlock as s, createElementBlock as o, createVNode as Z, createElementVNode as r, toDisplayString as i, unref as e, Fragment as p, renderList as b, normalizeClass as h, createCommentVNode as _, createTextVNode as S } from "vue";
import { useInvadeUi as x, useFormat as ee, useNames as te } from "../context.js";
import { hideBroken as v } from "../dom.js";
import { SHARD_ROWS as le, RUNE_SLOTS as P } from "../logic/runes.js";
import { shopVisits as se, itemOrder as oe, junglePet as ne, packItems as ae, SMITE as re } from "../logic/shop.js";
import { tk as w } from "../logic/i18n.js";
import ue from "./PlayerPicker.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                   */
const ie = { class: "iv-bd" }, ce = {
  key: 0,
  class: "iv-bd-order"
}, de = { class: "iv-label" }, ve = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], me = ["src"], ke = { class: "iv-bd-n tabular" }, pe = {
  key: 0,
  class: "iv-bd-tip",
  role: "tooltip"
}, _e = {
  key: 0,
  class: "tabular"
}, be = { class: "tabular" }, ye = {
  key: 1,
  class: "iv-bd-path"
}, he = { class: "iv-label" }, ge = { class: "iv-bd-visit" }, fe = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], $e = ["src"], Se = {
  key: 0,
  class: "iv-bd-count tabular"
}, Be = {
  key: 1,
  class: "iv-bd-tip",
  role: "tooltip"
}, Me = { class: "tabular" }, Ie = {
  key: 0,
  class: "iv-bd-sold"
}, we = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], Ee = ["src"], Ce = {
  key: 0,
  class: "iv-bd-count tabular"
}, Ne = {
  key: 1,
  class: "iv-bd-tip",
  role: "tooltip"
}, Te = { class: "tabular" }, De = { class: "tabular" }, Le = { class: "iv-bd-grid" }, Re = {
  key: 0,
  class: "iv-bd-runes"
}, Ve = { class: "iv-label" }, je = { class: "iv-bd-tree-name" }, Oe = ["src"], Pe = ["src", "alt", "title"], Ue = {
  key: 1,
  class: "iv-bd-slot"
}, We = ["src", "alt", "title"], Fe = {
  key: 0,
  class: "iv-bd-tree second iv-bd-shards"
}, qe = { class: "iv-bd-tree-name" }, ze = ["src", "alt", "title"], Ae = { class: "iv-bd-kit" }, Ge = { class: "iv-label" }, He = { class: "iv-bd-items" }, Ke = ["src", "alt", "title"], Qe = ["src", "alt", "title"], Xe = { class: "iv-label" }, Je = { class: "iv-bd-spells" }, Ye = ["src"], Ze = { key: 0 }, xe = { class: "iv-bd-facts" }, et = { class: "iv-label" }, dt = /* @__PURE__ */ X({
  __name: "BuildTab",
  props: {
    detail: {},
    selected: {},
    me: {}
  },
  emits: ["select"],
  setup(I, { emit: U }) {
    const E = I, W = U, { t: u } = x(), { compact: D, signedGold: L, mmss: g } = ee(), { itemIcon: B, itemName: y, runeIcon: C, runeName: $, spellIcon: F, spellName: q, styleIcon: z, styleName: A } = te(), d = f(() => E.detail.players[E.selected]), R = f(
      () => (d.value.purchases?.length ? se(d.value.purchases) : []).map((a, n) => ({
        ...a,
        items: a.items.map((l, k) => ({ ...l, key: `${n}:${k}` }))
      }))
    ), c = J("");
    Y(() => E.selected, () => c.value = "");
    const N = (a) => c.value = c.value === a ? "" : a, V = f(() => oe(d.value.purchases, d.value.items, d.value.roleItem).map((a, n) => ({ ...a, key: `o:${n}` }))), T = f(() => ne(d.value.purchases)), j = f(() => d.value.shards ? le.map((a, n) => a.map((l) => ({ id: l, on: d.value.shards[n] === l }))) : []), G = f(() => new Set(d.value.perks)), O = f(() => {
      const [a, n] = d.value.styles;
      return [
        { id: a, rows: P[a] ?? null, fallback: d.value.perks.slice(0, 4) },
        { id: n, rows: P[n]?.slice(1) ?? null, fallback: d.value.perks.slice(4, 6) }
      ].filter((l) => l.id > 0);
    }), H = ["", "", w("Double kill"), w("Triple kill"), w("Quadra kill"), w("Penta kill")], K = f(() => {
      const a = d.value, n = [
        { label: u("Wards"), value: u("{placed} placed · {killed} destroyed · {control} control", { placed: a.wardsPlaced, killed: a.wardsKilled, control: a.controlWards }) }
      ];
      if (a.ccTime !== null && n.push({ label: u("Crowd control"), value: u("{n} s", { n: a.ccTime }) }), n.push({ label: u("Objective damage"), value: u("{n} · {towers} to towers", { n: D(a.objectiveDamage), towers: D(a.turretDamage) }) }), a.largestSpree !== null && n.push({ label: u("Largest killing spree"), value: String(a.largestSpree) }), a.largestMulti !== null && a.largestMulti > 1 && n.push({ label: u("Largest multikill"), value: u(H[Math.min(5, a.largestMulti)]) }), a.gold15 !== null || a.xp15 !== null || a.cs15 !== null) {
        const l = [
          a.gold15 !== null ? u("{n} gold", { n: L(a.gold15) }) : "",
          a.xp15 !== null ? u("{n} XP", { n: L(a.xp15) }) : "",
          a.cs15 !== null ? u("{n} CS", { n: `${a.cs15 > 0 ? "+" : ""}${a.cs15}` }) : ""
        ].filter(Boolean);
        n.push({ label: u("Lead at 15 min"), value: l.join(" · ") });
      }
      return n;
    });
    return (a, n) => (s(), o("div", ie, [
      Z(ue, {
        detail: I.detail,
        selected: I.selected,
        me: I.me,
        onSelect: n[0] || (n[0] = (l) => W("select", l))
      }, null, 8, ["detail", "selected", "me"]),
      V.value.length ? (s(), o("section", ce, [
        r("h4", de, i(e(u)("Item order")), 1),
        r("ol", null, [
          (s(!0), o(p, null, b(V.value, (l, k) => (s(), o("li", {
            key: l.key
          }, [
            r("button", {
              type: "button",
              class: h(["iv-bd-buy", { open: c.value === l.key }]),
              "aria-label": l.t === null ? e(y)(l.item) : `${e(y)(l.item)}, ${e(u)("Bought at {t}", { t: e(g)(l.t) })}`,
              onClick: (t) => N(l.key),
              onMouseenter: (t) => c.value = l.key,
              onMouseleave: (t) => c.value === l.key && (c.value = ""),
              onBlur: (t) => c.value === l.key && (c.value = "")
            }, [
              r("img", {
                src: e(B)(l.item),
                alt: "",
                onError: n[1] || (n[1] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 40, me),
              r("span", ke, i(k + 1), 1),
              c.value === l.key ? (s(), o("span", pe, [
                r("strong", null, i(e(y)(l.item)), 1),
                l.t !== null ? (s(), o("span", _e, i(e(u)("Bought at {t}", { t: e(g)(l.t) })), 1)) : _("", !0)
              ])) : _("", !0)
            ], 42, ve),
            r("time", be, i(l.t === null ? "" : e(g)(l.t)), 1)
          ]))), 128))
        ])
      ])) : _("", !0),
      R.value.length ? (s(), o("section", ye, [
        r("h4", he, i(e(u)("Build path")), 1),
        r("ol", null, [
          (s(!0), o(p, null, b(R.value, (l, k) => (s(), o("li", { key: k }, [
            r("div", ge, [
              (s(!0), o(p, null, b(l.items.filter((t) => !t.sold), (t) => (s(), o("button", {
                key: t.key,
                type: "button",
                class: h(["iv-bd-buy", { sold: t.sold, open: c.value === t.key }]),
                "aria-label": `${e(y)(t.item)}, ${e(u)(t.sold ? "Sold at {t}" : "Bought at {t}", { t: e(g)(t.t) })}`,
                onClick: (m) => N(t.key),
                onMouseenter: (m) => c.value = t.key,
                onMouseleave: (m) => c.value === t.key && (c.value = ""),
                onBlur: (m) => c.value === t.key && (c.value = "")
              }, [
                r("img", {
                  src: e(B)(t.item),
                  alt: "",
                  onError: n[2] || (n[2] = //@ts-ignore
                  (...m) => e(v) && e(v)(...m))
                }, null, 40, $e),
                t.count > 1 ? (s(), o("span", Se, i(t.count), 1)) : _("", !0),
                c.value === t.key ? (s(), o("span", Be, [
                  r("strong", null, i(e(y)(t.item)), 1),
                  r("span", Me, [
                    S(i(e(u)(t.sold ? "Sold at {t}" : "Bought at {t}", { t: e(g)(t.t) })), 1),
                    t.count > 1 ? (s(), o(p, { key: 0 }, [
                      S(" · ×" + i(t.count), 1)
                    ], 64)) : _("", !0)
                  ])
                ])) : _("", !0)
              ], 42, fe))), 128)),
              l.items.some((t) => t.sold) ? (s(), o("div", Ie, [
                r("span", null, i(e(u)("Sold")), 1),
                (s(!0), o(p, null, b(l.items.filter((t) => t.sold), (t) => (s(), o("button", {
                  key: t.key,
                  type: "button",
                  class: h(["iv-bd-buy", { sold: t.sold, open: c.value === t.key }]),
                  "aria-label": `${e(y)(t.item)}, ${e(u)(t.sold ? "Sold at {t}" : "Bought at {t}", { t: e(g)(t.t) })}`,
                  onClick: (m) => N(t.key),
                  onMouseenter: (m) => c.value = t.key,
                  onMouseleave: (m) => c.value === t.key && (c.value = ""),
                  onBlur: (m) => c.value === t.key && (c.value = "")
                }, [
                  r("img", {
                    src: e(B)(t.item),
                    alt: "",
                    onError: n[3] || (n[3] = //@ts-ignore
                    (...m) => e(v) && e(v)(...m))
                  }, null, 40, Ee),
                  t.count > 1 ? (s(), o("span", Ce, i(t.count), 1)) : _("", !0),
                  c.value === t.key ? (s(), o("span", Ne, [
                    r("strong", null, i(e(y)(t.item)), 1),
                    r("span", Te, [
                      S(i(e(u)(t.sold ? "Sold at {t}" : "Bought at {t}", { t: e(g)(t.t) })), 1),
                      t.count > 1 ? (s(), o(p, { key: 0 }, [
                        S(" · ×" + i(t.count), 1)
                      ], 64)) : _("", !0)
                    ])
                  ])) : _("", !0)
                ], 42, we))), 128))
              ])) : _("", !0)
            ]),
            r("time", De, i(e(g)(l.t)), 1)
          ]))), 128))
        ])
      ])) : _("", !0),
      r("div", Le, [
        O.value.length && d.value.perks[0] ? (s(), o("section", Re, [
          r("h4", Ve, i(e(u)("Runes")), 1),
          (s(!0), o(p, null, b(O.value, (l, k) => (s(), o("div", {
            key: l.id,
            class: h(["iv-bd-tree", { second: k }])
          }, [
            r("p", je, [
              r("img", {
                src: e(z)(l.id),
                alt: "",
                onError: n[4] || (n[4] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 40, Oe),
              S(i(e(A)(l.id)), 1)
            ]),
            l.rows ? (s(!0), o(p, { key: 0 }, b(l.rows, (t, m) => (s(), o("div", {
              key: m,
              class: h(["iv-bd-slot", { keys: !k && !m }])
            }, [
              (s(!0), o(p, null, b(t, (M) => (s(), o("img", {
                key: M,
                src: e(C)(M),
                alt: e($)(M),
                title: e($)(M),
                class: h({ off: !G.value.has(M) }),
                onError: n[5] || (n[5] = //@ts-ignore
                (...Q) => e(v) && e(v)(...Q))
              }, null, 42, Pe))), 128))
            ], 2))), 128)) : (s(), o("div", Ue, [
              (s(!0), o(p, null, b(l.fallback, (t) => (s(), o("img", {
                key: t,
                src: e(C)(t),
                alt: e($)(t),
                title: e($)(t),
                onError: n[6] || (n[6] = //@ts-ignore
                (...m) => e(v) && e(v)(...m))
              }, null, 40, We))), 128))
            ]))
          ], 2))), 128)),
          j.value.length ? (s(), o("div", Fe, [
            r("p", qe, i(e(u)("Stat shards")), 1),
            (s(!0), o(p, null, b(j.value, (l, k) => (s(), o("div", {
              key: k,
              class: "iv-bd-slot"
            }, [
              (s(!0), o(p, null, b(l, (t) => (s(), o("img", {
                key: t.id,
                src: e(C)(t.id),
                alt: e($)(t.id),
                title: e($)(t.id),
                class: h({ off: !t.on }),
                onError: n[7] || (n[7] = //@ts-ignore
                (...m) => e(v) && e(v)(...m))
              }, null, 42, ze))), 128))
            ]))), 128))
          ])) : _("", !0)
        ])) : _("", !0),
        r("section", Ae, [
          r("h4", Ge, i(e(u)("Items")), 1),
          r("div", He, [
            (s(!0), o(p, null, b(e(ae)(d.value.items), (l, k) => (s(), o(p, { key: k }, [
              k === 6 && d.value.roleItem ? (s(), o("img", {
                key: 0,
                class: "role",
                src: e(B)(d.value.roleItem),
                alt: e(y)(d.value.roleItem),
                title: `${e(y)(d.value.roleItem)} · ${e(u)("Role quest reward")}`,
                onError: n[8] || (n[8] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 40, Ke)) : _("", !0),
              l ? (s(), o("img", {
                key: 1,
                src: e(B)(l),
                alt: e(y)(l),
                title: e(y)(l),
                class: h({ trinket: k === 6 }),
                onError: n[9] || (n[9] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 42, Qe)) : (s(), o("i", {
                key: 2,
                class: h({ trinket: k === 6 })
              }, null, 2))
            ], 64))), 128))
          ]),
          r("h4", Xe, i(e(u)("Summoner spells")), 1),
          r("div", Je, [
            (s(!0), o(p, null, b(d.value.spells, (l, k) => (s(), o("span", { key: k }, [
              r("img", {
                src: e(F)(l, T.value),
                alt: "",
                onError: n[10] || (n[10] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 40, Ye),
              S(i(e(q)(l)), 1),
              l === e(re) && T.value ? (s(), o("small", Ze, i(e(y)(T.value)), 1)) : _("", !0)
            ]))), 128))
          ])
        ]),
        r("section", xe, [
          r("h4", et, i(e(u)("Details")), 1),
          r("dl", null, [
            (s(!0), o(p, null, b(K.value, (l) => (s(), o("div", {
              key: l.label
            }, [
              r("dt", null, i(l.label), 1),
              r("dd", null, i(l.value), 1)
            ]))), 128))
          ])
        ])
      ])
    ]));
  }
});
export {
  dt as default
};
