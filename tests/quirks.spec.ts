// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// A page with no <!doctype html> (quirks mode), where the browser keeps the size of the visible area and the length of the page on
// <body> instead of <html>.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open, settle } from './setup'

const quirks = async (page: Page, body = '', css = '') => {
  await open(page, body, css, {}, '')
  expect(await page.evaluate(() => document.compatMode)).toBe('BackCompat')
}

test.describe('a page without a doctype', () => {
  test('knows how far it can scroll, and scrollTo gets there', async ({ page }) => {
    await quirks(page)
    const real = await page.evaluate(() => {
      const w = window as any
      w.g = new w.Svifa({ autoRaf: false })
      return { limit: w.g.limit, room: document.body.scrollHeight - document.body.clientHeight }
    })
    expect(real.room).toBeGreaterThan(5000)
    expect(real.limit).toBe(real.room)
    for (const [target, place] of [
      [500, 500],
      ['bottom', real.room],
    ] as const) {
      await page.evaluate((target) => {
        const w = window as any
        w.result = null
        w.g.scrollTo(target, { duration: 0.2 }).then((arrived: boolean) => (w.result = arrived))
      }, target)
      await settle(page)
      expect(await page.evaluate(() => [(window as any).result, Math.round(window.scrollY)])).toEqual([true, place])
    }
  })

  test('glides for the wheel, a turn of one page by the height of the visible area', async ({ page }) => {
    await quirks(page)
    const turned = await page.evaluate(() => {
      const w = window as any
      w.g = new w.Svifa({ autoRaf: false })
      w.frame(w.g)
      const prevented = w.wheel(window, 1, { deltaMode: 2 })
      return { prevented, target: w.g.target, viewport: document.body.clientHeight }
    })
    expect(turned.prevented).toBe(true)
    expect(turned.target).toBe(turned.viewport)
    await settle(page)
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(turned.viewport)
  })

  // the page takes the body's overflow here, so <body> is the page and no box of its own
  test('keeps the wheel when <body> sets an overflow that goes to the page', async ({ page }) => {
    await quirks(page, '', 'body { overflow-y: scroll }')
    await page.evaluate(() => {
      const w = window as any
      w.g = new w.Svifa({ autoRaf: false })
      w.frame(w.g)
      w.wheel(document.querySelector('.tall'), 100)
    })
    expect(await page.evaluate(() => [(window as any).g.isGliding, (window as any).g.target])).toEqual([true, 100])
    await settle(page)
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(100)
  })

  test('scrolls sideways too', async ({ page }) => {
    await quirks(page, '<div class="tall" style="width: 4000px"></div>')
    const real = await page.evaluate(() => {
      const w = window as any
      w.g = new w.Svifa({ autoRaf: false, axis: 'both' })
      w.g.scrollTo({ x: 700, y: 300 }, { immediate: true })
      return {
        limit: w.g.x.limit,
        room: document.body.scrollWidth - document.body.clientWidth,
        at: [Math.round(window.scrollX), Math.round(window.scrollY)],
      }
    })
    expect(real.limit).toBe(real.room)
    expect(real.at).toEqual([700, 300])
  })
})
