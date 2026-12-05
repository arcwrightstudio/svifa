// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The end of a scroller on a screen scaled to 125% or 150%: sizes are told in whole pixels while the scroller comes to rest between
// them, so at its end up to a pixel seems to be left. The wheel and a finger there go on to what is around, as at any end. The leftover
// is made here by telling the size a part of a pixel larger, so every engine and scale sees the same one.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open } from './setup'

const LEFT = [0.2, 0.8]
const BOX = '<div id="box" style="height: 200px; overflow: auto"><div style="height: 2000px"></div></div><div class="tall"></div>'

// scrolls `id` (or the page) to its end and has it report `left` pixels more than it can reach
async function atEnd(page: Page, left: number, id: string | null) {
  await page.evaluate(
    ({ left, id }) => {
      const box = id ? document.getElementById(id)! : document.documentElement
      box.scrollTop = 1e7
      const height = box.scrollHeight
      Object.defineProperty(box, 'scrollHeight', { configurable: true, get: () => height + left })
    },
    { left, id }
  )
}

for (const left of LEFT) {
  test.describe(`at an end with ${left} of a pixel seeming left`, () => {
    test('the wheel goes on to what is around the scroller', async ({ page }) => {
      await open(page, BOX)
      await atEnd(page, left, 'box')
      const prevented = await page.evaluate(() => {
        const w = window as any
        const box = document.getElementById('box')!
        w.g = new w.Svifa({ scroller: box, autoRaf: false })
        return w.wheel(box, 100)
      })
      expect(prevented).toBe(false)
    })

    test('the page takes the wheel over a box that rests there', async ({ page }) => {
      await open(page, BOX)
      await atEnd(page, left, 'box')
      const gliding = await page.evaluate(() => {
        const w = window as any
        w.g = new w.Svifa({ autoRaf: false, subpixel: false })
        w.wheel(document.getElementById('box'), 100)
        return w.g.isGliding
      })
      expect(gliding).toBe(true)
    })

    test('the wheel goes on from a scroller that snaps', async ({ page }) => {
      await open(
        page,
        '<div id="box" style="height: 200px; overflow: auto; scroll-snap-type: y proximity">' +
          '<div style="height: 200px; scroll-snap-align: start"></div>'.repeat(5) +
          '</div>'
      )
      await atEnd(page, left, 'box')
      const prevented = await page.evaluate(() => {
        const w = window as any
        const box = document.getElementById('box')!
        w.g = new w.Svifa({ scroller: box, autoRaf: false, snap: true })
        return w.wheel(box, 100)
      })
      expect(prevented).toBe(false)
    })

    test('a finger pulling further is the browser own', async ({ page }) => {
      await open(page)
      await atEnd(page, left, null)
      const prevented = await page.evaluate(() => {
        const w = window as any
        w.g = new w.Svifa({ autoRaf: false, touch: true })
        const send = (type: string, y: number) => {
          const event = new Event(type, { bubbles: true, cancelable: true })
          const fingers = [{ identifier: 0, clientX: 400, clientY: y, target: document.body }]
          Object.defineProperty(event, 'touches', { value: fingers })
          document.body.dispatchEvent(event)
          return event.defaultPrevented
        }
        send('touchstart', 700)
        return send('touchmove', 660)
      })
      expect(prevented).toBe(false)
    })
  })
}
