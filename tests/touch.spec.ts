// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The touch option: a finger moves the scroller through Svifa, so the scroll position and what is tied to it move in the same frame,
// and a flick glides on. Off by default, when touch stays the browser's own. The events are made here with the fields Svifa reads,
// timed by the test, so every engine runs the same gesture.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open, settle } from './setup'

async function ready(page: Page, options: Record<string, unknown> = { touch: true }, body = '', css = '') {
  await open(page, body, css)
  await page.evaluate((options) => {
    const w = window as any
    // sends one touch event: `points` are the fingers on the screen, `at` the event's time in milliseconds from the gesture's start
    let began = 0
    w.touch = (type: string, points: [number, number][], at = 0, target: EventTarget = document.body, cancelable = true) => {
      if (type === 'touchstart' && at === 0) began = performance.now()
      const event = new Event(type, { bubbles: true, cancelable, composed: true })
      const fingers = points.map(([clientX, clientY], identifier) => ({ identifier, clientX, clientY, target }))
      Object.defineProperty(event, 'touches', { value: fingers })
      Object.defineProperty(event, 'changedTouches', { value: fingers })
      Object.defineProperty(event, 'timeStamp', { value: began + at })
      target.dispatchEvent(event)
      return event.defaultPrevented
    }
    // a finger dragged up (the page goes on) in `steps` of `by` pixels, 16 ms apart, with the frames in between
    w.drag = (by: number, steps: number, lift = true, rest = 0, target: EventTarget = document.body) => {
      let y = 700
      w.touch('touchstart', [[400, y]], 0, target)
      const prevented: boolean[] = []
      for (let i = 1; i <= steps; i++) {
        y -= by
        prevented.push(w.touch('touchmove', [[400, y]], i * 16, target))
        w.frame(w.g)
      }
      if (rest) for (let i = 0; i < 30; i++) w.frame(w.g)
      if (lift) w.touch('touchend', [], steps * 16 + rest + 1, target)
      return prevented
    }
    w.g = new w.Svifa({ autoRaf: false, ...options })
  }, options)
}

const at = (page: Page) => page.evaluate(() => window.scrollY)

