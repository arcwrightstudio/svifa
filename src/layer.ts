// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

import { Subpixel } from './subpixel'

/**
 * Gives `use` the class that draws between pixels: here at once, as the script, CommonJS and legacy builds hold all of Svifa in one
 * file. The ES module build puts layer.lazy.ts in this file's place.
 */
export const withLayer = (use: (Layer: typeof Subpixel) => void): void => use(Subpixel)
