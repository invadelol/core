import '../styles/base.css';
import './ProTag.css';
import { defineComponent as d, shallowRef as f, watch as v, computed as i, openBlock as r, createBlock as h, normalizeClass as g, withCtx as k, createElementBlock as m, createCommentVNode as c, createElementVNode as p, toDisplayString as l, unref as y } from "vue";
import { useInvadeUi as _ } from "../context.js";
import w from "./Link.vue.js";
/* empty css                 */
const C = ["src"], $ = { class: "iv-pro-tag" }, x = { key: 1 }, V = /* @__PURE__ */ d({
  __name: "ProTag",
  props: {
    pro: {}
  },
  setup(o) {
    const e = o, { t: n } = _(), t = f(!1);
    v(() => e.pro.photo, () => t.value = !1);
    const a = i(() => t.value ? null : e.pro.photo), u = i(() => n("Pro player: {name}", { name: e.pro.team ? `${e.pro.name}, ${e.pro.team}` : e.pro.name }));
    return (B, s) => (r(), h(w, {
      class: g(["iv-pro", { "iv-pro-pic": !!a.value }]),
      to: { kind: "pro", slug: o.pro.slug },
      title: u.value
    }, {
      default: k(() => [
        a.value ? (r(), m("img", {
          key: 0,
          src: a.value,
          alt: "",
          width: "18",
          height: "18",
          loading: "lazy",
          decoding: "async",
          onError: s[0] || (s[0] = (E) => t.value = !0)
        }, null, 40, C)) : c("", !0),
        p("span", $, l(y(n)("Pro")), 1),
        p("b", null, l(o.pro.name), 1),
        o.pro.team ? (r(), m("small", x, l(o.pro.team), 1)) : c("", !0)
      ]),
      _: 1
    }, 8, ["class", "to", "title"]));
  }
});
export {
  V as default
};
