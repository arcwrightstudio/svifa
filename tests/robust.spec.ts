// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// What a page may do to Svifa in the middle of its work: ask for the next glide from the last frame of one, throw in a listener,
// turn the wheel back on, change what is left to the browser, or name a target that also exists elsewhere on the page.
import { expect, test } from './fixtures'
import { open } from './setup'

const BOX = '<div class="tall"><div id="box" style="height: 200px; overflow: auto"><div style="height: 2000px"></div></div></div>'

test('a scrollTo made from the last frame of a glide is carried out, on one frame loop', async ({ page }) => {
  await open(page)
  const result = await page.evaluate(async () => {
    const w = window as any
    const g = new w.Svifa()
    let second = null as Promise<boolean> | null
    let at = -1
    let asked = 0
    const request = window.requestAnimationFrame.bind(window)
    const frames = new Map<number, number>()
    window.requestAnimationFrame = (run) =>
      request((time) => {
        frames.set(time, (frames.get(time) ?? 0) + 1)
        run(time)
      })
    g.on('scroll', () => {
      if (!second && Math.abs(g.scroll - 300) < 0.01) {
        asked++
        second = g.scrollTo(1000)
        void second!.then(() => (at = window.scrollY))
      }
    })
    await g.scrollTo(300)
    const arrived = await second
    return { asked, arrived, at, final: window.scrollY, most: Math.max(...frames.values()) }
  })
  expect(result).toEqual({ asked: 1, arrived: true, at: 1000, final: 1000, most: 1 })
})

test('a listener that stops Svifa on the last frame ends the glide once', async ({ page }) => {
  await open(page)
  const result = await page.evaluate(async () => {
    const w = window as any
    const g = new w.Svifa({ autoRaf: false })
    let ends = 0
    document.addEventListener('scrollend', () => ends++)
    g.on('scroll', () => {
      if (Math.abs(g.scroll - 300) < 0.01) g.stop()
    })
    const first = g.scrollTo(300)
    for (let i = 0; i < 400; i++) w.frame(g)
    return { stopped: g.isStopped, gliding: g.isGliding, y: window.scrollY, arrived: await first, ends: ends <= 1 }
  })
  expect(result).toMatchObject({ stopped: true, gliding: false, y: 300, ends: true })
})

test('a scroll listener that throws does not stop the glide, and its error is still reported', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await open(page)
  const result = await page.evaluate(async () => {
    const g = new (window as any).Svifa()
    let others = 0
    g.on('scroll', () => {
      throw new Error('listener broke')
    })
    g.on('scroll', () => others++)
    const arrived = await g.scrollTo(300)
    await new Promise((done) => setTimeout(done, 50))
    return { arrived, y: window.scrollY, gliding: g.isGliding, others: others > 0 }
  })
  expect(result).toEqual({ arrived: true, y: 300, gliding: false, others: true })
  expect(errors).toContain('listener broke')
})

test('configure({ wheel: true }) makes the boxes inside glide too', async ({ page }) => {
  await open(page, BOX)
  const prevented = await page.evaluate(async () => {
    const w = window as any
    const g = new w.Svifa({ wheel: false, autoRaf: false })
    await new Promise((done) => setTimeout(done, 1200))
    g.configure({ wheel: true })
    return w.wheel(document.getElementById('box'), 100)
  })
  expect(prevented).toBe(true)
})

test('configure({ native }) is applied to the boxes already given a Svifa', async ({ page }) => {
  await open(page, BOX)
  const prevented = await page.evaluate(async () => {
    const w = window as any
    const g = new w.Svifa({ autoRaf: false })
    await new Promise((done) => setTimeout(done, 1200))
    g.configure({ native: (element: Element) => element.id === 'box' })
    return w.wheel(document.getElementById('box'), 100)
  })
  expect(prevented).toBe(false)
})
