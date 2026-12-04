// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

import { boxOf, childrenOf, rectsOf, shadowed } from './dom'
import type { Scroller } from './scroller'
import type { Track } from './track'
import { SCROLLS, lengthOf } from './target'

/**
 * A place a snapping scroller may rest along one axis, read from the page's CSS as the browser reads it: one position (`from` and
 * `to` the same), or a stretch it may rest anywhere in (an area longer than the visible area may be read from end to end). `stop`
 * is `scroll-snap-stop: always`: a movement may not pass over it.
 */
export interface Spot {
  from: number
  to: number
  stop: boolean
}

/** How a scroller snaps: whether every rest must be on a snap point (`mandatory`), and along which axes. */
export interface SnapType {
  strict: boolean
  x: boolean
  y: boolean
}

// A proximity snap point within this share of the visible area pulls a rest onto it. Browsers reach 0.3 (Firefox, Safari) or a
// third (Chrome) of it; the farthest of them is taken, so once a glide rests no browser snaps it somewhere else.
const PROXIMITY = 1 / 3

// Within this far of a position, in pixels, a rest counts as at it: less than the half pixel a browser rounds to.
const NEAR = 0.5

/**
 * How a scroller snaps, from its `scroll-snap-type` and writing mode, or null when it does not, or does so in a vertical writing mode
 * (where the browser's own snapping stands).
 */
export function snapTypeOf(type: string, root: Element): SnapType | null {
  const words = type.split(' ')
  if (!type || words[0] === 'none' || getComputedStyle(root).writingMode !== 'horizontal-tb') return null
  const axis = words[0]
  return {
    strict: words[1] === 'mandatory',
    x: axis === 'x' || axis === 'inline' || axis === 'both',
    y: axis === 'y' || axis === 'block' || axis === 'both',
  }
}

/**
 * Every place the scroller may rest along its axis, from the `scroll-snap-align` of the elements it holds (those whose nearest
 * scrolling ancestor it is), their `scroll-margin` and its own `scroll-padding`. `drawnOffset` says how far an element is
 * drawn from where the browser alone puts it, so a measurement mid-glide is exact.
 */
export function spotsOf(scroller: Scroller, drawnOffset: (element: Element) => number): Spot[] {
  const { root, horizontal, reversed } = scroller
  const style = getComputedStyle(root)
  const viewport = scroller.viewport
  const [start, end] = sides(horizontal, reversed)
  // CSS "start" and "end" follow the writing mode. A flex box laid out in reverse counts from the other end than that, so there an
  // area aligned at its start is one aligned at the end Svifa counts toward
  const swapped = reversed !== (horizontal && style.direction === 'rtl')
  const padStart = lengthOf(style[`scrollPadding${start}`], viewport)
  const port = viewport - padStart - lengthOf(style[`scrollPadding${end}`], viewport)
  const limit = scroller.measure()
  const position = scroller.position
  const edge = scroller.edge
  // how far a point on the screen is from the start of the scroller's content along its axis
  const along = (point: number, shift: number) => position + (reversed ? edge - point : point - shift - edge)
  const spots: Spot[] = []

  // the elements as the page draws them: each one's children, and those of its open shadow root, where a component draws its own
  const visit = (parent: Element | ShadowRoot) => {
    for (const element of childrenOf(parent)) {
      const own = getComputedStyle(element)
      if (own.display === 'none') continue
      const inside = shadowed(element) ? null : element.shadowRoot
      if (own.display === 'contents') {
        visit(element)
        if (inside) visit(inside)
        continue
      }
      let align = alignOf(own.scrollSnapAlign, horizontal)
      if (swapped) align = align === 'start' ? 'end' : align === 'end' ? 'start' : align
      // an element with no box (a component's child that no slot shows) is not drawn, so it is no snap area
      if (align !== 'none' && own.position !== 'fixed' && rectsOf(element).length > 0) {
        const box = boxOf(element)
        const shift = drawnOffset(element)
        const [near, far] = horizontal ? [box.left, box.right] : [box.top, box.bottom]
        const areaStart = along(reversed ? far : near, shift) - marginOf(own, start)
        const areaEnd = along(reversed ? near : far, shift) + marginOf(own, end)
        spots.push(spotOf(areaStart, areaEnd, align, padStart, port, limit, own.scrollSnapStop === 'always'))
      }
      // what an element of its own scrolls snaps to that element, not to this scroller
      if (SCROLLS.includes(own.overflowX) || SCROLLS.includes(own.overflowY)) continue
      visit(element)
      if (inside) visit(inside)
    }
  }
  visit(root)
  return spots
}

