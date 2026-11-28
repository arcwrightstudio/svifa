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

test.describe('the input option', () => {
  test('changes a movement before Svifa uses it', async ({ page }) => {
    await open(page)
    await page.evaluate(() => {
      const w = window as any
      w.seen = []
      w.g = new w.Svifa({
        autoRaf: false,
        input: (movement: any) => {
          w.seen.push([movement.x, movement.y, movement.event.type])
          movement.y *= 3
        },
      })
      w.wheel(window, 100)
    })
    expect((await settle(page)).at(-1)).toBe(300)
    expect(await page.evaluate(() => (window as any).seen)).toEqual([[0, 100, 'wheel']])
  })

  test('leaves a movement to the browser when it returns false', async ({ page }) => {
    await open(page)
    const result = await page.evaluate(() => {
      const w = window as any
      const g = new w.Svifa({ autoRaf: false, input: ({ event }: any) => !event.shiftKey })
      const left = w.wheel(window, 100, { shiftKey: true })
      const gliding = g.isGliding
      const taken = w.wheel(window, 100)
      return { left, gliding, taken }
    })
    expect(result).toEqual({ left: false, gliding: false, taken: true })
  })

  test('is set and taken off by configure, and reaches the boxes inside', async ({ page }) => {
    await open(
      page,
      '<div class="tall"><div id="box" style="height: 200px; overflow: auto"><div style="height: 2000px"></div></div></div>'
    )
    const result = await page.evaluate(async () => {
      const w = window as any
      const g = new w.Svifa({ autoRaf: false })
      await new Promise((done) => setTimeout(done, 1200))
      g.configure({ input: () => false })
      const box = document.getElementById('box')
      const off = [w.wheel(window, 100), w.wheel(box, 100)]
      g.configure({ input: undefined })
      return { off, on: [w.wheel(box, 100), w.wheel(window, 100)] }
    })
    expect(result).toEqual({ off: [false, false], on: [true, true] })
  })

  test('one that throws is reported, and the movement is taken as it came', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await open(page)
    await page.evaluate(() => {
      const w = window as any
      w.g = new w.Svifa({
        autoRaf: false,
        input: () => {
          throw new Error('input broke')
        },
      })
      w.wheel(window, 100)
    })
    expect((await settle(page)).at(-1)).toBe(100)
    await expect.poll(() => errors).toContain('input broke')
  })
})
