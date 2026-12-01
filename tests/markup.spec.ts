// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Markup that shadows the DOM's own properties (a form control named "parentElement" is what form.parentElement then returns, and
// the control's parent is the form again): Svifa walks the page without being led round in a circle by it.
import { expect, test } from './fixtures'
import { open } from './setup'

const NAMES = ['parentElement', 'children', 'getAttribute', 'hasAttribute', 'querySelectorAll', 'contains', 'scrollHeight']
const shadowing = NAMES.map((name) => `<input name="${name}">`).join('')

const FORMS: Record<string, string> = {
  'a scrolling box inside': `<form id="form">${shadowing}<div id="inner" style="overflow: auto; height: 40px"><p>a</p><p style="height: 80px">b</p></div></form>`,
  'a sticky element inside': `<div><form id="form">${shadowing}<div id="inner" style="position: sticky; top: 0; z-index: 1">x</div></form></div>`,
  'a box left to the browser': `<form id="form">${shadowing}<div id="inner" data-svifa-native style="overflow: auto; height: 40px"><p>a</p><p style="height: 80px">b</p></div></form>`,
  'a form that scrolls': `<form id="form" style="overflow: auto; height: 40px">${shadowing}<div id="inner" style="height: 200px"></div></form>`,
}

for (const [name, form] of Object.entries(FORMS)) {
  test(`a form that shadows DOM properties, with ${name}, neither hangs nor stops the page gliding`, async ({ page }) => {
    test.setTimeout(20_000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(String(error)))
    await open(page, `<div class="tall">${form}</div>`)
    const result = await page.evaluate(async () => {
      const w = window as any
      const g = new w.Svifa({ autoRaf: false, anchors: true })
      // the idle-time choice of what to draw between pixels
      await new Promise((done) => setTimeout(done, 1200))
      const inner = document.getElementById('inner')!
      w.wheel(inner, 120)
      w.wheel(window, 200)
      for (let i = 0; i < 400; i++) w.frame(g)
      // a change inside the form, as a lazy loader or a highlighter makes
      inner.append(document.createElement('b'))
      inner.classList.add('seen')
      await new Promise((done) => setTimeout(done, 400))
      void g.scrollTo(inner)
      for (let i = 0; i < 400; i++) w.frame(g)
      const gliding = g.isGliding
      g.destroy()
      return { gliding, moved: window.scrollY + document.getElementById('form')!.scrollTop >= 0 }
    })
    expect(result).toEqual({ gliding: false, moved: true })
    expect(errors).toEqual([])
  })
}

// a form that is itself where Svifa is sent, or a snap area: it is measured as the DOM has it, whatever its controls are called
for (const name of ['getBoundingClientRect', 'getClientRects', 'children', 'hasAttribute']) {
  test(`a form with a control named ${name} can be scrolled to, followed as a link and snapped to`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(String(error)))
    await open(
      page,
      `<a id="link" href="#form">to the form</a><div style="height: 900px"></div><form id="form" style="height: 300px; scroll-snap-align: start; margin: 0"><input name="${name}"></form><div style="height: 2000px"></div>`,
      'html { scroll-snap-type: y proximity; }'
    )
    const result = await page.evaluate(async () => {
      const w = window as any
      const form = document.querySelectorAll('form')[0]
      const top = Math.round(form.offsetTop)
      const g = new w.Svifa({ autoRaf: false, anchors: true, snap: true })
      void g.scrollTo('#form')
      for (let i = 0; i < 600 && g.isGliding; i++) w.frame(g)
      const sent = Math.round(window.scrollY)
      await g.scrollTo(0, { immediate: true })
      ;(document.getElementById('link') as HTMLElement).focus()
      ;(document.getElementById('link') as HTMLElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 0 })
      )
      for (let i = 0; i < 600 && g.isGliding; i++) w.frame(g)
      return { sent: sent - top, followed: Math.round(window.scrollY) - top }
    })
    expect(result).toEqual({ sent: 0, followed: 0 })
    expect(errors).toEqual([])
  })
}

test('a fixed element inside a shadowing form still keeps the block around it off its own layer @chromium-only', async ({
  page,
}) => {
  await open(
    page,
    '<div id="section"><form><input name="style"><div style="position: fixed; top: 0">pinned</div></form><p>text</p></div><div class="tall"></div>'
  )
  const will = await page.evaluate(async () => {
    new (window as any).Svifa()
    await new Promise((done) => setTimeout(done, 1200))
    return getComputedStyle(document.getElementById('section')!).willChange
  })
  expect(will).not.toContain('translate')
})

test('a scrolling form that shadows addEventListener is refused plainly, and leaves nothing behind', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await open(
    page,
    '<form id="form" style="overflow: auto; height: 100px"><input name="addEventListener"><div style="height: 500px"></div></form><div class="tall"></div>'
  )
  const said = await page.evaluate(async () => {
    const w = window as any
    const g = new w.Svifa({ autoRaf: false })
    await new Promise((done) => setTimeout(done, 1200))
    w.wheel(document.querySelector('form div'), 100)
    const attempt = () => {
      try {
        new w.Svifa({ scroller: document.getElementById('form') })
        return 'made'
      } catch (error) {
        return (error as Error).message
      }
    }
    const said = [attempt(), attempt()]
    g.destroy()
    return said
  })
  for (const message of said) expect(message).toContain('Svifa: this form')
  expect(errors).toEqual([])
})

test('a key takes over from a glide on a form with a control named isContentEditable', async ({ page }) => {
  await open(page, '<form id="form" tabindex="0"><input name="isContentEditable"></form><div class="tall"></div>')
  const gliding = await page.evaluate(() => {
    const w = window as any
    const g = new w.Svifa({ autoRaf: false })
    void g.scrollTo(2000)
    w.frame(g, 60, 3)
    document.querySelector('form')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }))
    return g.isGliding
  })
  expect(gliding).toBe(false)
})