// Where an area puts the scroller: aligned in the snapport (the visible area less scroll-padding) as its align says, or, when the area
// is longer than the snapport, anywhere from its start at the snapport's start to its end at the snapport's end. Kept to what the
// scroller can reach, as the browser keeps it.
function spotOf(start: number, end: number, align: string, padStart: number, port: number, limit: number, stop: boolean): Spot {
  const clamp = (position: number) => Math.min(Math.max(position, 0), limit)
  if (end - start > port) return { from: clamp(start - padStart), to: clamp(end - padStart - port), stop }
  const at = align === 'start' ? start - padStart : align === 'end' ? end - padStart - port : (start + end - port) / 2 - padStart
  return { from: clamp(at), to: clamp(at), stop }
}

// An area's scroll-margin at one edge.
function marginOf(style: CSSStyleDeclaration, edge: 'Top' | 'Bottom' | 'Left' | 'Right') {
  return Number.parseFloat(style[`scrollMargin${edge}`]) || 0
}

/** The position within `spot` nearest `at`. */
const within = (spot: Spot, at: number) => Math.min(Math.max(at, spot.from), spot.to)

/** The place nearest `at` where the scroller may rest, or null when there is none. */
export function nearest(spots: readonly Spot[], at: number): number | null {
  let best: number | null = null
  for (const spot of spots) {
    const place = within(spot, at)
    if (best === null || Math.abs(place - at) < Math.abs(best - at)) best = place
  }
  return best
}

/**
 * The place nearest `at` among those beyond `from` toward `way` (1 toward the end, -1 toward the start), or null when there is none
 * that way.
 */
export function ahead(spots: readonly Spot[], from: number, at: number, way: 1 | -1): number | null {
  let best: number | null = null
  for (const spot of spots) {
    let place = within(spot, at)
    if ((place - from) * way <= NEAR) {
      // the part of the spot beyond `from`, if it reaches that far
      place = way > 0 ? Math.max(spot.from, from + NEAR) : Math.min(spot.to, from - NEAR)
      if (place > spot.to || place < spot.from) continue
    }
    if (best === null || Math.abs(place - at) < Math.abs(best - at)) best = place
  }
  return best
}

/**
 * Where a movement from `from` to `to` has to stop instead: the first `scroll-snap-stop: always` place passed over on the way, or
 * `to` itself when it passes over none.
 */
export function stopOn(spots: readonly Spot[], from: number, to: number): number {
  const way = to > from ? 1 : -1
  let stop = to
  for (const spot of spots) {
    if (!spot.stop) continue
    const place = way > 0 ? spot.from : spot.to
    if ((place - from) * way > NEAR && (stop - place) * way > NEAR) stop = place
  }
  return stop
}

/**
 * The places a movement from `from` toward `way` could rest at, nearest first: every snap position beyond it, and for an area it may
 * rest anywhere in, the first place of it beyond `from` and its far end.
 */
export function placesAhead(spots: readonly Spot[], from: number, way: 1 | -1): number[] {
  const places: number[] = []
  const add = (place: number) => {
    const distance = (place - from) * way
    if (distance < NEAR || places.some((each) => same(each, place))) return
    let at = places.length
    while (at > 0 && (places[at - 1] - from) * way > distance) at--
    places.splice(at, 0, place)
  }
  for (const spot of spots) {
    add(spot.from)
    add(spot.to)
    const first = from + 2 * NEAR * way
    if (first > spot.from && first < spot.to) add(first)
  }
  return places
}

/** Whether a proximity snap place is near enough `at` to pull a rest onto it. */
export const inReach = (place: number, at: number, viewport: number): boolean => Math.abs(place - at) <= viewport * PROXIMITY

/** Whether two positions are the same place to rest at. */
export const same = (a: number, b: number): boolean => Math.abs(a - b) < NEAR

