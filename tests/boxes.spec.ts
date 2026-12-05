// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// What is on the screen while the page glides around a scrolling box: the box's content is where the page has got to.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open } from './setup'

// Where the dark mark in a strip of the screen is, in pixels down the screen: the mean row, weighted by how dark.
const markIn = async (page: Page, reader: Page, from: number) => {
  const shot = await page.screenshot({ clip: { x: 20, y: from, width: 8, height: 100 } })
  const row = await reader.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, image.width, image.height).data
    let sum = 0
    let moment = 0
    for (let y = 0; y < image.height; y++) {
      const dark = 255 - pixels[(y * image.width + 4) * 4 + 1]
      sum += dark
      moment += dark * y
    }
    return moment / sum
  }, shot.toString('base64'))
  return row + from
}

test.describe('on screen, a scrolling box while the page glides', { tag: '@chromium-only' }, () => {
  // The browser rounds what it moves the box's content by, and so close to half a pixel which way it goes depends on its own
  // arithmetic, the more so the further down the page the box is: a content drawn there could be a whole pixel off.
  for (const part of [0.4995, 0.4999, 0.5, 0.5001, 0.5005]) {
    test(`has its content where the page has got to with ${part} of a pixel left over`, async ({ page, context }) => {
      await open(
        page,
        `<main><div style="height: 20000.28px"></div>
           <div style="height: 200px; overflow: auto">
             <div style="margin-top: 60px; height: 40px; background: #000"></div><div style="height: 1000px"></div>
           </div><div style="height: 6000px"></div></main>`,
        'body { background: #fff }'
      )
      const reader = await context.newPage()
      await page.bringToFront()
      await page.evaluate(() => {
        const w = window as any
        window.scrollTo({ top: 19900, behavior: 'instant' })
        w.g = new w.Svifa({ autoRaf: false })
      })
      await page.waitForFunction(() => document.querySelectorAll('[style*="will-change"]').length > 2, null, { timeout: 3000 })
      const rest = await markIn(page, reader, 120)
      // a glide of one pixel at an even pace, stopped `part` of the way
      const gone = await page.evaluate(
        (part) =>
          new Promise<number>((done) => {
            const w = window as any
            w.frame(w.g)
            w.g.scrollTo(19901, { duration: 1, easing: (t: number) => t })
            w.g.raf((w.clock += part * 1000))
            requestAnimationFrame(() => requestAnimationFrame(() => done(w.g.scroll - 19900)))
          }),
        part
      )
      expect(gone).toBeCloseTo(part, 5)
      const at = await markIn(page, reader, 120)
      expect(Math.abs(at - (rest - gone))).toBeLessThan(0.1)
    })
  }
})
