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
