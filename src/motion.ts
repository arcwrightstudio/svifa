// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The movement of one axis's glide: how far it gets in a frame, whether it is there, where the content is drawn while it is drawn
// between pixels, and the ends of the scroller. Each works on the one track it is given.
import { placesPerPixel } from './scroller'
import { around, type Track } from './track'

// The least a glide drawn on whole pixels moves, in CSS pixels a second: one pixel a sixtieth of a second. A curve that slows to a
// stop creeps up on its end, and on whole pixels (without subpixel, and in Firefox, which at a screen scale of 100% draws whole
// pixels) the creep is the jitter at the end of a glide: the page stands still for longer and longer, then hops a pixel. Held to
// this pace, its last pixels come one every sixtieth of a second or sooner, at any refresh rate. Drawn between pixels, a glide
// slows to a stop along its own curve.
const PACE = 60

// Where a glide moves this frame from `value`: where its curve puts it (`next`), but at least `least` closer to `to`, heading `way`
// (+1 or -1), and never past `to` by that rule. Past `to` (an easing that overshoots on purpose) the curve is followed as it is. A
// place short of `to` by no more than the rounding of the sums that led there is `to`.
const paced = (value: number, next: number, to: number, way: number, least: number) => {
  if (way === 0) return to
  if ((value - to) * way > 0) return next
  const moved = way > 0 ? Math.max(next, Math.min(to, value + least)) : Math.min(next, Math.max(to, value - least))
  return Math.abs(to - moved) < 1e-9 ? to : moved
}

/**
 * Whether a lerp glide is there: drawn between pixels (`settle` given), once what is left is too little to see; otherwise once the
 * browser would draw it on the same device pixel as its end.
 */
export const arrived = (track: Track, to: number, settle: number | undefined): boolean => {
  if (settle !== undefined) return Math.abs(to - track.value) <= settle
  // on its way past an end of a scroller that goes round, it is not there yet
  if (track.loops && around(to, track.area.limit) !== to) return false
  return track.area.samePlace(track.value, to)
}

/**
 * Moves an axis's glide on by `dt` seconds; `held` keeps it to the least pace of a glide on whole pixels. Returns whether it is at
 * its end (an axis at rest is too).
 */
export const step = (track: Track, dt: number, held: boolean, settle: number | undefined): boolean => {
  const motion = track.motion
  if (!motion) return true
  const least = held ? PACE * dt : 0
  if (motion.kind === 'timed') {
    motion.elapsed += dt
    const t = Math.min(1, motion.elapsed / motion.duration)
    const curve = t >= 1 ? motion.to : motion.from + (motion.to - motion.from) * motion.easing(t)
    // held to the pace, an easing that starts or ends slowly arrives a little before its time
    track.value = paced(track.value, curve, motion.to, Math.sign(motion.to - motion.from), least)
    return t >= 1 || track.value === motion.to
  }
  const curve = motion.to + (track.value - motion.to) * Math.exp(-motion.rate * dt)
  track.value = paced(track.value, curve, motion.to, Math.sign(motion.to - track.value), least)
  if (!arrived(track, motion.to, settle)) return false
  track.value = motion.to
  return true
}

/**
 * Where a glide drawn between pixels draws the content now. Zoomed to a part of a pixel, the browser draws a scroll position up to
 * half a device pixel off it (see drawnAt), at rest as well: so the content is drawn that much off the glide's place, the amount
 * moving evenly from what it was when the glide (or its latest end) began to what it will be at the end, where the browser takes
 * over with nothing left to draw. The glide's place itself, which Svifa reports, stays as it is.
 */
export const drawnPlace = (track: Track, to: number): number => {
  const area = track.area
  if (to !== track.blendTo) {
    track.blendTo = to
    track.blendFrom = track.lastValue
    track.blendOffset = track.lastOffset
  }
  const span = to - track.blendFrom
  const share = span === 0 ? 1 : Math.min(1, Math.max(0, (track.value - track.blendFrom) / span))
  const end = track.loops ? around(to, area.limit) : to
  return track.value + track.blendOffset + (area.drawnAt(end) - end - track.blendOffset) * share
}

/** The place on the browser's grid a glide drawn between pixels rests on for `goal`, in whichever round of the scroller it is. */
export const restingGoal = (track: Track, goal: number): number => {
  if (!track.loops) return track.area.restingPlace(goal)
  const near = around(goal, track.area.limit)
  return track.area.restingPlace(near) + (goal - near)
}

/** A glide on a scroller that goes round, drawn past one of its ends, carries on from the other. */
export const goRound = (track: Track): void => {
  if (!track.motion) return
  // measured each frame: content that comes or goes changes how far round is
  const by = around(track.value, track.area.measure()) - track.value
  if (by !== 0) track.shift(by)
}

/**
 * A glide sent to the end rests where the browser's own end is. The end is measured in whole pixels, and a page can end on a part of
 * one, which a browser that keeps parts of a pixel (Firefox 159) can go to: written a pixel past, the scroller is held there. False,
 * with the scroller left where it was, for a glide that was not sent there or an end on a whole pixel.
 */
export const restOnEnd = (track: Track): boolean => {
  const area = track.area
  if (!Number.isInteger(placesPerPixel())) return false
  const place = area.position
  const limit = area.measure()
  if (track.goal <= limit - 1) return false
  area.put(limit + 1)
  const end = area.position
  if (Number.isInteger(end) || Math.abs(end - limit) >= 1 || track.goal < Math.min(limit, end) - 1e-3) {
    area.put(place)
    return false
  }
  track.goal = track.value = track.written = end
  if (track.motion) track.motion.to = end
  if (end !== track.origin) track.moved = true
  return true
}
