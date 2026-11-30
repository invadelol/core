import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as k, useModel as y, computed as d, openBlock as c, createElementBlock as u, createElementVNode as o, toDisplayString as a, unref as t, Fragment as C, renderList as b, normalizeClass as M, createVNode as N, normalizeStyle as w, createCommentVNode as x, mergeModels as S } from "vue";
import { useInvadeUi as V, useFormat as $ } from "../context.js";
import { count as _, positionName as h } from "../logic/labels.js";
import z from "./RoleIcon.vue.js";
/* empty css                 */
/* empty css                       */
/* empty css                    */
const B = {
  key: 0,
  class: "iv-pf-ground iv-pf-roles"
}, E = { class: "iv-pf-ground-head" }, F = { class: "meta" }, R = ["aria-pressed", "title", "onClick"], q = { class: "iv-pf-role-name" }, D = { class: "iv-pf-share" }, I = { class: "iv-pf-role-n" }, L = { class: "iv-pf-role-pct" }, O = /* @__PURE__ */ k({
  __name: "RolesPanel",
  props: /* @__PURE__ */ S({
    lanes: {}
  }, {
    role: { required: !0 },
    roleModifiers: {}
  }),
  emits: ["update:role"],
  setup(m) {
    const i = m, r = y(m, "role"), { t: l } = V(), { pct: f } = $(), p = d(() => {
      const s = i.lanes.reduce((n, [, e]) => n + e, 0);
      return i.lanes.map(([n, e]) => ({ lane: n, n: e, share: s ? e / s : 0 }));
    }), v = d(() => i.lanes.reduce((s, [, n]) => s + n, 0)), g = (s) => r.value = r.value === s ? "" : s;
    return (s, n) => p.value.length ? (c(), u("section", B, [
      o("header", E, [
        o("h3", null, a(t(l)("Roles")), 1),
        o("span", F, a(t(_)(v.value, "games", t(l))), 1)
      ]),
      o("ul", null, [
        (c(!0), u(C, null, b(p.value, (e) => (c(), u("li", {
          key: e.lane
        }, [
          o("button", {
            type: "button",
            class: M({ on: r.value === e.lane }),
            "aria-pressed": r.value === e.lane,
            title: t(l)("Show only {role} games", { role: t(h)(e.lane, t(l)) }),
            onClick: (P) => g(e.lane)
          }, [
            N(z, {
              lane: e.lane
            }, null, 8, ["lane"]),
            o("span", q, a(t(h)(e.lane, t(l))), 1),
            o("i", D, [
              o("b", {
                style: w({ width: `${Math.max(2, e.share * 100)}%` })
              }, null, 4)
            ]),
            o("span", I, a(t(_)(e.n, "games", t(l))), 1),
            o("b", L, a(t(f)(e.share)), 1)
          ], 10, R)
        ]))), 128))
      ])
    ])) : x("", !0);
  }
});
export {
  O as default
};
