// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The module build, as a bundled app or a browser loads it: drawing between pixels is a second file, asked for once the first Svifa
// that draws is made. Until it has arrived, and if it never does, Svifa glides on whole pixels.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
// plain Playwright, not the fixtures: a coverage run measures the script build alone
import { expect, test, type Page, type Route } from '@playwright/test'
import { ORIGIN, open } from './setup'

const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
const LAYER = /subpixel[^/]*\.js$/
const BODY = '<main><p>text</p><div class="tall"></div></main>'

const serve = (route: Route) =>
  route.fulfill({
    contentType: 'text/javascript',
    body: readFileSync(DIST + new URL(route.request().url()).pathname.slice('/dist/'.length), 'utf8'),
  })

// Opens the test page with the module build as window.Module, its second file answered by `layer`.
async function load(page: Page, layer: (route: Route) => unknown = serve, headers: Record<string, string> = {}) {
  const said: string[] = []
  page.on('console', (message) => message.text().startsWith('Svifa:') && said.push(message.text()))
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await open(page, BODY, '', headers)
  await page.route(`${ORIGIN}/dist/**`, (route) => (LAYER.test(route.request().url()) ? layer(route) : serve(route)))
  await page.route(`${ORIGIN}/app.js`, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: "import Svifa from '/dist/svifa.js'\nwindow.Module = Svifa" })
  )
  await page.addScriptTag({ url: `${ORIGIN}/app.js`, type: 'module' })
  await page.waitForFunction(() => (window as any).Module)
  return { said, errors }
}

// the second file held back until the test lets it through
const held = () => {
  let asked: (route: Route) => void
  const route = new Promise<Route>((resolve) => (asked = resolve))
  return { layer: (r: Route) => asked(r), release: async () => serve(await route), asked: route }
}

const make = (page: Page) => page.evaluate(() => void ((window as any).g = new (window as any).Module()))
const glide = (page: Page) => page.evaluate(async () => [await (window as any).g.scrollTo(500), window.scrollY])
const drawing = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('svifa-subpixel'))
const layers = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>('*')].filter((element) => element.style.willChange).length)

test.describe('the module build', () => {
  test('draws between pixels once its second file has arrived, under a strict script policy too @not-firefox', async ({ page }) => {
    const { errors } = await load(page, serve, { 'Content-Security-Policy': `script-src ${ORIGIN}` })
    await make(page)
    await expect.poll(() => drawing(page)).toBe(true)
    expect(await glide(page)).toEqual([true, 500])
    expect(errors).toEqual([])
  })

  test('glides on whole pixels until the second file has arrived @not-firefox', async ({ page }) => {
    const second = held()
    await load(page, second.layer)
    await make(page)
    await second.asked
    expect(await glide(page)).toEqual([true, 500])
    expect([await drawing(page), await layers(page)]).toEqual([false, 0])
    await second.release()
    await expect.poll(() => drawing(page)).toBe(true)
  })

  test('keeps gliding, and says so once, where the second file cannot be loaded @not-firefox', async ({ page }) => {
    const { said, errors } = await load(page, (route) => route.abort())
    await make(page)
    await expect.poll(() => said.length).toBe(1)
    await page.evaluate(() => {
      const w = window as any
      w.g.destroy()
      w.g = new w.Module()
    })
    expect(await glide(page)).toEqual([true, 500])
    await page.waitForTimeout(300)
    expect(said).toHaveLength(1)
    expect(errors).toEqual([])
  })

  test('leaves the page alone when the second file arrives after destroy() @not-firefox', async ({ page }) => {
    const second = held()
    const { errors } = await load(page, second.layer)
    await make(page)
    await second.asked
    await page.evaluate(() => (window as any).g.destroy())
    await second.release()
    await page.waitForTimeout(500)
    expect([await drawing(page), await layers(page)]).toEqual([false, 0])
    expect(errors).toEqual([])
  })
})
