// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The infinite option: the wheel goes round from the end to the start and back. The page repeats its first visible area at its end,
// so the position at the end looks like the position at the start, and Svifa moves between the two unseen.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open, settle } from './setup'

// the 800px visible area and a 10000px page: it goes round every 9200px
const ROUND = 9200

async function looped(page: Page, options: Record<string, unknown> = {}) {
  await open(page)
  await page.evaluate((options) => {
    const w = window as any
    w.g = new w.Svifa({ autoRaf: false, infinite: true, ...options })
  }, options)
}

// Turns the wheel, lets the glide rest, and returns what it passed through and where it rested.
async function turn(page: Page, by: number) {
  const prevented = await page.evaluate((by) => (window as any).wheel(window, by), by)
  const path = await settle(page)
  await page.waitForTimeout(100)
  const rest = await page.evaluate(() => ({
    y: window.scrollY,
    scroll: (window as any).g.scroll,
    target: (window as any).g.target,
  }))
  return { prevented, path, ...rest }
}

for (const subpixel of [true, false]) {
  test(`goes round both ways, never outside the page, ${subpixel ? 'drawn between pixels' : 'on whole pixels'}`, async ({
    page,
  }) => {
    await looped(page, { subpixel })
    const back = await turn(page, -300)
    expect(back.prevented).toBe(true)
    expect(Math.abs(back.y - (ROUND - 300))).toBeLessThan(1)
    expect(Math.abs(back.target - (ROUND - 300))).toBeLessThan(1)
    const on = await turn(page, 500)
    expect(Math.abs(on.y - 200)).toBeLessThan(1)
    for (const seen of [...back.path, ...on.path]) {
      expect(seen).toBeGreaterThanOrEqual(0)
      expect(seen).toBeLessThanOrEqual(ROUND)
    }
    // one step at a time round the seam: the only large change from one frame to the next is the seam itself
    const jumps = on.path.slice(1).filter((seen, i) => Math.abs(seen - on.path[i]) > ROUND / 2)
    expect(jumps.length).toBe(1)
  })
}

test('keeps its velocity and direction across the seam', async ({ page }) => {
  await looped(page)
  const seen = await page.evaluate(() => {
    const w = window as any
    w.wheel(window, -400)
    const seen: number[][] = []
    for (let i = 0; i < 20; i++) {
      w.frame(w.g)
      seen.push([w.g.velocity, w.g.direction])
    }
    return seen
  })
  for (const [velocity, direction] of seen.slice(1)) {
    expect(velocity).toBeLessThan(0)
    expect(Math.abs(velocity)).toBeLessThan(5000)
    expect(direction).toBe(-1)
  }
})

test('scrollTo goes the shorter way round, and immediate moves at once', async ({ page }) => {
  await looped(page)
  await page.evaluate((to) => void (window as any).g.scrollTo(to), ROUND - 200)
  const path = await settle(page)
  expect(path.at(-1)).toBeCloseTo(ROUND - 200, 0)
  expect(Math.min(...path.slice(1))).toBeGreaterThan(ROUND - 201)
  expect(
    await page.evaluate(async () => {
      await (window as any).g.scrollTo(500, { immediate: true })
      return window.scrollY
    })
  ).toBe(500)
})

test('an element scroller goes round and keeps the wheel to itself', async ({ page }) => {
  await open(
    page,
    '<div id="box" style="height: 200px; overflow: auto"><div style="height: 1200px"></div></div><div class="tall"></div>'
  )
  const result = await page.evaluate(() => {
    const w = window as any
    const box = document.getElementById('box')!
    const g = new w.Svifa({ scroller: box, infinite: true, autoRaf: false })
    const prevented = w.wheel(box, -100)
    for (let i = 0; i < 600 && g.isGliding; i++) w.frame(g)
    return { prevented, top: Math.round(box.scrollTop), page: window.scrollY }
  })
  expect(result).toEqual({ prevented: true, top: 900, page: 0 })
})

test('is off by default: the wheel stops at the start', async ({ page }) => {
  await open(page)
  expect(await page.evaluate(() => (window as any).wheel(window, -100))).toBe(false)
  expect(await page.evaluate(() => new (window as any).Svifa().options.infinite)).toBe(false)
})

test('an offset that reaches past the start goes round', async ({ page }) => {
  await looped(page)
  await page.evaluate(() => void (window as any).g.scrollTo(20, { offset: -80 }))
  expect((await settle(page)).at(-1)).toBeCloseTo(ROUND - 60, 0)
})

test('a page that grows shorter under a glide is gone round at its new length', async ({ page }) => {
  await looped(page)
  const result = await page.evaluate(async () => {
    const w = window as any
    void w.g.scrollTo(4000, { duration: 1 })
    w.frame(w.g, 60, 3)
    ;(document.querySelector('.tall') as HTMLElement).style.height = '2800px'
    let apart = 0
    for (let i = 0; i < 400 && w.g.isGliding; i++) {
      w.frame(w.g)
      apart = Math.max(apart, Math.abs(w.g.scroll - window.scrollY))
    }
    return { apart: apart < 2, within: window.scrollY <= 2000 }
  })
  expect(result).toEqual({ apart: true, within: true })
})