test.describe('the touch option', () => {
  test('a finger moves the page with it, and a still finger lifted leaves it there', async ({ page }) => {
    await ready(page)
    const prevented = await page.evaluate(() => (window as any).drag(20, 10, true, 500))
    expect(prevented).toEqual(Array(10).fill(true))
    await settle(page)
    expect(await at(page)).toBe(200)
  })

  test('a flick glides on, slowing, and a touch holds it', async ({ page }) => {
    await ready(page)
    await page.evaluate(() => (window as any).drag(20, 10))
    const lifted = await page.evaluate(() => (window as any).g.scroll)
    const path = await settle(page)
    // 20 pixels every 16 ms is 1250 a second: it goes on a good part of a second's worth
    expect(path.at(-1)! - 200).toBeGreaterThan(250)
    expect(path.at(-1)! - 200).toBeLessThan(600)
    for (let i = 1; i < path.length; i++) expect(path[i]).toBeGreaterThanOrEqual(path[i - 1])
    expect(path[0]).toBeGreaterThanOrEqual(lifted)

    await page.evaluate(() => {
      const w = window as any
      w.drag(20, 10)
      w.frame(w.g, 60, 3)
      w.touch('touchstart', [[400, 400]], 0)
    })
    expect(await page.evaluate(() => (window as any).g.isGliding)).toBe(false)
  })

  test('is the browser own touch when off, which is the default, and again once configured off', async ({ page }) => {
    await ready(page, {})
    expect(await page.evaluate(() => (window as any).drag(20, 3))).toEqual([false, false, false])
    expect(
      await page.evaluate(() => {
        const w = window as any
        w.g.configure({ touch: true })
        const on = w.drag(20, 3, true, 500)
        w.g.configure({ touch: false })
        return [on, w.drag(20, 3)]
      })
    ).toEqual([
      [true, true, true],
      [false, false, false],
    ])
  })

  test('leaves to the browser: the start of the page pulled further, a sideways swipe, two fingers, and a gesture already scrolling', async ({
    page,
  }) => {
    await ready(page)
    const result = await page.evaluate(() => {
      const w = window as any
      const down = w.drag(-20, 2)
      w.touch('touchstart', [[400, 400]], 0)
      const side = [w.touch('touchmove', [[300, 398]], 16), w.touch('touchmove', [[300, 300]], 32)]
      w.touch('touchend', [], 48)
      w.touch(
        'touchstart',
        [
          [400, 400],
          [200, 400],
        ],
        0
      )
      const two = w.touch(
        'touchmove',
        [
          [400, 300],
          [200, 500],
        ],
        16
      )
      w.touch('touchend', [], 32)
      w.touch('touchstart', [[400, 400]], 0)
      const taken = w.touch('touchmove', [[400, 300]], 16, document.body, false)
      const after = w.touch('touchmove', [[400, 200]], 32)
      w.touch('touchend', [], 48)
      return { down, side, two, taken, after, gliding: w.g.isGliding, y: window.scrollY }
    })
    expect(result).toEqual({
      down: [false, false],
      side: [false, false],
      two: false,
      taken: false,
      after: false,
      gliding: false,
      y: 0,
    })
  })

  test('leaves a box inside that can move to the browser', async ({ page }) => {
    await ready(
      page,
      { touch: true },
      '<div class="tall"><div id="box" style="height: 200px; overflow: auto"><div style="height: 2000px"></div></div></div>'
    )
    expect(await page.evaluate(() => (window as any).drag(20, 3, true, 0, document.getElementById('box')))).toEqual([
      false,
      false,
      false,
    ])
  })

  test('is held by stop() and lock(), and heeds the input option', async ({ page }) => {
    await ready(page, { touch: true })
    const held = await page.evaluate(() => {
      const w = window as any
      w.g.lock()
      const locked = w.drag(20, 3)
      w.g.unlock()
      w.g.stop()
      const stopped = w.drag(20, 3)
      w.g.start()
      return { locked, stopped, y: window.scrollY }
    })
    expect(held).toEqual({ locked: [true, true, true], stopped: [true, true, true], y: 0 })
    await page.evaluate(() => {
      const w = window as any
      w.g.configure({ input: (movement: any) => void (movement.y *= 2) })
      w.drag(20, 10, true, 500)
    })
    await settle(page)
    expect(await at(page)).toBe(400)
  })

  test('goes round with infinite, and takes its listener off with destroy', async ({ page }) => {
    await ready(page, { touch: true, infinite: true })
    await page.evaluate(() => (window as any).drag(-20, 10, true, 500))
    await settle(page)
    expect(await at(page)).toBe(9000)
    expect(
      await page.evaluate(() => {
        const w = window as any
        w.g.destroy()
        return w.drag(20, 2)
      })
    ).toEqual([false, false])
  })
})

test('leaves a gesture whose start something on the page has taken', async ({ page }) => {
  await ready(page, { touch: true }, '<div id="pad" style="height: 800px"></div><div class="tall"></div>')
  const prevented = await page.evaluate(() => {
    const w = window as any
    const pad = document.getElementById('pad')!
    pad.addEventListener('touchstart', (event) => event.preventDefault())
    return w.drag(20, 3, true, 0, pad)
  })
  expect(prevented).toEqual([false, false, false])
})

test('a flick made after the finger has rested still glides on', async ({ page }) => {
  await ready(page)
  await page.evaluate(() => {
    const w = window as any
    w.touch('touchstart', [[400, 700]], 0)
    w.touch('touchmove', [[400, 660]], 500)
    w.frame(w.g)
    w.touch('touchend', [], 516)
  })
  await settle(page)
  expect(await at(page)).toBeGreaterThan(300)
})
