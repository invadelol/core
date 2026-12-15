import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
import { defineComponent as Q, computed as B, ref as X, watch as A, openBlock as l, createElementBlock as s, createVNode as H, createElementVNode as r, toDisplayString as u, unref as t, Fragment as k, renderList as b, normalizeClass as h, createCommentVNode as _, createTextVNode as f } from "vue";
import { useInvadeUi as J, useFormat as Y, useNames as Z } from "../context.js";
import { hideBroken as c } from "../dom.js";
import { shopVisits as x, packItems as ee } from "../logic/shop.js";
import { tk as E } from "../logic/i18n.js";
import te from "./PlayerPicker.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                   */
import { RUNE_SLOTS as j } from "../logic/runes.js";
const le = { class: "iv-bd" }, se = {
  key: 0,
  class: "iv-bd-path"
}, oe = { class: "iv-label" }, ne = { class: "iv-bd-visit" }, ae = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], re = ["src"], ie = {
  key: 0,
  class: "iv-bd-count tabular"
}, ue = {
  key: 1,
  class: "iv-bd-tip",
  role: "tooltip"
}, ce = { class: "tabular" }, de = {
  key: 0,
  class: "iv-bd-sold"
}, ve = ["aria-label", "onClick", "onMouseenter", "onMouseleave", "onBlur"], me = ["src"], pe = {
  key: 0,
  class: "iv-bd-count tabular"
}, ke = {
  key: 1,
  class: "iv-bd-tip",
  role: "tooltip"
}, be = { class: "tabular" }, _e = { class: "tabular" }, ye = { class: "iv-bd-grid" }, he = {
  key: 0,
  class: "iv-bd-runes"
}, ge = { class: "iv-label" }, fe = { class: "iv-bd-tree-name" }, $e = ["src"], Se = ["src", "alt", "title"], Be = {
  key: 1,
  class: "iv-bd-slot"
}, we = ["src", "alt", "title"], Me = {
  key: 0,
  class: "iv-bd-tree second"
}, Ee = { class: "iv-bd-slot iv-bd-shards" }, Ie = ["src", "alt", "title"], Ne = { class: "iv-bd-kit" }, Ce = { class: "iv-label" }, Te = { class: "iv-bd-items" }, Le = ["src", "alt", "title"], De = ["src", "alt", "title"], Ve = { class: "iv-label" }, je = { class: "iv-bd-spells" }, Pe = ["src"], Re = { class: "iv-bd-facts" }, Ue = { class: "iv-label" }, He = /* @__PURE__ */ Q({
  __name: "BuildTab",
  props: {
    detail: {},
    selected: {},
    me: {}
  },
  emits: ["select"],
  setup(w, { emit: P }) {
    const I = w, R = P, { t: i } = J(), { compact: C, signedGold: T, mmss: $ } = Y(), { itemIcon: M, itemName: y, runeIcon: N, runeName: g, spellIcon: U, spellName: F, styleIcon: O, styleName: W } = Z(), v = B(() => I.detail.players[I.selected]), L = B(
      () => (v.value.purchases?.length ? x(v.value.purchases) : []).map((n, a) => ({
        ...n,
        items: n.items.map((o, p) => ({ ...o, key: `${a}:${p}` }))
      }))
    ), d = X("");
    A(() => I.selected, () => d.value = "");
    const D = (n) => d.value = d.value === n ? "" : n, q = B(() => new Set(v.value.perks)), V = B(() => {
      const [n, a] = v.value.styles;
      return [
        { id: n, rows: j[n] ?? null, fallback: v.value.perks.slice(0, 4) },
        { id: a, rows: j[a]?.slice(1) ?? null, fallback: v.value.perks.slice(4, 6) }
      ].filter((o) => o.id > 0);
    }), z = ["", "", E("Double kill"), E("Triple kill"), E("Quadra kill"), E("Penta kill")], G = B(() => {
      const n = v.value, a = [
        { label: i("Wards"), value: i("{placed} placed · {killed} destroyed · {control} control", { placed: n.wardsPlaced, killed: n.wardsKilled, control: n.controlWards }) }
      ];
      if (n.ccTime !== null && a.push({ label: i("Crowd control"), value: i("{n} s", { n: n.ccTime }) }), a.push({ label: i("Objective damage"), value: i("{n} · {towers} to towers", { n: C(n.objectiveDamage), towers: C(n.turretDamage) }) }), n.largestSpree !== null && a.push({ label: i("Largest killing spree"), value: String(n.largestSpree) }), n.largestMulti !== null && n.largestMulti > 1 && a.push({ label: i("Largest multikill"), value: i(z[Math.min(5, n.largestMulti)]) }), n.gold15 !== null || n.xp15 !== null || n.cs15 !== null) {
        const o = [
          n.gold15 !== null ? i("{n} gold", { n: T(n.gold15) }) : "",
          n.xp15 !== null ? i("{n} XP", { n: T(n.xp15) }) : "",
          n.cs15 !== null ? i("{n} CS", { n: `${n.cs15 > 0 ? "+" : ""}${n.cs15}` }) : ""
        ].filter(Boolean);
        a.push({ label: i("Lead at 15 min"), value: o.join(" · ") });
      }
      return a;
    });
    return (n, a) => (l(), s("div", le, [
      H(te, {
        detail: w.detail,
        selected: w.selected,
        me: w.me,
        onSelect: a[0] || (a[0] = (o) => R("select", o))
      }, null, 8, ["detail", "selected", "me"]),
      L.value.length ? (l(), s("section", se, [
        r("h4", oe, u(t(i)("Build path")), 1),
        r("ol", null, [
          (l(!0), s(k, null, b(L.value, (o, p) => (l(), s("li", { key: p }, [
            r("div", ne, [
              (l(!0), s(k, null, b(o.items.filter((e) => !e.sold), (e) => (l(), s("button", {
                key: e.key,
                type: "button",
                class: h(["iv-bd-buy", { sold: e.sold, open: d.value === e.key }]),
                "aria-label": `${t(y)(e.item)}, ${t(i)(e.sold ? "Sold at {t}" : "Bought at {t}", { t: t($)(e.t) })}`,
                onClick: (m) => D(e.key),
                onMouseenter: (m) => d.value = e.key,
                onMouseleave: (m) => d.value === e.key && (d.value = ""),
                onBlur: (m) => d.value === e.key && (d.value = "")
              }, [
                r("img", {
                  src: t(M)(e.item),
                  alt: "",
                  onError: a[1] || (a[1] = //@ts-ignore
                  (...m) => t(c) && t(c)(...m))
                }, null, 40, re),
                e.count > 1 ? (l(), s("span", ie, u(e.count), 1)) : _("", !0),
                d.value === e.key ? (l(), s("span", ue, [
                  r("strong", null, u(t(y)(e.item)), 1),
                  r("span", ce, [
                    f(u(t(i)(e.sold ? "Sold at {t}" : "Bought at {t}", { t: t($)(e.t) })), 1),
                    e.count > 1 ? (l(), s(k, { key: 0 }, [
                      f(" · ×" + u(e.count), 1)
                    ], 64)) : _("", !0)
                  ])
                ])) : _("", !0)
              ], 42, ae))), 128)),
              o.items.some((e) => e.sold) ? (l(), s("div", de, [
                r("span", null, u(t(i)("Sold")), 1),
                (l(!0), s(k, null, b(o.items.filter((e) => e.sold), (e) => (l(), s("button", {
                  key: e.key,
                  type: "button",
                  class: h(["iv-bd-buy", { sold: e.sold, open: d.value === e.key }]),
                  "aria-label": `${t(y)(e.item)}, ${t(i)(e.sold ? "Sold at {t}" : "Bought at {t}", { t: t($)(e.t) })}`,
                  onClick: (m) => D(e.key),
                  onMouseenter: (m) => d.value = e.key,
                  onMouseleave: (m) => d.value === e.key && (d.value = ""),
                  onBlur: (m) => d.value === e.key && (d.value = "")
                }, [
                  r("img", {
                    src: t(M)(e.item),
                    alt: "",
                    onError: a[2] || (a[2] = //@ts-ignore
                    (...m) => t(c) && t(c)(...m))
                  }, null, 40, me),
                  e.count > 1 ? (l(), s("span", pe, u(e.count), 1)) : _("", !0),
                  d.value === e.key ? (l(), s("span", ke, [
                    r("strong", null, u(t(y)(e.item)), 1),
                    r("span", be, [
                      f(u(t(i)(e.sold ? "Sold at {t}" : "Bought at {t}", { t: t($)(e.t) })), 1),
                      e.count > 1 ? (l(), s(k, { key: 0 }, [
                        f(" · ×" + u(e.count), 1)
                      ], 64)) : _("", !0)
                    ])
                  ])) : _("", !0)
                ], 42, ve))), 128))
              ])) : _("", !0)
            ]),
            r("time", _e, u(t($)(o.t)), 1)
          ]))), 128))
        ])
      ])) : _("", !0),
      r("div", ye, [
        V.value.length && v.value.perks[0] ? (l(), s("section", he, [
          r("h4", ge, u(t(i)("Runes")), 1),
          (l(!0), s(k, null, b(V.value, (o, p) => (l(), s("div", {
            key: o.id,
            class: h(["iv-bd-tree", { second: p }])
          }, [
            r("p", fe, [
              r("img", {
                src: t(O)(o.id),
                alt: "",
                onError: a[3] || (a[3] = //@ts-ignore
                (...e) => t(c) && t(c)(...e))
              }, null, 40, $e),
              f(u(t(W)(o.id)), 1)
            ]),
            o.rows ? (l(!0), s(k, { key: 0 }, b(o.rows, (e, m) => (l(), s("div", {
              key: m,
              class: h(["iv-bd-slot", { keys: !p && !m }])
            }, [
              (l(!0), s(k, null, b(e, (S) => (l(), s("img", {
                key: S,
                src: t(N)(S),
                alt: t(g)(S),
                title: t(g)(S),
                class: h({ off: !q.value.has(S) }),
                onError: a[4] || (a[4] = //@ts-ignore
                (...K) => t(c) && t(c)(...K))
              }, null, 42, Se))), 128))
            ], 2))), 128)) : (l(), s("div", Be, [
              (l(!0), s(k, null, b(o.fallback, (e) => (l(), s("img", {
                key: e,
                src: t(N)(e),
                alt: t(g)(e),
                title: t(g)(e),
                onError: a[5] || (a[5] = //@ts-ignore
                (...m) => t(c) && t(c)(...m))
              }, null, 40, we))), 128))
            ]))
          ], 2))), 128)),
          v.value.shards ? (l(), s("div", Me, [
            r("div", Ee, [
              (l(!0), s(k, null, b(v.value.shards, (o, p) => (l(), s("img", {
                key: p,
                src: t(N)(o),
                alt: t(g)(o),
                title: t(g)(o),
                onError: a[6] || (a[6] = //@ts-ignore
                (...e) => t(c) && t(c)(...e))
              }, null, 40, Ie))), 128))
            ])
          ])) : _("", !0)
        ])) : _("", !0),
        r("section", Ne, [
          r("h4", Ce, u(t(i)("Items")), 1),
          r("div", Te, [
            (l(!0), s(k, null, b(t(ee)(v.value.items), (o, p) => (l(), s(k, { key: p }, [
              p === 6 && v.value.roleItem ? (l(), s("img", {
                key: 0,
                class: "role",
                src: t(M)(v.value.roleItem),
                alt: t(y)(v.value.roleItem),
                title: `${t(y)(v.value.roleItem)} · ${t(i)("Role quest reward")}`,
                onError: a[7] || (a[7] = //@ts-ignore
                (...e) => t(c) && t(c)(...e))
              }, null, 40, Le)) : _("", !0),
              o ? (l(), s("img", {
                key: 1,
                src: t(M)(o),
                alt: t(y)(o),
                title: t(y)(o),
                class: h({ trinket: p === 6 }),
                onError: a[8] || (a[8] = //@ts-ignore
                (...e) => t(c) && t(c)(...e))
              }, null, 42, De)) : (l(), s("i", {
                key: 2,
                class: h({ trinket: p === 6 })
              }, null, 2))
            ], 64))), 128))
          ]),
          r("h4", Ve, u(t(i)("Summoner spells")), 1),
          r("div", je, [
            (l(!0), s(k, null, b(v.value.spells, (o, p) => (l(), s("span", { key: p }, [
              r("img", {
                src: t(U)(o),
                alt: "",
                onError: a[9] || (a[9] = //@ts-ignore
                (...e) => t(c) && t(c)(...e))
              }, null, 40, Pe),
              f(u(t(F)(o)), 1)
            ]))), 128))
          ])
        ]),
        r("section", Re, [
          r("h4", Ue, u(t(i)("Details")), 1),
          r("dl", null, [
            (l(!0), s(k, null, b(G.value, (o) => (l(), s("div", {
              key: o.label
            }, [
              r("dt", null, u(o.label), 1),
              r("dd", null, u(o.value), 1)
            ]))), 128))
          ])
        ])
      ])
    ]));
  }
});
export {
  He as default
};
