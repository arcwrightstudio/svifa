// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Scrolling boxes inside a scroller: which of them glide on their own, and with what options the Svifa made for one starts and is
// kept up to date. Making and removing them is Svifa's own.
import { parentOf, SCROLLING, shadowed } from './dom'
import type { Settings } from './options'
import type { SvifaOptions, TunableOptions } from './types'

/** At most this many boxes are given a Svifa ahead of the wheel when the page is chosen (others get one when the wheel turns). */
export const READY_BOXES = 64

// The options a Svifa made for a box takes from the one that made it, now and whenever they change.
const PASSED = [
  'lerp',
  'duration',
  'easing',
  'wheel',
  'wheelSpeed',
  'flickSpeed',
  'flickLerp',
  'input',
  'nested',
  'native',
  'snap',
] as const

// How a box found inside glides, as the nested option and the native markers decide: false when it does not glide on its own.
const boxFeel = (box: HTMLElement, root: Element, settings: Settings): TunableOptions | null | false => {
  for (let node: Element | null = box; node && node !== root; node = parentOf(node)) {
    if (shadowed(node)) continue
    if (node.hasAttribute('data-svifa-native') || settings.native?.(node)) return false
  }
  const nested = settings.nested
  if (nested === false || nested === 'native') return false
  const decided = typeof nested === 'function' ? nested(box) : true
  if (decided === false || decided === 'native') return false
  return typeof decided === 'object' && decided !== null ? decided : null
}

/** What the Svifa made for a box inside is given beside its maker's feel: one the wheel does not glide only draws. */
export const childFeel = (box: HTMLElement, root: Element, settings: Settings): TunableOptions | null => {
  const feel = boxFeel(box, root, settings)
  return feel === false ? { wheel: false } : feel
}

/**
 * The options of a Svifa for a box: its maker's feel, and the box's own. It moves the box both ways when the box scrolls sideways
 * too, and lets the wheel go on to whatever is around the box at its end, as the browser does.
 */
export const childOptions = (box: HTMLElement, feel: TunableOptions | null, settings: Settings): SvifaOptions => {
  const style = getComputedStyle(box)
  const sideways = SCROLLING.has(style.overflowX) && box.scrollWidth - box.clientWidth >= 1
  const tuned: Record<string, unknown> = {}
  for (const key of PASSED) tuned[key] = settings[key]
  return {
    ...tuned,
    ...feel,
    scroller: box,
    axis: sideways ? 'both' : 'vertical',
    chain: true,
    anchors: false,
    subpixel: settings.subpixel !== false,
    reducedMotion: settings.reducedMotion,
    autoRaf: settings.autoRaf,
  }
}

/** What a box's Svifa is told when its maker changes: what changed (all of it, where what decides for a box did), and its own. */
export const retuned = (
  changes: TunableOptions,
  settings: Settings,
  own: TunableOptions | null,
  decided: boolean
): TunableOptions => {
  const passed: Record<string, unknown> = {}
  for (const key of PASSED) {
    if (decided) passed[key] = settings[key]
    else if (key in changes) passed[key] = changes[key]
  }
  return { ...passed, ...own }
}
