// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// A finger on the screen, for the `touch` option: how far it moved since the last event, and how fast it was going when it lifted.
import type { Track } from './track'

/** A glide after a flick closes this share of what is left every sixtieth of a second, so it goes a third of a second's worth on. */
export const FLICK_LERP = 0.05

/** How far a flick at `velocity` pixels a second glides on, closing in by `lerp`, so that it starts at that velocity. */
export const flickOf = (velocity: number, lerp: number): number => velocity / (lerp * 60)

// How near a finger must come to an end of the selected text for the gesture to be the browser's, which may be dragging that end.
const HANDLE = 40

/** Whether a finger is on an end of the text selected on the page, where a phone puts the handles that are dragged. */
export function atSelectionEnd({ clientX, clientY }: { clientX: number; clientY: number }): boolean {
  const selection = window.getSelection?.()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false
  const rects = selection.getRangeAt(0).getClientRects()
  if (rects.length === 0) return false
  const near = (x: number, box: DOMRect) =>
    Math.abs(clientX - x) <= HANDLE && clientY >= box.top - HANDLE && clientY <= box.bottom + HANDLE
  // either side of the first and last lines: which side an end is on turns with the direction of the writing
  return [rects[0], rects[rects.length - 1]].some((box) => near(box.left, box) || near(box.right, box))
}

// The movements that say how fast the finger was going are those of its last moments: one that rested before lifting goes nowhere.
const RECENT = 100

// The time a movement is taken to have lasted when the finger had rested before it: about one event's.
const EVENT = 16

// Slower than this, in pixels a second, a lifted finger leaves the content where it is.
const SLOWEST = 100

export class Finger {
  /** Whether Svifa moves the scroller for this gesture (true) or the browser does (false); null until it has moved. */
  ours: boolean | null = null
  private _x: number
  private _y: number
  private _last: number
  private _moves: { at: number; took: number; x: number; y: number }[] = []

  constructor(point: { clientX: number; clientY: number }, time: number) {
    this._x = point.clientX
    this._y = point.clientY
    this._last = time
  }

  /** How far the content is to move for the finger now at `point`: against the finger, in pixels. */
  moved(point: { clientX: number; clientY: number }): { x: number; y: number } {
    const by = { x: this._x - point.clientX, y: this._y - point.clientY }
    this._x = point.clientX
    this._y = point.clientY
    return by
  }

  /** Remembers a movement made at `time`, for the velocity at the end. */
  note(by: { x: number; y: number }, time: number): void {
    const since = time - this._last
    this._moves.push({ at: time, took: since > RECENT ? EVENT : Math.max(1, since), x: by.x, y: by.y })
    if (this._moves.length > 8) this._moves.shift()
    this._last = time
  }

  /** How fast the content was moving on each axis, in pixels a second, as the finger lifted at `time`: 0 below a flick's pace. */
  velocity(time: number): { x: number; y: number } {
    const recent = this._moves.filter((move) => time - move.at <= RECENT)
    const took = recent.reduce((sum, move) => sum + move.took, 0)
    const along = (axis: 'x' | 'y') => {
      const speed = took > 0 ? (recent.reduce((sum, move) => sum + move[axis], 0) / took) * 1000 : 0
      return Math.abs(speed) < SLOWEST ? 0 : speed
    }
    return { x: along('x'), y: along('y') }
  }
}

/** How far a movement of a finger takes an axis: toward the end of a scroller laid out in reverse is the other way on the screen. */
export const along = (track: Track, movement: { x: number; y: number }): number => {
  if (track.area.frozen) return 0
  const by = track.area.horizontal ? movement.x : movement.y
  return track.area.reversed ? -by : by
}

/** `goal` kept to what the axis can reach, which on one that goes round is anywhere. */
export const reach = (track: Track, goal: number): number => {
  const limit = track.area.measure()
  return track.loops && limit > 0 ? goal : Math.min(Math.max(goal, 0), limit)
}
