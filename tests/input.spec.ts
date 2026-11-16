// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// What a page decides about the input itself: holding the wheel off with lock() while everything else still scrolls, and the input
// option, which sees every movement before Svifa does and may change it or leave it to the browser.
import { expect, test } from './fixtures'
import { open, settle } from './setup'

test.describe('lock', () => {
  test('holds the wheel, while scrollTo and the browser still scroll, until unlock', async ({ page }) => {
    await open(page)
    const held = await page.evaluate(async () => {
      const w = window as any
      const g = (w.g = new w.Svifa({ autoRaf: false }))
      g.lock()
      const prevented = w.wheel(window, 200)
      const state = { prevented, locked: g.isLocked, stopped: g.isStopped, gliding: g.isGliding }
      void g.scrollTo(300)
      return state
    })
    expect(held).toEqual({ prevented: true, locked: true, stopped: false, gliding: false })
    // the glide from scrollTo arrives, and the wheel stays held after it
    expect((await settle(page)).at(-1)).toBe(300)
    const after = await page.evaluate(() => {
      const w = window as any
      w.wheel(window, 200)
      const still = w.g.isGliding
      window.scrollTo(0, 500)
      const native = window.scrollY
      w.g.unlock()
      w.wheel(window, 200)
      return { still, native, locked: w.g.isLocked, gliding: w.g.isGliding }
    })
    expect(after).toEqual({ still: false, native: 500, locked: false, gliding: true })
  })

  test('isLocked is true while a locked scrollTo is under way', async ({ page }) => {
    await open(page)
    const seen = await page.evaluate(() => {
      const w = window as any
      const g = (w.g = new w.Svifa({ autoRaf: false }))
      void g.scrollTo(300, { lock: true })
      return g.isLocked
    })
    expect(seen).toBe(true)
    await settle(page)
    expect(await page.evaluate(() => (window as any).g.isLocked)).toBe(false)
  })
})
