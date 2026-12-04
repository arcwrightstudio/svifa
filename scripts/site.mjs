// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Puts the demo page together in _site/: the page in site/, with the build of Svifa and the logo it shows. Run after `npm run build`.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))

rmSync(at('_site'), { recursive: true, force: true })
cpSync(at('site'), at('_site'), { recursive: true })
for (const file of ['dist/svifa.global.min.js', 'svifa.css', '.github/assets/logo-light.svg', '.github/assets/logo-dark.svg']) {
  cpSync(at(file), at(`_site/${file.split('/').at(-1)}`))
}
cpSync(at('.github/assets/icon-64.png'), at('_site/icon-64.png'))
// the logos carry a plate for the README, whose ground is not theirs to know; the page's ground is its own
for (const name of ['logo-light.svg', 'logo-dark.svg']) {
  const svg = readFileSync(at(`_site/${name}`), 'utf8')
  writeFileSync(at(`_site/${name}`), svg.replace(/<rect x="-20" y="-20"[^>]*\/>\n?/, ''))
}
console.log('The demo page is in _site/: open _site/index.html')
