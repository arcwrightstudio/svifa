// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The ways the README gives to do things with the options Svifa has, each as written there.
import { expect, test } from './fixtures'
import { open, settle } from './setup'

test('input lets a sideways swipe move a page that scrolls up and down', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    const w = window as any
    w.g = new w.Svifa({
      autoRaf: false,
      input: (movement: { x: number; y: number }) => {
        if (Math.abs(movement.x) > Math.abs(movement.y)) movement.y = movement.x
      },
    })
    w.wheel(window, 0, { deltaX: 200 })
  })
  await settle(page)
  expect(await page.evaluate(() => window.scrollY)).toBe(200)
})

test('input leaves one direction to the browser over a marked element', async ({ page }) => {
  await open(page, '<div id="strip" data-sideways style="height: 100px">strip</div><div class="tall"></div>')
  const result = await page.evaluate(() => {
    const w = window as any
    w.g = new w.Svifa({
      autoRaf: false,
      axis: 'both',
      input: ({ x, y, event }: { x: number; y: number; event: Event }) => {
        const marked = event.composedPath().some((node) => node instanceof Element && node.hasAttribute('data-sideways'))
        return !(marked && Math.abs(x) > Math.abs(y))
      },
    })
    const strip = document.getElementById('strip')!
    return [w.wheel(strip, 0, { deltaX: 100 }), w.wheel(strip, 100)]
  })
  expect(result).toEqual([false, true])
})

test('a snap point made from code is a marker with scroll-snap-align, and scrollend tells when the glide has come to it', async ({
  page,
}) => {
  await open(page, '<div id="content" style="position: relative; height: 6000px"></div>', 'html { scroll-snap-type: y mandatory }')
  await page.evaluate(() => {
    const w = window as any
    for (const top of [0, 737, 1900]) {
      const point = document.createElement('div')
      point.style.cssText = `position: absolute; top: ${top}px; height: 1px; width: 1px; scroll-snap-align: start`
      document.getElementById('content')!.append(point)
    }
    w.ended = []
    addEventListener('scrollend', () => w.ended.push(window.scrollY))
    w.g = new w.Svifa({ snap: true })
  })
  await page.mouse.move(400, 300)
  await page.mouse.wheel(0, 100)
  await page.waitForFunction(() => (window as any).ended.length > 0, null, { timeout: 8000 })
  expect(await page.evaluate(() => [(window as any).ended, (window as any).g.isGliding])).toEqual([[737], false])
})
