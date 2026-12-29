import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/**
 * The landing pages' scroll motion (DESIGN.md §9), for everything under `root`:
 *
 * - `[data-mo]` rises into place the first time it comes into view (`data-mo="zoom"` scales up,
 *   `data-mo="mask"` slides its first child up through its own box). `--d` staggers siblings.
 * - `[data-count]` counts up to its own text when it comes into view (the server renders the final
 *   figure, so a page without JavaScript or with reduced motion reads the same).
 * - `[data-scrub]` gets `--p`, from 0 when its top enters the bottom of the screen to 1 when it
 *   reaches `data-scrub` × the screen's height from the top (0.3 by default), and `[data-pin]` gets
 *   `--p` across its own height while its sticky child stays on screen. One requestAnimationFrame
 *   per scroll, transforms and opacity only.
 *
 * What is on screen when the page wakes up stays as the server drew it: `.in` goes on before `.mo`
 * hides the rest, in the same frame, so nothing flashes. With reduced motion nothing moves.
 */
export function useLandingMotion(root: Ref<HTMLElement | null>) {
  let io: IntersectionObserver | null = null
  let frame = 0
  let onScroll: (() => void) | null = null

  onMounted(() => {
    const el = root.value
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const vh = window.innerHeight
    const items = [...el.querySelectorAll<HTMLElement>('[data-mo], [data-count]')]
    const waiting: HTMLElement[] = []
    for (const item of items) {
      const r = item.getBoundingClientRect()
      if (r.top < vh * 0.94 && r.bottom > 0) item.classList.add('in')
      else waiting.push(item)
    }
    el.classList.add('mo')

    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          const t = e.target as HTMLElement
          t.classList.add('in')
          if (t.hasAttribute('data-count')) countUp(t)
          io?.unobserve(t)
        }
      },
      { rootMargin: '0px 0px -10% 0px' }
    )
    for (const item of waiting) {
      if (item.hasAttribute('data-count')) item.dataset.final = item.textContent ?? ''
      io.observe(item)
    }

    const scrubs = [...el.querySelectorAll<HTMLElement>('[data-scrub]')]
    const pins = [...el.querySelectorAll<HTMLElement>('[data-pin]')]
    if (!scrubs.length && !pins.length) return
    const update = () => {
      frame = 0
      const h = window.innerHeight
      for (const s of scrubs) {
        const top = s.getBoundingClientRect().top
        const end = h * (Number(s.dataset.scrub) || 0.3)
        s.style.setProperty('--p', clamp((h - top) / (h - end)).toFixed(4))
      }
      for (const p of pins) {
        // Pinned only where its stage is sticky (wide screens); elsewhere everything shows.
        const stage = p.firstElementChild
        const sticky = stage && getComputedStyle(stage).position === 'sticky'
        const r = p.getBoundingClientRect()
        const run = r.height - h
        p.style.setProperty('--p', sticky && run > 0 ? clamp(-r.top / run).toFixed(4) : '1')
      }
    }
    onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
  })

  onBeforeUnmount(() => {
    io?.disconnect()
    if (frame) cancelAnimationFrame(frame)
    if (onScroll) {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  })
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))

/**
 * Counts the figure in an element's text up from zero, keeping what is around it ("12M+", "+3",
 * "1.2M"): the first number in the text runs, with its decimals, over 1.1 s.
 */
function countUp(el: HTMLElement) {
  const final = el.dataset.final ?? el.textContent ?? ''
  const m = final.match(/(\d+(?:[.,]\d+)?)/)
  if (!m || m.index === undefined) return
  const target = Number(m[1].replace(',', '.'))
  const decimals = m[1].split(/[.,]/)[1]?.length ?? 0
  const sep = m[1].includes(',') ? ',' : '.'
  const before = final.slice(0, m.index)
  const after = final.slice(m.index + m[1].length)
  const start = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / 1100)
    const eased = 1 - Math.pow(1 - t, 3)
    const v = (target * eased).toFixed(decimals).replace('.', sep)
    el.textContent = before + v + after
    if (t < 1) requestAnimationFrame(step)
    else el.textContent = final
  }
  requestAnimationFrame(step)
}
