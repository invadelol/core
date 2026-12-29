import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
import { defineComponent as X, computed as f, ref as J, watch as Y, openBlock as s, createElementBlock as o, createVNode as Z, createElementVNode as r, toDisplayString as i, unref as e, Fragment as p, renderList as b, normalizeClass as h, createCommentVNode as _, createTextVNode as S } from "vue";
import { useInvadeUi as x, useFormat as ee, useNames as te } from "../context.js";
import { hideBroken as v } from "../dom.js";
import { SHARD_ROWS as le, RUNE_SLOTS as P } from "../logic/runes.js";
import { shopVisits as se, itemOrder as oe, junglePet as ne, SMITE as ae } from "../logic/shop.js";
import { tk as E } from "../logic/i18n.js";
import re from "./PlayerPicker.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                   */
const ue = { class: "iv-bd" }, ie = {
  key: 0,
  class: "iv-bd-order"
}, ce = { class: "iv-label" }, de = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], ve = ["src"], me = { class: "iv-bd-n tabular" }, ke = {
  key: 0,
  class: "iv-bd-tip",
  role: "tooltip"
}, pe = {
  key: 0,
  class: "tabular"
}, _e = { class: "tabular" }, be = {
  key: 1,
  class: "iv-bd-path"
}, ye = { class: "iv-label" }, he = { class: "iv-bd-visit" }, ge = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], fe = ["src"], $e = {
  key: 0,
  class: "iv-bd-count tabular"
}, Se = {
  key: 1,
  class: "iv-bd-tip",
  role: "tooltip"
}, Be = { class: "tabular" }, Me = {
  key: 0,
  class: "iv-bd-sold"
}, we = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], Ee = ["src"], Ie = {
  key: 0,
  class: "iv-bd-count tabular"
}, Ce = {
  key: 1,
  class: "iv-bd-tip",
  role: "tooltip"
}, Ne = { class: "tabular" }, Te = { class: "tabular" }, De = { class: "iv-bd-grid" }, Le = {
  key: 0,
  class: "iv-bd-runes"
}, Re = { class: "iv-label" }, Ve = { class: "iv-bd-tree-name" }, je = ["src"], Oe = ["src", "alt", "title"], Pe = {
  key: 1,
  class: "iv-bd-slot"
}, Ue = ["src", "alt", "title"], We = {
  key: 0,
  class: "iv-bd-tree second iv-bd-shards"
}, Fe = { class: "iv-bd-tree-name" }, qe = ["src", "alt", "title"], ze = { class: "iv-bd-kit" }, Ae = { class: "iv-label" }, Ge = { class: "iv-bd-items" }, He = ["src", "alt", "title"], Ke = ["src", "alt", "title"], Qe = { class: "iv-label" }, Xe = { class: "iv-bd-spells" }, Je = ["src"], Ye = { key: 0 }, Ze = { class: "iv-bd-facts" }, xe = { class: "iv-label" }, ct = /* @__PURE__ */ X({
  __name: "BuildTab",
  props: {
    detail: {},
    selected: {},
    me: {}
  },
  emits: ["select"],
  setup(w, { emit: U }) {
    const I = w, W = U, { t: u } = x(), { compact: D, signedGold: L, mmss: g } = ee(), { itemIcon: B, itemName: y, runeIcon: C, runeName: $, spellIcon: F, spellName: q, styleIcon: z, styleName: A } = te(), d = f(() => I.detail.players[I.selected]), R = f(
      () => (d.value.purchases?.length ? se(d.value.purchases) : []).map((a, n) => ({
        ...a,
        items: a.items.map((l, k) => ({ ...l, key: `${n}:${k}` }))
      }))
    ), c = J("");
    Y(() => I.selected, () => c.value = "");
    const N = (a) => c.value = c.value === a ? "" : a, V = f(() => oe(d.value.purchases, d.value.items, d.value.roleItem).map((a, n) => ({ ...a, key: `o:${n}` }))), T = f(() => ne(d.value.purchases)), j = f(() => d.value.shards ? le.map((a, n) => a.map((l) => ({ id: l, on: d.value.shards[n] === l }))) : []), G = f(() => new Set(d.value.perks)), O = f(() => {
      const [a, n] = d.value.styles;
      return [
        { id: a, rows: P[a] ?? null, fallback: d.value.perks.slice(0, 4) },
        { id: n, rows: P[n]?.slice(1) ?? null, fallback: d.value.perks.slice(4, 6) }
      ].filter((l) => l.id > 0);
    }), H = ["", "", E("Double kill"), E("Triple kill"), E("Quadra kill"), E("Penta kill")], K = f(() => {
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
    return (a, n) => (s(), o("div", ue, [
      Z(re, {
        detail: w.detail,
        selected: w.selected,
        me: w.me,
        onSelect: n[0] || (n[0] = (l) => W("select", l))
      }, null, 8, ["detail", "selected", "me"]),
      V.value.length ? (s(), o("section", ie, [
        r("h4", ce, i(e(u)("Item order")), 1),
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
              }, null, 40, ve),
              r("span", me, i(k + 1), 1),
              c.value === l.key ? (s(), o("span", ke, [
                r("strong", null, i(e(y)(l.item)), 1),
                l.t !== null ? (s(), o("span", pe, i(e(u)("Bought at {t}", { t: e(g)(l.t) })), 1)) : _("", !0)
              ])) : _("", !0)
            ], 42, de),
            r("time", _e, i(l.t === null ? "" : e(g)(l.t)), 1)
          ]))), 128))
        ])
      ])) : _("", !0),
      R.value.length ? (s(), o("section", be, [
        r("h4", ye, i(e(u)("Build path")), 1),
        r("ol", null, [
          (s(!0), o(p, null, b(R.value, (l, k) => (s(), o("li", { key: k }, [
            r("div", he, [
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
                }, null, 40, fe),
                t.count > 1 ? (s(), o("span", $e, i(t.count), 1)) : _("", !0),
                c.value === t.key ? (s(), o("span", Se, [
                  r("strong", null, i(e(y)(t.item)), 1),
                  r("span", Be, [
                    S(i(e(u)(t.sold ? "Sold at {t}" : "Bought at {t}", { t: e(g)(t.t) })), 1),
                    t.count > 1 ? (s(), o(p, { key: 0 }, [
                      S(" · ×" + i(t.count), 1)
                    ], 64)) : _("", !0)
                  ])
                ])) : _("", !0)
              ], 42, ge))), 128)),
              l.items.some((t) => t.sold) ? (s(), o("div", Me, [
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
                  t.count > 1 ? (s(), o("span", Ie, i(t.count), 1)) : _("", !0),
                  c.value === t.key ? (s(), o("span", Ce, [
                    r("strong", null, i(e(y)(t.item)), 1),
                    r("span", Ne, [
                      S(i(e(u)(t.sold ? "Sold at {t}" : "Bought at {t}", { t: e(g)(t.t) })), 1),
                      t.count > 1 ? (s(), o(p, { key: 0 }, [
                        S(" · ×" + i(t.count), 1)
                      ], 64)) : _("", !0)
                    ])
                  ])) : _("", !0)
                ], 42, we))), 128))
              ])) : _("", !0)
            ]),
            r("time", Te, i(e(g)(l.t)), 1)
          ]))), 128))
        ])
      ])) : _("", !0),
      r("div", De, [
        O.value.length && d.value.perks[0] ? (s(), o("section", Le, [
          r("h4", Re, i(e(u)("Runes")), 1),
          (s(!0), o(p, null, b(O.value, (l, k) => (s(), o("div", {
            key: l.id,
            class: h(["iv-bd-tree", { second: k }])
          }, [
            r("p", Ve, [
              r("img", {
                src: e(z)(l.id),
                alt: "",
                onError: n[4] || (n[4] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 40, je),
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
              }, null, 42, Oe))), 128))
            ], 2))), 128)) : (s(), o("div", Pe, [
              (s(!0), o(p, null, b(l.fallback, (t) => (s(), o("img", {
                key: t,
                src: e(C)(t),
                alt: e($)(t),
                title: e($)(t),
                onError: n[6] || (n[6] = //@ts-ignore
                (...m) => e(v) && e(v)(...m))
              }, null, 40, Ue))), 128))
            ]))
          ], 2))), 128)),
          j.value.length ? (s(), o("div", We, [
            r("p", Fe, i(e(u)("Stat shards")), 1),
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
              }, null, 42, qe))), 128))
            ]))), 128))
          ])) : _("", !0)
        ])) : _("", !0),
        r("section", ze, [
          r("h4", Ae, i(e(u)("Items")), 1),
          r("div", Ge, [
            (s(!0), o(p, null, b(d.value.items, (l, k) => (s(), o(p, { key: k }, [
              k === 6 && d.value.roleItem ? (s(), o("img", {
                key: 0,
                class: "role",
                src: e(B)(d.value.roleItem),
                alt: e(y)(d.value.roleItem),
                title: `${e(y)(d.value.roleItem)} · ${e(u)("Role quest reward")}`,
                onError: n[8] || (n[8] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 40, He)) : _("", !0),
              l ? (s(), o("img", {
                key: 1,
                src: e(B)(l),
                alt: e(y)(l),
                title: e(y)(l),
                class: h({ trinket: k === 6 }),
                onError: n[9] || (n[9] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 42, Ke)) : (s(), o("i", {
                key: 2,
                class: h({ trinket: k === 6 })
              }, null, 2))
            ], 64))), 128))
          ]),
          r("h4", Qe, i(e(u)("Summoner spells")), 1),
          r("div", Xe, [
            (s(!0), o(p, null, b(d.value.spells, (l, k) => (s(), o("span", { key: k }, [
              r("img", {
                src: e(F)(l, T.value),
                alt: "",
                onError: n[10] || (n[10] = //@ts-ignore
                (...t) => e(v) && e(v)(...t))
              }, null, 40, Je),
              S(i(e(q)(l)), 1),
              l === e(ae) && T.value ? (s(), o("small", Ye, i(e(y)(T.value)), 1)) : _("", !0)
            ]))), 128))
          ])
        ]),
        r("section", Ze, [
          r("h4", xe, i(e(u)("Details")), 1),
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
  ct as default
};
