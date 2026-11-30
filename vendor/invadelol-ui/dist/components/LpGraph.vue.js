import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
import { defineComponent as ve, useId as pe, shallowRef as b, computed as m, watchEffect as de, onMounted as fe, watch as he, onBeforeUnmount as ye, watchPostEffect as me, openBlock as u, createElementBlock as i, createElementVNode as o, toDisplayString as a, unref as n, normalizeClass as T, createCommentVNode as g, Fragment as V, createTextVNode as ge, normalizeStyle as L, renderList as J, createVNode as q } from "vue";
import { useInvadeUi as _e, useFormat as xe } from "../context.js";
import { monotone as ke } from "../curve.js";
import { signedLp as Q } from "../logic/format.js";
import { count as Me, tierColor as z, rankLabel as w } from "../logic/labels.js";
import G from "./RankCrest.vue.js";
/* empty css               */
/* empty css                 */
/* empty css                       */
/* empty css                    */
const be = { class: "iv-panel iv-pf-panel iv-pf-lpg" }, Le = { class: "iv-panel-head" }, we = {
  key: 0,
  class: "iv-seg sm"
}, Ie = {
  key: 1,
  class: "meta"
}, $e = {
  key: 0,
  class: "iv-pf-lpg-read"
}, Pe = { class: "iv-unit" }, Re = {
  key: 1,
  class: "iv-pf-lpg-chart"
}, Ee = {
  class: "iv-pf-lpg-axis",
  "aria-hidden": "true"
}, Se = ["title"], Be = ["aria-label"], De = ["viewBox"], Ne = { class: "iv-pf-lpg-guides" }, Te = ["x2", "y1", "y2"], Ve = ["d", "fill"], ze = ["d"], Ae = ["x1", "x2"], Ce = ["cx", "cy"], Fe = ["cx", "cy"], Oe = ["cx", "cy"], qe = {
  key: 2,
  class: "iv-pf-note"
}, Ge = {
  key: 3,
  class: "iv-pf-facts"
}, Ue = { key: 0 }, We = { key: 1 }, I = 120, ee = 12, He = 10, ol = /* @__PURE__ */ ve({
  __name: "LpGraph",
  props: {
    points: {},
    card: {}
  },
  setup(le) {
    const S = le, { t: s } = _e(), { date: te } = xe(), U = `iv-lpg-${pe()}`, d = b("solo"), $ = m(() => ["solo", "flex"].filter((e) => S.points.some((l) => l.queue === e)));
    de(() => {
      $.value.length && !$.value.includes(d.value) && (d.value = $.value[0]);
    });
    const f = m(() => S.points.filter((e) => e.queue === d.value)), P = m(() => f.value[f.value.length - 1]), x = m(() => d.value === "solo" ? S.card.solo : S.card.flex), k = b(260), W = b(null);
    let B;
    fe(() => {
      B = new ResizeObserver(([e]) => {
        e.contentRect.width && (k.value = Math.round(e.contentRect.width));
      });
    }), he(W, (e, l) => {
      l && B?.unobserve(l), e && B?.observe(e);
    }), ye(() => B?.disconnect());
    const oe = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"], ne = ["IV", "III", "II", "I"];
    function ae(e, l) {
      if (e >= 2800) {
        const _ = e - 2800;
        return { tier: "MASTER", label: _ ? String(_) : "", name: _ ? `${_} ${s("LP")}` : `${w({ tier: "MASTER", division: "", lp: 0 }, !1, s)}+` };
      }
      const t = oe[Math.floor(e / 400)] ?? "IRON", y = l ? "" : ne[Math.floor(e % 400 / 100)] ?? "IV";
      return { tier: t, label: y, name: w({ tier: t, division: y, lp: 0 }, !1, s) };
    }
    const v = m(() => {
      const e = f.value;
      if (e.length < 2) return null;
      const l = e.map((c) => c.value), t = Math.min(...l), y = Math.max(...l), _ = Math.max(y - t, 60) * 0.3, O = Math.max(0, t - _), D = y + _, N = [100, 400, 800, 1600].find((c) => Math.floor(D / c) - Math.ceil(O / c) < 3) ?? 2800, K = k.value, re = (c) => 4 + c * (K - 10) / (e.length - 1), X = (c) => ee + (D - c) * (I - ee - He) / (D - O), Y = [];
      for (let c = Math.ceil(O / N) * N; c <= D; c += N) Y.push({ y: X(c), ...ae(c, N >= 400) });
      const E = e.map((c, ce) => [re(ce), X(c.value)]), j = ke(E);
      return { right: K, guides: Y, dots: E, line: j, area: `${j}L${E[E.length - 1][0].toFixed(1)} ${I}L${E[0][0].toFixed(1)} ${I}Z` };
    }), p = b(null), h = m(() => f.value.length - 1);
    function H(e) {
      const l = v.value;
      if (!l) return;
      const t = e.currentTarget.getBoundingClientRect(), y = (e.clientX - t.left) / t.width * k.value;
      p.value = Math.max(0, Math.min(h.value, Math.round((y - 2) / (l.right - 4) * h.value)));
    }
    let Z = !1;
    function se(e) {
      Z = e.pointerType === "touch", H(e);
    }
    function ue() {
      Z || (p.value = null);
    }
    function ie(e) {
      const l = p.value ?? h.value;
      if (e.key === "ArrowLeft") p.value = Math.max(0, l - 1);
      else if (e.key === "ArrowRight") p.value = Math.min(h.value, l + 1);
      else if (e.key === "Home") p.value = 0;
      else if (e.key === "End") p.value = h.value;
      else if (e.key === "Escape") p.value = null;
      else return;
      e.preventDefault();
    }
    const r = m(() => {
      const e = p.value, l = f.value[e ?? -1];
      if (e === null || !l || !v.value) return null;
      const [t, y] = v.value.dots[e];
      return {
        point: l,
        x: t,
        y,
        change: e > 0 ? Math.round(l.value - f.value[e - 1].value) : null,
        // Beside the point, on the side with room, and never past the graph's edges.
        style: { left: `${Math.max(0, Math.min(t > v.value.right / 2 ? t - C.value - 10 : t + 10, k.value - C.value))}px` }
      };
    }), A = b(null), C = b(0);
    me(() => {
      r.value && A.value && (C.value = A.value.offsetWidth);
    });
    const R = m(() => {
      const e = f.value;
      return e.length > 1 ? { lp: Math.round(e[e.length - 1].value - e[0].value), since: e[0].t } : null;
    }), M = m(() => {
      const e = f.value;
      return e.length < 2 ? null : e.reduce((l, t) => t.value > l.value ? t : l);
    }), F = (e, l = !1) => te(e, { day: "numeric", month: "short", ...l ? { hour: "2-digit", minute: "2-digit" } : {} });
    return (e, l) => (u(), i("section", be, [
      o("header", Le, [
        o("h3", null, a(n(s)("LP history")), 1),
        $.value.length > 1 ? (u(), i("div", we, [
          o("button", {
            type: "button",
            class: T({ on: d.value === "solo" }),
            onClick: l[0] || (l[0] = (t) => d.value = "solo")
          }, a(n(s)("Solo/Duo")), 3),
          o("button", {
            type: "button",
            class: T({ on: d.value === "flex" }),
            onClick: l[1] || (l[1] = (t) => d.value = "flex")
          }, a(n(s)("Flex")), 3)
        ])) : $.value.length ? (u(), i("span", Ie, a(d.value === "solo" ? n(s)("Solo/Duo") : n(s)("Flex")), 1)) : g("", !0)
      ]),
      P.value ? (u(), i("p", $e, [
        R.value ? (u(), i(V, { key: 0 }, [
          o("b", {
            class: T(R.value.lp > 0 ? "up" : R.value.lp < 0 ? "down" : "")
          }, [
            ge(a(n(Q)(R.value.lp)), 1),
            o("span", Pe, a(n(s)("LP")), 1)
          ], 2),
          o("small", null, a(n(s)("since {date}", { date: F(R.value.since) })) + " · " + a(n(Me)(f.value.length - 1, "changes", n(s))), 1)
        ], 64)) : (u(), i(V, { key: 1 }, [
          o("b", {
            style: L({ color: n(z)(P.value.tier) })
          }, a(n(w)(P.value, !1, n(s))), 5),
          o("small", null, a(P.value.lp) + " " + a(n(s)("LP")) + " · " + a(F(P.value.t, !0)), 1)
        ], 64))
      ])) : g("", !0),
      v.value ? (u(), i("div", Re, [
        o("div", Ee, [
          (u(!0), i(V, null, J(v.value.guides, (t) => (u(), i("span", {
            key: t.y,
            style: L({ top: `${t.y}px` }),
            title: t.name
          }, [
            q(G, {
              tier: t.tier,
              size: 20
            }, null, 8, ["tier"]),
            o("b", {
              style: L({ color: n(z)(t.tier) })
            }, a(t.label), 5)
          ], 12, Se))), 128))
        ]),
        o("div", {
          ref_key: "plot",
          ref: W,
          class: "iv-pf-lpg-plot",
          tabindex: "0",
          role: "img",
          "aria-label": n(s)("LP history"),
          onKeydown: ie,
          onBlur: l[2] || (l[2] = (t) => p.value = null)
        }, [
          (u(), i("svg", {
            viewBox: `0 0 ${k.value} ${I}`,
            height: I,
            "aria-hidden": "true",
            onPointerdown: se,
            onPointermove: H,
            onPointerleave: ue
          }, [
            o("defs", null, [
              o("linearGradient", {
                id: U,
                x1: "0",
                x2: "0",
                y1: "0",
                y2: "1"
              }, [...l[3] || (l[3] = [
                o("stop", {
                  offset: "0",
                  "stop-color": "var(--brand)",
                  "stop-opacity": "0.2"
                }, null, -1),
                o("stop", {
                  offset: "1",
                  "stop-color": "var(--brand)",
                  "stop-opacity": "0"
                }, null, -1)
              ])])
            ]),
            o("g", Ne, [
              (u(!0), i(V, null, J(v.value.guides, (t) => (u(), i("line", {
                key: t.y,
                x1: "0",
                x2: k.value,
                y1: t.y,
                y2: t.y
              }, null, 8, Te))), 128))
            ]),
            o("path", {
              d: v.value.area,
              fill: `url(#${U})`
            }, null, 8, Ve),
            o("path", {
              d: v.value.line,
              class: "iv-pf-lpg-line"
            }, null, 8, ze),
            r.value ? (u(), i("line", {
              key: 0,
              x1: r.value.x,
              x2: r.value.x,
              y1: "0",
              y2: I,
              class: "iv-pf-lpg-cross"
            }, null, 8, Ae)) : g("", !0),
            o("circle", {
              cx: v.value.dots[h.value][0],
              cy: v.value.dots[h.value][1],
              r: "8",
              class: "iv-pf-lpg-halo"
            }, null, 8, Ce),
            o("circle", {
              cx: v.value.dots[h.value][0],
              cy: v.value.dots[h.value][1],
              r: "3.5",
              class: "iv-pf-lpg-dot"
            }, null, 8, Fe),
            r.value ? (u(), i("circle", {
              key: 1,
              cx: r.value.x,
              cy: r.value.y,
              r: "3.5",
              class: "iv-pf-lpg-dot"
            }, null, 8, Oe)) : g("", !0)
          ], 40, De)),
          r.value ? (u(), i("p", {
            key: 0,
            ref_key: "tip",
            ref: A,
            class: "iv-pf-lpg-tip",
            style: L(r.value.style)
          }, [
            o("span", null, a(F(r.value.point.t, !0)), 1),
            o("b", null, a(n(w)(r.value.point, !1, n(s))) + " " + a(r.value.point.lp) + " " + a(n(s)("LP")), 1),
            r.value.change !== null ? (u(), i("span", {
              key: 0,
              class: T(r.value.change > 0 ? "up" : r.value.change < 0 ? "down" : "")
            }, a(n(Q)(r.value.change)), 3)) : g("", !0)
          ], 4)) : g("", !0)
        ], 40, Be)
      ])) : (u(), i("p", qe, a(n(s)("Your LP history builds up as you play ranked games with Invade running.")), 1)),
      M.value || x.value?.previous ? (u(), i("dl", Ge, [
        M.value ? (u(), i("div", Ue, [
          o("dt", null, a(n(s)("Peak")), 1),
          o("dd", null, [
            q(G, {
              tier: M.value.tier,
              size: 18
            }, null, 8, ["tier"]),
            o("b", {
              style: L({ color: n(z)(M.value.tier) })
            }, a(n(w)(M.value, !1, n(s))), 5),
            o("span", null, a(M.value.lp) + " " + a(n(s)("LP")), 1)
          ])
        ])) : g("", !0),
        x.value?.previous ? (u(), i("div", We, [
          o("dt", null, a(n(s)("Last season")), 1),
          o("dd", null, [
            q(G, {
              tier: x.value.previous,
              size: 18
            }, null, 8, ["tier"]),
            o("b", {
              style: L({ color: n(z)(x.value.previous) })
            }, a(n(w)({ ...x.value, tier: x.value.previous, division: "" }, !1, n(s))), 5)
          ])
        ])) : g("", !0)
      ])) : g("", !0)
    ]));
  }
});
export {
  ol as default
};
