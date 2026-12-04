// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Reading the options: what each may be, what it is when left out, and how it changes while the page is open. One reader each, used
// by the constructor and by configure alike.
import { FLICK_LERP } from './touch'
import type { Axis, Easing, SvifaOptions, TunableOptions } from './types'
import type { Nested } from './wheel'

/** The curve a timed glide follows unless told otherwise: quick at first, settling softly (an exponential ease-out from 0 to 1). */
export const easeOut: Easing = (t) => (t >= 1 ? 1 : (1 - 2 ** (-10 * t)) / (1 - 2 ** -10))

/** The options as Svifa uses them, every default filled in. */
export type Settings = Required<Omit<SvifaOptions, 'scroller' | 'eventsTarget' | 'duration' | 'input' | 'native'>> &
  Pick<SvifaOptions, 'eventsTarget' | 'duration' | 'input' | 'native'>
/** The options in use, every default filled in (read only: change them with `configure`). */
export type ResolvedOptions = Readonly<Settings>

/** A number given as an option, or the fallback when it is missing or not a finite number. */
export const finiteOr = (value: number | undefined, fallback: number): number =>
  Number.isFinite(value) ? (value as number) : fallback
/** A lerp, kept between 0 and 1. */
export const lerpOr = (value: number | undefined, fallback: number): number =>
  Number.isFinite(value) && (value as number) > 0 ? Math.min(value as number, 1) : fallback
/** A duration above 0, or none. */
export const durationOr = (value: number | undefined): number | undefined =>
  Number.isFinite(value) && (value as number) > 0 ? value : undefined
/** An easing given as an option, or the fallback when it is not a function (a script build is given whatever a page passes). */
export const easingOr = (value: Easing | undefined, fallback: Easing): Easing => (typeof value === 'function' ? value : fallback)
// A multiple: a finite number, never below 0.
const speedOr = (value: number | undefined, fallback: number) => Math.max(0, finiteOr(value, fallback))
// The axis given as an option, or vertical for anything else.
const axisOf = (value: Axis | undefined): Axis => (value === 'horizontal' || value === 'both' ? value : 'vertical')
// The subpixel option as given: a selector, a list or a function names the elements; false, null or '' draws on whole pixels; anything
// else (true, or left out) lets Svifa choose them.
const subpixelOr = (value: unknown): Settings['subpixel'] => {
  if (value === false || value === null || value === '') return false
  const names = typeof value === 'string' || typeof value === 'function'
  return names || (typeof value === 'object' && value !== null && Symbol.iterator in value) ? (value as Settings['subpixel']) : true
}
// A switch that is on unless turned off: as the option was first given, anything but nothing is taken as it is; as it is changed, only
// false turns it off.
const onUnlessOff = (value: unknown, now: unknown) => (now === undefined ? ((value ?? true) as boolean) : value !== false)

type Tuned = keyof TunableOptions & keyof Settings
type Readers = { [Key in Tuned]: (value: never, now: never) => Settings[Key] }

// The options configure may change: how each is read, `now` being the one in use (nothing, as the options are first given).
const TUNED: Readers = {
  lerp: (value: number | undefined, now: number = 0.1) => lerpOr(value, now),
  // undefined goes back to gliding by lerp; a number that is no duration leaves the one in use
  duration: (value: number | undefined, now: number | undefined) => (value === undefined ? undefined : (durationOr(value) ?? now)),
  easing: (value: Easing | undefined) => easingOr(value, easeOut),
  wheel: onUnlessOff,
  wheelSpeed: (value: number | undefined, now: number = 1) => finiteOr(value, now),
  input: (value: Settings['input']) => value,
  touch: (value: unknown) => value === true,
  flickSpeed: (value: number | undefined, now: number = 1) => speedOr(value, now),
  flickLerp: (value: number | undefined, now: number = FLICK_LERP) => lerpOr(value, now),
  // the nested option as given, or gliding boxes for anything that is not one of its forms
  nested: (value: unknown) => (value === false || value === 'native' || typeof value === 'function' ? (value as Nested) : true),
  native: (value: Settings['native']) => value,
  chain: onUnlessOff,
  snap: (value: unknown) => value === true,
  anchors: (value: Settings['anchors'] | undefined) => value ?? false,
  stopOnNavigate: (value: unknown) => value === true,
}
const read = (settings: Record<string, unknown>, from: Record<string, unknown>, key: string) => {
  settings[key] = (TUNED[key as Tuned] as (value: unknown, now: unknown) => unknown)(from[key], settings[key])
}

/** The settings of a new Svifa: every option read, every default filled in. */
export const settingsOf = (options: SvifaOptions): Settings => {
  const settings: Record<string, unknown> = {
    axis: axisOf(options.axis),
    eventsTarget: options.eventsTarget,
    subpixel: subpixelOr(options.subpixel),
    infinite: options.infinite === true,
    reducedMotion: options.reducedMotion ?? true,
    autoRaf: options.autoRaf ?? true,
  }
  for (const key in TUNED) read(settings, options as Record<string, unknown>, key)
  return settings as Settings
}

/** Takes up each option of `changes` that may change while the page is open. */
export const retune = (settings: Settings, changes: TunableOptions): void => {
  for (const key in TUNED) if (key in changes) read(settings, changes as Record<string, unknown>, key)
}
