// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

import type { Scroller } from './scroller'
import type { Spot } from './snap'
import type { AxisState, Easing } from './types'

/** A glide either closes a share of the gap every moment (lerp) or covers it over a set time along a curve. */
export type Motion =
  | { kind: 'lerp'; to: number; rate: number }
  | { kind: 'timed'; from: number; to: number; duration: number; easing: Easing; elapsed: number }

/** Where an axis reports how it moves: Svifa itself for its main axis, the axis's own view for the other. */
export interface Report {
  velocity: number
  direction: -1 | 0 | 1
}

/** A position on a scroller that goes round every `limit` pixels, brought to the same place between 0 and `limit`. */
export const around = (at: number, limit: number): number =>
  limit > 0 && (at < 0 || at > limit) ? ((at % limit) + limit) % limit : at

/** One axis of the scroller as Svifa glides it: where the content is drawn, where it is heading, and the glide under way. */
export class Track {
  value: number // where the content is drawn
  goal: number // where it is heading (wheel turns add up here)
  motion: Motion | null = null
  written: number | null = null // where the browser put the scroller on Svifa's last move
  origin = 0 // where the scroller was when the glide under way began from rest
  moved = false // whether that glide has moved the scroller yet
  lastNative = 0 // when the last scroll Svifa did not make was seen
  still: ReturnType<typeof setTimeout> | undefined
  // snapping: where the wheel would have taken the scroller without it, where the movement of the wheel under way began, when the
  // wheel last turned this way, and the places it may rest at, read when a movement of the wheel begins
  free = 0
  start = 0
  turned: number = Number.NEGATIVE_INFINITY
  spots: Spot[] = []
  // where the browser rests the scroller for each place it was asked about during this movement
  rests: Map<number, number> = new Map()
  // drawn between pixels: how far off the glide's place the content was drawn on the last frame, and since the glide's end last
  // changed, where that began and how far off it was then (see Svifa's drawnPlace)
  lastValue = 0
  lastOffset = 0
  blendTo: number = Number.NaN
  blendFrom = 0
  blendOffset = 0

  constructor(
    readonly area: Scroller,
    readonly report: Report,
    readonly loops = false // it goes round from its end to its start (the infinite option)
  ) {
    this.value = this.goal = area.position
  }

  /** Where the content is now: the glide's exact position while it moves, and otherwise where the browser has the scroller. */
  get scroll(): number {
    return this.motion ? this.value : this.area.position
  }

  /** Where it is heading: the end of the glide under way, or where it is when nothing glides. */
  get target(): number {
    if (!this.motion) return this.scroll
    return this.loops ? around(this.goal, this.area.limit) : this.goal
  }

  /** Moves the glide under way, and everything it is measured by, `by` pixels along: one round of a scroller that goes round. */
  shift(by: number): void {
    this.value += by
    this.goal += by
    this.lastValue += by
    this.blendFrom += by
    this.blendTo += by
    this.moved = true
    const motion = this.motion
    if (!motion) return
    motion.to += by
    if (motion.kind === 'timed') motion.from += by
  }
}

/** An axis as anyone may read it (`svifa.x`, `svifa.y`). */
export class AxisView implements AxisState {
  constructor(private readonly _track: Track) {}

  get scroll(): number {
    return this._track.scroll
  }

  get target(): number {
    return this._track.target
  }

  get limit(): number {
    return this._track.area.measure()
  }

  get progress(): number {
    const limit = this._track.area.measure()
    return limit > 0 ? this._track.scroll / limit : 1
  }

  get velocity(): number {
    return this._track.report.velocity
  }

  get direction(): -1 | 0 | 1 {
    return this._track.report.direction
  }
}
