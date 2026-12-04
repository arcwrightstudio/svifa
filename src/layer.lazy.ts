// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

import type { Subpixel } from './subpixel'

// The ES module build's layer.ts: drawing between pixels is a file of its own, so it stays out of what a page loads first. It is asked
// for once, by the first Svifa that draws; every one made after it has arrived gets it at once.
let loaded: typeof Subpixel | null = null
let told = false

export const withLayer = (use: (Layer: typeof Subpixel) => void): void => {
  if (loaded) return use(loaded)
  void import('./subpixel').then(
    (module) => use((loaded = module.Subpixel)),
    (error) => {
      // gliding goes on, on whole pixels
      if (!told) console.warn('Svifa: drawing between pixels could not be loaded, so glides are on whole pixels.', error)
      told = true
    }
  )
}
