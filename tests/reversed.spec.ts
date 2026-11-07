// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Scrollers whose positions count down from 0: right-to-left content, and a flex box laid out in reverse (a chat log held at its
// newest message). The wheel moves them the way the browser itself would.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open } from './setup'

const rows = '<div style="flex: none; height: 500px">row</div>'.repeat(4)
const cells = '<div style="flex: none; width: 500px; height: 50px">cell</div>'.repeat(4)
const BOXES: Record<string, { html: string; across: boolean }> = {
  'right to left': {
    html: '<div id="box" dir="rtl" style="width: 300px; height: 80px; overflow: auto"><div style="width: 2000px; height: 50px"></div></div>',
    across: true,
  },
  'a row in reverse': {
    html: `<div id="box" style="display: flex; flex-direction: row-reverse; width: 300px; height: 80px; overflow: auto">${cells}</div>`,
    across: true,
  },
  'a column in reverse': {
    html: `<div id="box" style="display: flex; flex-direction: column-reverse; height: 300px; overflow: auto">${rows}</div>`,
    across: false,
  },
}

// Turns the wheel over the box by each of `turns`, on the test's clock, and returns where the box rests after each.
const turn = (page: Page, across: boolean, turns: number[], own: boolean) =>
  page.evaluate(
    ({ across, turns, own }) => {
      const w = window as any
      const box = document.getElementById('box')!
      const axis = across ? 'horizontal' : 'vertical'
      const g = own ? new w.Svifa({ scroller: box, axis, autoRaf: false }) : new w.Svifa({ autoRaf: false })
      const seen: number[] = []
      let moving = g
      for (const by of turns) {
        w.wheel(box, across ? 0 : by, across ? { deltaX: by } : {})
        // the Svifa made for the box by this turn, or the one it was given
        moving = own ? g : [...g.children.keys()][0]
        if (moving) for (let i = 0; i < 600 && moving.isGliding; i++) w.frame(moving)
        seen.push(Math.round(across ? box.scrollLeft : box.scrollTop))
      }
      return seen
    },
    { across, turns, own }
  )

for (const [name, { html, across }] of Object.entries(BOXES)) {
  for (const own of [true, false]) {
    test(`${name}: the wheel moves ${own ? 'a Svifa on it' : 'the box inside a page'} the way the browser would`, async ({
      page,
    }) => {
      await open(page, `${html}<div class="tall"></div>`)
      // toward the start of the screen twice, then back, and once more past where it began
      expect(await turn(page, across, [-100, -100, 100, 100, 100], own)).toEqual([-100, -200, -100, 0, 0])
    })
  }
}

test('a column in reverse: scrollTo an element brings it into view', async ({ page }) => {
  await open(
    page,
    `${BOXES['a column in reverse'].html.replace(rows, `${rows}<div id="oldest" style="flex: none; height: 100px"></div>`)}`
  )
  const at = await page.evaluate(async () => {
    const box = document.getElementById('box')!
    const g = new (window as any).Svifa({ scroller: box })
    await g.scrollTo('#oldest', { immediate: true })
    const own = document.getElementById('oldest')!.getBoundingClientRect()
    const port = box.getBoundingClientRect()
    return { inside: own.top >= port.top - 1 && own.bottom <= port.bottom + 1, scroll: Math.round(g.scroll) }
  })
  expect(at.inside).toBe(true)
  expect(at.scroll).toBeGreaterThan(0)
})

// CSS "start" is the top of an area also in a column laid out from the bottom, so the resting places are not the mirrored ones
test('a column in reverse that snaps rests where the browser would', async ({ page }) => {
  const sections = '<div style="flex: none; height: 200px; scroll-snap-align: start">row</div>'.repeat(10)
  await open(
    page,
    `<div id="box" style="display: flex; flex-direction: column-reverse; height: 300px; overflow: auto; scroll-snap-type: y mandatory">${sections}</div>`
  )
  const own = await page.evaluate(async () => {
    const box = document.getElementById('box')!
    box.scrollTop = -230
    await new Promise((done) => setTimeout(done, 200))
    return Math.round(box.scrollTop)
  })
  expect(own).toBe(-300)
  const seen = await page.evaluate(async () => {
    const w = window as any
    const box = document.getElementById('box')!
    box.scrollTop = 0
    const g = new w.Svifa({ scroller: box, snap: true, autoRaf: false })
    w.frame(g)
    const seen: number[] = []
    for (const by of [-100, -100, 100]) {
      w.wheel(box, by)
      for (let i = 0; i < 600 && g.isGliding; i++) w.frame(g)
      await new Promise((done) => setTimeout(done, 250))
      seen.push(Math.round(box.scrollTop))
    }
    return seen
  })
  expect(seen).toEqual([-100, -300, -100])
})