// The edges of an axis the scroller counts from and toward, as CSS property suffixes: a reversed one counts from its right or bottom.
function sides(horizontal: boolean, reversed: boolean) {
  const [near, far] = horizontal ? (['Left', 'Right'] as const) : (['Top', 'Bottom'] as const)
  return reversed ? ([far, near] as const) : ([near, far] as const)
}

// A scroll-snap-align value's keyword for one axis: the first value is the block axis (up and down here), the second, or the only
// one, the inline axis.
function alignOf(value: string, horizontal: boolean) {
  const [block, inline = block] = (value || 'none').split(' ')
  return horizontal ? inline : block
}

// A turn of the wheel that comes this long after the one before it (in milliseconds) begins a new movement of the wheel: a trackpad
// sends its turns a frame apart all through a swipe, a mouse wheel spun on sends its notches closer than this.
const RUN_GAP = 120

/** What a snapping turn asks of the scroller: how far an element is drawn from its place, and where the browser rests a place. */
export interface Snapper {
  offset(element: Element, area: Scroller): number
  rest(track: Track, place: number): number
}

// The nearest place beyond `from` toward `way` where the browser would rest the scroller, or null when it would rest it at none.
const restAhead = (track: Track, from: number, way: 1 | -1, snapper: Snapper) => {
  for (const place of placesAhead(track.spots, from, way).slice(0, 8)) {
    const rest = snapper.rest(track, place)
    if ((rest - from) * way >= 0.5) return rest
  }
  return null
}

/**
 * A turn of the wheel on an axis Svifa snaps. The scroller goes where the wheel would take it without snapping (`free`), and rests
 * where the browser would rest it there. With mandatory snapping, that is the snap place nearest `free`; and when a movement of the
 * wheel begins (from rest, or after a pause) without getting the scroller past the place it is at or heading to, the next place on,
 * so one notch or one trackpad swipe moves one place. With proximity snapping, it is `free` itself unless a place is within reach of
 * it; then it is a place too (the browser would put it on the nearest one once snapping is back on), the one nearest `free` ahead of
 * where the movement began, so a small turn moves on rather than back. It never goes back against the wheel, nor past a place with
 * scroll-snap-stop: always. `jumped`: the glide under way came from scrollTo. Returns the place, and whether the scroller is at its
 * end this way (resting, with nowhere further to go).
 */
export const snapTurn = (
  track: Track,
  by: number,
  limit: number,
  strict: boolean,
  time: number,
  jumped: boolean,
  snapper: Snapper
): { goal: number; end: boolean } => {
  const fresh = !track.motion || jumped || time - track.turned > RUN_GAP
  const anchor = jumped ? track.value : track.goal
  track.turned = time
  if (fresh) {
    track.spots = spotsOf(track.area, (element) => snapper.offset(element, track.area))
    track.rests.clear()
    track.free = track.start = anchor
  }
  if (by === 0) return { goal: anchor, end: false }
  const spots = track.spots
  const way = by > 0 ? 1 : -1
  const free = (track.free = Math.min(Math.max(track.free + by, 0), limit))
  let goal = free
  if (strict) {
    goal = nearest(spots, free) ?? free
    const next = fresh && (goal - anchor) * way < 0.5 ? ahead(spots, anchor, anchor, way) : null
    if (next !== null) goal = track.free = next
  } else {
    const near = nearest(spots, free)
    if (near !== null && inReach(near, free, track.area.viewport)) goal = ahead(spots, track.start, free, way) ?? near
  }
  // a scroll-snap-stop place holds the whole movement of the wheel, not only its latest turn
  goal = stopOn(spots, track.start, goal)
  // The browser has the last word, so that once snapping is back on it leaves the scroller where it rests (browsers differ, most of
  // all over areas longer than the visible area). A place it would not rest beyond `anchor` gives way to the next it would.
  if ((goal - anchor) * way >= 0.5) {
    const rest = snapper.rest(track, goal)
    goal = (rest - anchor) * way >= 0.5 ? rest : (restAhead(track, anchor, way, snapper) ?? anchor)
  }
  if ((goal - anchor) * way < 0) goal = anchor
  const resting = same(goal, anchor) && same(track.value, anchor)
  const further = strict ? ahead(spots, anchor, anchor, way) !== null : way > 0 ? track.value < limit - 0.5 : track.value > 0.5
  return { goal, end: resting && !further }
}
