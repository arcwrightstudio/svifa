// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The Solid 2 entry, in a real Solid 2 app. Solid 2 is installed beside the tests (tests/solid-2), since the project's own
// solid-js is Solid 1.
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { glide, mountApp, otherVersion } from './app'
import { expect, test } from './fixtures'

process.env.SVIFA_SOLID2_DIR ??= fileURLToPath(new URL('solid-2/node_modules', import.meta.url))

const APP = `
import { createComponent, createEffect, createSignal } from 'solid-js'
import { render } from '@solidjs/web'
import { SmoothScroll, useSvifa } from '../src/solid2'

const w = window as any
w.reports = 0

function Probe() {
  const svifa = useSvifa(() => w.reports++)
  createEffect(() => svifa(), (current) => { w.probe = current })
  return null
}

const [lerp, setLerp] = createSignal(0.1)
const [axis, setAxis] = createSignal('vertical')
const [on, setOn] = createSignal(true)
Object.assign(w, { setLerp, setAxis, setOn })

function Page() {
  const shown = () =>
    on()
      ? createComponent(SmoothScroll, {
          get lerp() { return lerp() },
          get axis() { return axis() as any },
          autoRaf: false,
          get children() { return createComponent(Probe, {}) },
        })
      : null
  return shown as any
}

function Box() {
  const box = document.createElement('div')
  box.id = 'box'
  box.style.cssText = 'height: 300px; overflow: auto'
  box.append(Object.assign(document.createElement('div'), { style: 'height: 3000px' }))
  return [box, createComponent(SmoothScroll, { scroller: () => box, autoRaf: false, get children() { return createComponent(Probe, {}) } })] as any
}

render(() => createComponent(w.which === 'box' ? Box : Page, {}), document.getElementById('root')!)
`

const mount = (page: Page, which: 'page' | 'box') =>
  mountApp(page, 'solid2', APP, { globals: { which }, esbuild: { plugins: otherVersion('solid2', ['solid-js', '@solidjs/web']) } })

test('Solid 2: SmoothScroll makes one Svifa, retunes it, makes it again when what it scrolls changes, and takes it off when it leaves', async ({
  page,
}) => {
  const warnings: string[] = []
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()))
  const errors = await mount(page, 'page')
  const first = await page.evaluate(() => {
    const w = window as any
    w.made = w.probe
    return { prevented: w.wheel(window, 200), lerp: w.made.options.lerp }
  })
  expect(first).toEqual({ prevented: true, lerp: 0.1 })
  await glide(page)
  expect(await page.evaluate(() => [window.scrollY, (window as any).reports > 0])).toEqual([200, true])

  await page.evaluate(() => (window as any).setLerp(0.3))
  await page.waitForFunction(() => (window as any).probe.options.lerp === 0.3)
  expect(await page.evaluate(() => (window as any).probe === (window as any).made)).toBe(true)

  await page.evaluate(() => (window as any).setAxis('horizontal'))
  await page.waitForFunction(() => (window as any).probe && (window as any).probe !== (window as any).made)
  expect(await page.evaluate(() => (window as any).probe.options.axis)).toBe('horizontal')

  await page.evaluate(() => (window as any).setOn(false))
  await page.waitForFunction(() => !document.documentElement.classList.contains('svifa'))
  expect(errors).toEqual([])
  expect(warnings).toEqual([])
})

test('Solid 2: SmoothScroll takes a function that returns an element as its scroller', async ({ page }) => {
  const errors = await mount(page, 'box')
  await page.evaluate(() => (window as any).wheel(document.getElementById('box'), 150))
  await glide(page)
  expect(await page.evaluate(() => [document.getElementById('box')!.scrollTop, window.scrollY])).toEqual([150, 0])
  expect(errors).toEqual([])
})
