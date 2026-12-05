// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// A turn of the wheel or a move on a trackpad, in pixels, and whether an element inside the scroller should take it instead.

import { complain, EDITABLE, SCROLLING, shadowed } from './dom'
import { finiteOr } from './options'
import { reversedAlong } from './scroller'
import type { Track } from './track'
import type { Movement, TunableOptions } from './types'

// One notch of a mouse wheel scrolls three lines. Chrome and Safari report a notch as 100 pixels, Firefox as 3 lines; a line of 100/3
// pixels makes a notch the same distance in every browser.
const LINE = 100 / 3

/** The wheel event's movement in pixels on each axis, whatever unit the browser reported it in. */
export function wheelDelta(event: WheelEvent, page: { width: number; height: number }): { x: number; y: number } {
  let x = event.deltaX
  let y = event.deltaY
  if (event.deltaMode === 1) {
    x *= LINE
    y *= LINE
  } else if (event.deltaMode === 2) {
    x *= page.width
    y *= page.height
  }
  return { x, y }
}

/** How the wheel is shared with scrolling boxes inside a scroller (the `nested` option). */
export type Nested = boolean | 'native' | ((box: Element) => boolean | 'native' | TunableOptions)

/** A box inside that glides this turn of the wheel itself, and how it feels when the `nested` option gives it a feel of its own. */
export type Inside = { box: HTMLElement; feel: TunableOptions | null }

/**
 * What takes this movement instead of the scroller, if anything: `'native'` when the browser does (an element marked
 * `data-svifa-native` or picked by `native`, a box that `nested` leaves to the browser, or one whose overscroll-behavior keeps the
 * wheel inside it at its end), a box that glides it itself, or null when the scroller takes it.
 */
export function takenInside(
  event: Event,
  // where the walk up from the event ends: the scroller, or for a movement over something outside it, that
  scroller: EventTarget,
  horizontal: boolean,
  delta: number,
  nested: Nested,
  native: ((element: Element) => boolean) | undefined
): Inside | 'native' | null {
  for (const node of event.composedPath()) {
    if (node === scroller || !(node instanceof Element)) {
      if (node === scroller || node === document || node === window) return null
      continue
    }
    if (shadowed(node)) continue
    if (node.hasAttribute('data-svifa-native') || native?.(node)) return 'native'
    // on a page without a doctype <body> measures as the page itself, so it is no box of its own
    if (nested === false || (node === document.body && node === document.scrollingElement)) continue

    const room = horizontal ? node.scrollWidth - node.clientWidth : node.scrollHeight - node.clientHeight
    if (room < 1) continue
    const style = getComputedStyle(node)
    // a form control scrolls itself whatever its overflow reads (Firefox reports a textarea's as visible)
    const control = EDITABLE.has(node.tagName)
    if (!control && !SCROLLING.has(horizontal ? style.overflowX : style.overflowY)) continue
    const read = horizontal ? node.scrollLeft : node.scrollTop
    const at = reversedAlong(style, horizontal) ? room + read : read
    // less than a pixel of room is none: a scaled screen rests the box between the whole pixels its size is told in
    if (!(delta > 0 ? room - at >= 1 : at >= 1)) {
      // at its end: a browser without overscroll-behavior (Safari before 16) reports nothing, which is the same as auto
      const overscroll = horizontal ? style.overscrollBehaviorX : style.overscrollBehaviorY
      if (overscroll && overscroll !== 'auto') return 'native'
      continue
    }
    if (control || nested === 'native' || !(node instanceof HTMLElement) || node.isContentEditable) return 'native'
    const decided = typeof nested === 'function' ? nested(node) : true
    if (decided === false) continue
    if (decided === 'native') return 'native'
    return { box: node, feel: typeof decided === 'object' && decided !== null ? decided : null }
  }
  return null
}

/** How far one wheel event moves the scroller along an axis, and whether that movement is sideways. */
export type Turn = { turn: number; sideways: boolean }

// A scroller that moves one way: the wheel's larger movement, or nothing when a vertical scroller is moved only sideways (a
// trackpad's swipe back, a carousel), which is left to the browser. A horizontal scroller also takes the wheel's up and down.
const turnOne = (horizontal: boolean, { x, y }: { x: number; y: number }): Turn[] | null => {
  const sideways = Math.abs(x) > Math.abs(y)
  if (sideways && !horizontal) return null
  const turn = sideways ? x : y
  return turn === 0 ? null : [{ turn, sideways }]
}

// A scroller that moves both ways: each axis takes its own part, and a mouse wheel turned with Shift moves it sideways, as the
// browser's own scrolling does.
const turnsBoth = (tracks: Track[], shift: boolean, { x, y }: { x: number; y: number }): Turn[] | null => {
  if (shift && x === 0) [x, y] = [y, 0]
  if (x === 0 && y === 0) return null
  return tracks.map(({ area }) => ({ turn: area.horizontal ? x : y, sideways: area.horizontal }))
}

/** The turn of each axis for a movement of the wheel, or null when there is none for this scroller. */
export const turnsOf = (tracks: Track[], event: WheelEvent, delta: { x: number; y: number }): Turn[] | null =>
  tracks.length > 1 ? turnsBoth(tracks, event.shiftKey, delta) : turnOne(tracks[0].area.horizontal, delta)

/** What the input option says of a movement. One that throws is reported, and the movement taken as it came. */
export const admits = (input: ((movement: Movement) => unknown) | undefined, movement: Movement): boolean => {
  const came = { x: movement.x, y: movement.y }
  try {
    if (input?.(movement) === false) return false
    movement.x = finiteOr(movement.x, came.x)
    movement.y = finiteOr(movement.y, came.y)
  } catch (error) {
    Object.assign(movement, came)
    complain(error)
  }
  return true
}

// The keys that scroll a page or a box when nothing editable has the focus.
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' ']

/** Whether a key press is one the browser scrolls for. */
export const scrollsByKey = (event: KeyboardEvent): boolean => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !SCROLL_KEYS.includes(event.key)) return false
  const target = event.target
  return !(target instanceof HTMLElement && !shadowed(target) && (target.isContentEditable || EDITABLE.has(target.tagName)))
}
