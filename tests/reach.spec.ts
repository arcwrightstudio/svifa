// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// How far Svifa's reach goes: how a flick glides, movements taken over elements outside the scroller, finding the Svifa of a
// scroller, and giving way when a link leads to another page of an app.
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { open, settle } from './setup'

// touch(type, y, at, target): one event of one finger; flick(target): a finger dragged up 200 pixels and lifted on the move
async function ready(page: Page, body = '', css = '') {
  await open(page, body, css)
  await page.evaluate(() => {
    const w = window as any
    let began = 0
    w.touch = (type: string, y: number | null, at = 0, target: EventTarget = document.body, x = 400) => {
      if (type === 'touchstart') began = performance.now()
      const event = new Event(type, { bubbles: true, cancelable: true, composed: true })
      const fingers = y === null ? [] : [{ identifier: 0, clientX: x, clientY: y, target }]
      Object.defineProperty(event, 'touches', { value: fingers })
      Object.defineProperty(event, 'changedTouches', { value: fingers })
      Object.defineProperty(event, 'timeStamp', { value: began + at })
      target.dispatchEvent(event)
      return event.defaultPrevented
    }
    w.flick = (target?: EventTarget) => {
      w.touch('touchstart', 700, 0, target)
      let prevented = false
      for (let i = 1; i <= 10; i++) {
        prevented = w.touch('touchmove', 700 - 20 * i, i * 16, target)
        w.frame(w.g)
      }
      w.touch('touchend', null, 161, target)
      return prevented
    }
  })
}

// how far the page goes on after the finger lifts
async function flicked(page: Page, options: Record<string, unknown>) {
  await ready(page)
  await page.evaluate((options) => {
    const w = window as any
    w.g = new w.Svifa({ autoRaf: false, touch: true, ...options })
    w.flick()
  }, options)
  await settle(page)
  return (await page.evaluate(() => window.scrollY)) - 200
}

test.describe('how a flick glides', () => {
  test('flickSpeed sets how far it goes, and flickLerp how soon it comes to rest', async ({ page }) => {
    const usual = await flicked(page, {})
    expect(usual).toBeGreaterThan(250)
    expect(Math.abs((await flicked(page, { flickSpeed: 2 })) - 2 * usual)).toBeLessThan(3)
    expect(await flicked(page, { flickSpeed: 0 })).toBe(0)
    // closing in twice as fast from the same speed, it goes half as far
    expect(Math.abs((await flicked(page, { flickLerp: 0.1 })) - usual / 2)).toBeLessThan(3)
    expect(await flicked(page, { flickLerp: Number.NaN, flickSpeed: Number.NaN })).toBe(usual)
  })

  test('both retune a running Svifa', async ({ page }) => {
    await ready(page)
    await page.evaluate(() => {
      const w = window as any
      w.g = new w.Svifa({ autoRaf: false, touch: true })
      w.g.configure({ flickSpeed: 0, flickLerp: 0.2 })
      w.flick()
    })
    await settle(page)
    expect(await page.evaluate(() => [window.scrollY, (window as any).g.options.flickLerp])).toEqual([200, 0.2])
  })
})

const PANEL = `<header id="head" style="position: fixed; top: 0; left: 0; right: 0; height: 50px">head</header>
  <main id="main" style="position: fixed; top: 50px; left: 0; right: 0; bottom: 0; overflow: auto"><div class="tall" id="in"></div></main>`

test.describe('eventsTarget', () => {
  test('the wheel and a finger over it move the scroller, which still takes its own, until destroy', async ({ page }) => {
    await ready(page, PANEL)
    const first = await page.evaluate(() => {
      const w = window as any
      const head = document.getElementById('head')!
      w.main = document.getElementById('main')
      w.g = new w.Svifa({ scroller: w.main, eventsTarget: head, touch: true, autoRaf: false })
      return w.wheel(head, 100)
    })
    expect(first).toBe(true)
    await settle(page)
    expect(await page.evaluate(() => (window as any).main.scrollTop)).toBe(100)
    await page.evaluate(() => (window as any).wheel(document.getElementById('in'), 100))
    await settle(page)
    expect(await page.evaluate(() => (window as any).main.scrollTop)).toBe(200)
    expect(await page.evaluate(() => (window as any).flick(document.getElementById('head')))).toBe(true)
    await settle(page)
    expect(await page.evaluate(() => (window as any).main.scrollTop)).toBeGreaterThan(600)
    const after = await page.evaluate(() => {
      const w = window as any
      const head = document.getElementById('head')!
      w.g.destroy()
      return [w.wheel(head, 100), w.flick(head)]
    })
    expect(after).toEqual([false, false])
  })

  test('an element around the scroller takes each movement once', async ({ page }) => {
    await ready(page, PANEL)
    await page.evaluate(() => {
      const w = window as any
      w.main = document.getElementById('main')
      w.asked = 0
      w.g = new w.Svifa({ scroller: w.main, eventsTarget: window, autoRaf: false, input: () => void w.asked++ })
      w.wheel(document.getElementById('in'), 100)
    })
    await settle(page)
    expect(await page.evaluate(() => [(window as any).main.scrollTop, (window as any).asked])).toEqual([100, 1])
    // at the end, what the scroller leaves to the browser is not asked about a second time on the way up
    const end = await page.evaluate(() => {
      const w = window as any
      w.main.scrollTop = 100000
      w.asked = 0
      return [w.wheel(document.getElementById('in'), 100), w.asked]
    })
    expect(end).toEqual([false, 1])
  })

  test('a scrolling box inside it takes its own turns', async ({ page }) => {
    await ready(
      page,
      `${PANEL}<aside id="side" style="position: fixed; top: 60px; right: 0; width: 100px; z-index: 2">
         <div id="box" style="height: 100px; overflow: auto"><div style="height: 900px"></div></div></aside>`
    )
    await page.evaluate(() => {
      const w = window as any
      w.main = document.getElementById('main')
      w.g = new w.Svifa({ scroller: w.main, eventsTarget: document.getElementById('side'), nested: 'native', autoRaf: false })
      w.taken = w.wheel(document.getElementById('box'), 100)
    })
    expect(await page.evaluate(() => [(window as any).taken, (window as any).g.isGliding])).toEqual([false, false])
  })
})

