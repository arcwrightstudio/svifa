// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Limits the build fails on: what a frame of a glide costs the main thread, that nothing runs while nothing moves, and that a Svifa
// taken off leaves nothing behind. Chromium reports the engine's own counts. The limits are several times what is measured on a
// developer's machine, so a slow runner passes and a change that makes Svifa do much more work does not. (The size has its limit in
// package.spec.ts.)
import type { CDPSession, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open } from './setup'

// a page of 2000 blocks, each with text and an image-sized box, as a long article or a shop's list is
const LONG = Array.from({ length: 2000 }, (_, i) => `<div style="height: 60px"><p>row ${i}</p></div>`).join('')

async function counts(page: Page, session: CDPSession) {
  await page.waitForTimeout(300)
  await session.send('HeapProfiler.collectGarbage')
  const dom = await session.send('Memory.getDOMCounters')
  const heap = await session.send('Runtime.getHeapUsage')
  return { listeners: dom.jsEventListeners, nodes: dom.nodes, heap: heap.usedSize }
}

test('a frame of a glide over a long page costs the main thread little @chromium-only', async ({ page }) => {
  await open(page, LONG)
  const cost = await page.evaluate(async () => {
    const w = window as any
    const g = new w.Svifa({ autoRaf: false })
    await new Promise((done) => setTimeout(done, 1500))
    const took: number[] = []
    for (let turn = 0; turn < 10; turn++) {
      w.wheel(window, 600)
      for (let i = 0; i < 30; i++) {
        const before = performance.now()
        w.frame(g, 120)
        took.push(performance.now() - before)
      }
    }
    took.sort((a, b) => a - b)
    return { median: took[Math.floor(took.length / 2)], slow: took[Math.floor(took.length * 0.95)], frames: took.length }
  })
  test.info().annotations.push({ type: 'measured', description: JSON.stringify(cost) })
  expect(cost.frames).toBe(300)
  // a 120 Hz frame is 8.3 ms
  expect(cost.median).toBeLessThan(1.5)
  expect(cost.slow).toBeLessThan(4)
})

test('asks for no frames and sets no timers while nothing moves @chromium-only', async ({ page }) => {
  await open(page, LONG)
  const asked = await page.evaluate(async () => {
    const w = window as any
    const g = new w.Svifa()
    await new Promise((done) => setTimeout(done, 1500))
    await g.scrollTo(500)
    await new Promise((done) => setTimeout(done, 500))
    let frames = 0
    let timers = 0
    const frame = window.requestAnimationFrame.bind(window)
    const timer = window.setTimeout.bind(window)
    window.requestAnimationFrame = (run) => (frames++, frame(run))
    ;(window as any).setTimeout = (run: () => void, after?: number) => (timers++, timer(run, after))
    await new Promise((done) => timer(done, 1000))
    return { frames, timers }
  })
  expect(asked).toEqual({ frames: 0, timers: 0 })
})

test('a Svifa taken off leaves no listener, node or memory behind, however often one is made @chromium-only', async ({ page }) => {
  await open(page, `${LONG}<div id="box" style="height: 200px; overflow: auto"><div style="height: 2000px"></div></div>`)
  const session = await page.context().newCDPSession(page)
  const cycle = (times: number) =>
    page.evaluate(async (times) => {
      const w = window as any
      for (let i = 0; i < times; i++) {
        const g = new w.Svifa({ autoRaf: false, anchors: true, snap: true, touch: true })
        w.wheel(document.getElementById('box'), 100)
        w.wheel(window, 300)
        w.frame(g, 60, 5)
        g.destroy()
        await new Promise((done) => setTimeout(done))
      }
    }, times)
  // the first rounds fill the engine's own caches
  await cycle(10)
  const before = await counts(page, session)
  await cycle(100)
  const after = await counts(page, session)
  test.info().annotations.push({ type: 'measured', description: JSON.stringify({ before, after }) })
  expect(after.listeners).toBe(before.listeners)
  expect(after.nodes).toBeLessThanOrEqual(before.nodes + 5)
  expect(after.heap - before.heap).toBeLessThan(1_000_000)
})
