// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

const { Svifa } = window

for (const [selector, count, text] of [
  ['.box', 30, (i) => `Row ${i}`],
  ['.cards', 6, (i) => `${i}`],
]) {
  const box = document.querySelector(selector)
  for (let i = 1; i <= count; i++) {
    const item = document.createElement('div')
    item.textContent = text(i)
    box.append(item)
  }
}

const page = new Svifa({ anchors: true })
// oxlint-disable-next-line no-new -- it runs for as long as the page does
new Svifa({ scroller: document.querySelector('.cards'), axis: 'horizontal', snap: true })

const show = (id, value) => (document.getElementById(id).textContent = value)
page.on('scroll', ({ scroll, velocity }) => {
  show('at', Math.round(scroll))
  show('speed', Math.round(Math.abs(velocity)))
})

document.getElementById('lerp').addEventListener('input', (event) => {
  page.configure({ lerp: Number(event.target.value) })
  show('lerp-out', event.target.value)
})
for (const name of ['wheel', 'touch']) {
  document.getElementById(name).addEventListener('change', (event) => page.configure({ [name]: event.target.checked }))
}
for (const button of document.querySelectorAll('[data-to]')) {
  button.addEventListener('click', () => page.scrollTo(button.dataset.to))
}