test.describe('Svifa.get', () => {
  test('is the Svifa of a scroller, one made for a box inside too, and null without one', async ({ page }) => {
    await ready(
      page,
      '<div id="box" style="height: 200px; overflow: auto"><div style="height: 900px"></div></div><div class="tall"></div>'
    )
    const seen = await page.evaluate(() => {
      const w = window as any
      const box = document.getElementById('box')!
      const none = w.Svifa.get(window)
      const g = (w.g = new w.Svifa({ autoRaf: false }))
      const page = [w.Svifa.get(window) === g, w.Svifa.get(document.documentElement) === g, w.Svifa.get(document.body) === g]
      w.wheel(box, 50)
      const inside = w.Svifa.get(box)
      const made = inside instanceof w.Svifa && inside !== g
      g.destroy()
      return { none, page, made, after: [w.Svifa.get(window), w.Svifa.get(box)] }
    })
    expect(seen).toEqual({ none: null, page: [true, true, true], made: true, after: [null, null] })
  })
})

test.describe('stopOnNavigate', () => {
  const LINKS = '<a id="away" href="/other">away</a><a id="here" href="#low">here</a><div class="tall"></div><p id="low">low</p>'

  for (const [on, gliding] of [
    [true, false],
    [false, true],
  ]) {
    test(`${on ? 'stops' : 'left off, leaves'} a glide when a link to another page of an app is followed`, async ({ page }) => {
      await ready(page, LINKS)
      const result = await page.evaluate((on) => {
        const w = window as any
        // an app's router takes the click for itself, as routers do
        for (const link of document.querySelectorAll('a')) link.addEventListener('click', (event) => event.preventDefault())
        w.g = new w.Svifa({ autoRaf: false, stopOnNavigate: on })
        w.wheel(window, 500)
        w.frame(w.g, 60, 3)
        document.getElementById('here')!.click()
        const same = w.g.isGliding
        document.getElementById('away')!.click()
        return [same, w.g.isGliding]
      }, on)
      expect(result).toEqual([true, gliding])
    })
  }
})

test.describe('selected text', () => {
  test('a finger on the end of a selection is the browser own, so its handles can be dragged', async ({ page }) => {
    await ready(
      page,
      '<p id="text" style="margin: 600px 0 0; font: 20px/30px monospace">selected words here</p><div class="tall"></div>'
    )
    const result = await page.evaluate(() => {
      const w = window as any
      w.g = new w.Svifa({ autoRaf: false, touch: true })
      getSelection()!.selectAllChildren(document.getElementById('text')!)
      const box = getSelection()!.getRangeAt(0).getBoundingClientRect()
      const drag = (x: number, y: number) => {
        w.touch('touchstart', y, 0, document.body, x)
        const taken = w.touch('touchmove', y - 30, 16, document.body, x)
        w.touch('touchend', null, 300)
        return taken
      }
      return [drag(box.left, box.bottom + 10), drag(box.right, box.bottom + 10), drag(box.left + 300, box.top - 300)]
    })
    expect(result).toEqual([false, false, true])
  })
})

test('a router on the link that changes the address at once still has the glide stopped', async ({ page }) => {
  await ready(page, '<a id="away" href="/other">away</a><div class="tall"></div>')
  const gliding = await page.evaluate(() => {
    const w = window as any
    document.getElementById('away')!.addEventListener('click', (event) => {
      event.preventDefault()
      history.pushState(null, '', '/other')
    })
    w.g = new w.Svifa({ autoRaf: false, stopOnNavigate: true })
    w.wheel(window, 500)
    w.frame(w.g, 60, 3)
    document.getElementById('away')!.click()
    return w.g.isGliding
  })
  expect(gliding).toBe(false)
})

test('the ends of a selection over lines of right-to-left text are left to the browser too', async ({ page }) => {
  await ready(
    page,
    '<p id="text" dir="rtl" style="margin: 500px 0 0 100px; width: 330px; font: 20px/90px monospace">אבגדה וזחטי אבגדה וזחטי אבגדה וזחטי אבגדה</p><div class="tall"></div>'
  )
  const result = await page.evaluate(() => {
    const w = window as any
    w.g = new w.Svifa({ autoRaf: false, touch: true })
    getSelection()!.selectAllChildren(document.getElementById('text')!)
    const rects = getSelection()!.getRangeAt(0).getClientRects()
    const first = rects[0]
    const last = rects[rects.length - 1]
    const drag = (x: number, y: number) => {
      w.touch('touchstart', y, 0, document.body, x)
      const taken = w.touch('touchmove', y - 30, 16, document.body, x)
      w.touch('touchend', null, 300)
      return taken
    }
    // the selection starts at the right of its first line and ends at the left of its last, which is shorter
    return { lines: rects.length > 1, start: drag(first.right, first.top + 10), end: drag(last.left, last.bottom - 10) }
  })
  expect(result).toEqual({ lines: true, start: false, end: false })
})
