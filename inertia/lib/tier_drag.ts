/**
 * Dragging a champion on a tier list with a mouse, a pen or a finger, over markup that says what
 * is what: `data-champion` on a portrait, `data-tier-row` (the row's key) on a row, and
 * `data-tier-picker` on the picker. A mouse drags after a few pixels; a finger holds first, so the
 * page still scrolls and a tap is still a tap.
 */
export interface DragSpot {
  /** The row's key, and the place among its other champions. */
  row: number
  index: number
}
export interface DragState {
  champion: number
  /** The pointer, and the portrait's size and picture. */
  x: number
  y: number
  size: number
  src: string
  /** From the board (not the picker). */
  placed: boolean
  /** Where it would land: a place, off the board, or nowhere. */
  spot: DragSpot | 'out' | null
}

const MOUSE_PX = 5
const HOLD_MS = 220
const HOLD_SLACK_PX = 9
/** The page scrolls by itself this near the top and the bottom of the window. */
const EDGE_PX = 72

/** The place a pointer at (`x`, `y`) means among the portraits' boxes, in reading order. */
export function indexAt(
  boxes: { left: number; right: number; top: number; bottom: number }[],
  x: number,
  y: number
) {
  let index = 0
  for (const box of boxes) {
    if (y > box.bottom + 4) index++
    else if (y >= box.top - 4 && x > (box.left + box.right) / 2) index++
    else break
  }
  return index
}

export function tierDrag(options: {
  change: (state: DragState | null) => void
  drop: (champion: number, spot: DragSpot | 'out') => void
}) {
  let state: DragState | null = null
  let start: { x: number; y: number; id: number; el: HTMLElement; touch: boolean } | null = null
  let hold: ReturnType<typeof setTimeout> | null = null
  let frame = 0
  /** The click a mouse sends after a drag is not one. */
  let swallow = false

  function spotAt(x: number, y: number): DragState['spot'] {
    const under = document.elementFromPoint(x, y)
    const row = under?.closest<HTMLElement>('[data-tier-row]')
    if (row && state) {
      const others = [...row.querySelectorAll<HTMLElement>('[data-champion]')].filter(
        (el) => el.dataset.champion !== String(state!.champion)
      )
      return {
        row: Number(row.dataset.tierRow),
        index: indexAt(
          others.map((el) => el.getBoundingClientRect()),
          x,
          y
        ),
      }
    }
    return state?.placed && under?.closest('[data-tier-picker]') ? 'out' : null
  }

  function begin(x: number, y: number) {
    if (!start) return
    const { el } = start
    const img = el.querySelector('img')
    state = {
      champion: Number(el.dataset.champion),
      x,
      y,
      size: img?.getBoundingClientRect().width || 48,
      src: img?.currentSrc || img?.src || '',
      placed: Boolean(el.closest('[data-tier-row]')),
      spot: null,
    }
    if (start.touch) navigator.vibrate?.(8)
    document.documentElement.classList.add('tier-dragging')
    move(x, y)
    frame = requestAnimationFrame(scroll)
  }

  function move(x: number, y: number) {
    if (!state) return
    state = { ...state, x, y }
    state.spot = spotAt(x, y)
    options.change(state)
  }

  function scroll() {
    if (!state) return
    const { x, y } = state
    const by = y < EDGE_PX ? y - EDGE_PX : y > innerHeight - EDGE_PX ? y - innerHeight + EDGE_PX : 0
    if (by) {
      scrollBy(0, Math.max(-16, Math.min(16, by / 4)))
      move(x, y)
    }
    frame = requestAnimationFrame(scroll)
  }

  function onMove(event: PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    const { clientX: x, clientY: y } = event
    if (state) return move(x, y)
    const far = Math.hypot(x - start.x, y - start.y)
    if (start.touch) {
      // Moved before the hold: the finger scrolls.
      if (far > HOLD_SLACK_PX) stop()
    } else if (far > MOUSE_PX) begin(x, y)
  }

  function onUp(event: PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    const done = state
    if (done) {
      swallow = true
      setTimeout(() => (swallow = false), 0)
    }
    stop()
    if (done?.spot && event.type === 'pointerup') options.drop(done.champion, done.spot)
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && state) {
      event.preventDefault()
      stop()
    }
  }
  /** A finger that holds a champion moves it, not the page. */
  const onTouch = (event: TouchEvent) => {
    if (state && event.cancelable) event.preventDefault()
  }
  const onClick = (event: MouseEvent) => {
    if (!swallow) return
    swallow = false
    event.preventDefault()
    event.stopPropagation()
  }
  const onMenu = (event: Event) => {
    if (start?.touch) event.preventDefault()
  }

  function stop() {
    if (hold) clearTimeout(hold)
    hold = null
    cancelAnimationFrame(frame)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    window.removeEventListener('keydown', onKey, true)
    document.documentElement.classList.remove('tier-dragging')
    start = null
    if (state) {
      state = null
      options.change(null)
    }
  }

  return {
    /** The editor's own `pointerdown`. */
    down(event: PointerEvent) {
      if (start || event.button !== 0 || !event.isPrimary) return
      const el = (event.target as HTMLElement).closest<HTMLElement>('[data-champion]')
      if (!el) return
      start = {
        x: event.clientX,
        y: event.clientY,
        id: event.pointerId,
        el,
        touch: event.pointerType === 'touch',
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
      window.addEventListener('keydown', onKey, true)
      if (start.touch) hold = setTimeout(() => start && begin(start.x, start.y), HOLD_MS)
    },
    /** Listens on the editor from the start: a page only lets a touch be held from its first move. */
    attach(root: HTMLElement) {
      root.addEventListener('touchmove', onTouch, { passive: false })
      root.addEventListener('click', onClick, true)
      root.addEventListener('contextmenu', onMenu)
    },
    detach(root: HTMLElement) {
      stop()
      root.removeEventListener('touchmove', onTouch)
      root.removeEventListener('click', onClick, true)
      root.removeEventListener('contextmenu', onMenu)
    },
  }
}

/**
 * The element an arrow key means from `from` among `all` (portraits that wrap into lines): the
 * next or previous one, or the nearest one on the line above or below.
 */
export function neighbour(all: HTMLElement[], from: HTMLElement, key: string): HTMLElement | null {
  const at = all.indexOf(from)
  if (key === 'ArrowRight') return all[at + 1] ?? null
  if (key === 'ArrowLeft') return all[at - 1] ?? null
  if (key === 'Home') return all[0] ?? null
  if (key === 'End') return all[all.length - 1] ?? null
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null
  const box = from.getBoundingClientRect()
  const middle = (box.left + box.right) / 2
  let best: { el: HTMLElement; line: number; off: number } | null = null
  for (const el of all) {
    const b = el.getBoundingClientRect()
    const line = key === 'ArrowDown' ? b.top - box.bottom : box.top - b.bottom
    if (line < -4) continue
    const off = Math.abs((b.left + b.right) / 2 - middle)
    if (!best || line < best.line - 8 || (line < best.line + 8 && off < best.off)) {
      best = { el, line, off }
    }
  }
  return best?.el ?? null
}
