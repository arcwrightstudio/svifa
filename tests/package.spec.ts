// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The package as a project receives it: importable on a server without a page, usable from CommonJS, and typed for both.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'

const root = fileURLToPath(new URL('..', import.meta.url))
// a script run by Node from inside the project (so bare names such as 'react' resolve), in the ignored test-results folder
const node = (code: string, type: 'module' | 'commonjs') => {
  mkdirSync(join(root, 'test-results'), { recursive: true })
  const dir = mkdtempSync(join(root, 'test-results', 'node-'))
  const file = join(dir, type === 'module' ? 'check.mjs' : 'check.cjs')
  writeFileSync(file, code)
  return execFileSync(process.execPath, [file], { cwd: root, encoding: 'utf8' }).trim()
}

test.describe('the package', () => {
  test('is as small as the README says, minified and gzipped, to within half a kilobyte', () => {
    const said = /about (\d+(?:\.\d+)?) kB minified and gzipped/.exec(readFileSync(join(root, 'README.md'), 'utf8'))
    expect(said, 'the README gives the size as "about N kB minified and gzipped"').not.toBeNull()
    const size = gzipSync(readFileSync(join(root, 'dist/svifa.global.min.js')), { level: 9 }).length / 1000
    expect(Math.abs(size - Number(said![1]))).toBeLessThan(0.5)
  })

  // the limit: past it, the weight is brought down, or the limit raised for a reason worth the bytes
  test('stays under 18.5 kB minified and gzipped', () => {
    expect(gzipSync(readFileSync(join(root, 'dist/svifa.global.min.js')), { level: 9 }).length).toBeLessThan(18_500)
  })

  test('has every option and member of Svifa in the README and in llms.txt', () => {
    const types = readFileSync(join(root, 'dist/svifa.d.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const names = new Set(
      [...types.matchAll(/^(?: {2}|\t)(?!private|protected)(?:static |readonly |declare )*(?:get |set )?([a-zA-Z]\w*)\??[:(<]/gm)]
        .map((found) => found[1]!)
        .filter((name) => name !== 'constructor')
    )
    expect(names.size).toBeGreaterThan(40)
    for (const file of ['README.md', 'llms.txt']) {
      const text = readFileSync(join(root, file), 'utf8')
      const missing = [...names].filter((name) => !new RegExp(`\\b${name}\\b`).test(text))
      expect(missing, `missing from ${file}`).toEqual([])
    }
  })

  // SECURITY.md promises the review again for every minor version: a version it has not seen is not released
  test('has a security review in SECURITY.md of this minor version', () => {
    const minor = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
      .version.split('.')
      .slice(0, 2)
      .join('.')
    const review = /## Security review\s+The latest review was on [^,]+, of version (\d+\.\d+)\./.exec(
      readFileSync(join(root, 'SECURITY.md'), 'utf8')
    )
    expect(review?.[1]).toBe(minor)
  })

  test('imports on a server (no window), and says plainly what to do if constructed there', () => {
    const out = node(
      `import Svifa, { Svifa as Named, easeOut, version } from ${JSON.stringify(pathToFileURL(join(root, 'dist/svifa.js')).href)}
       let message = ''
       try { new Svifa() } catch (error) { message = error.message }
       console.log(JSON.stringify({ same: Svifa === Named, easeOut: typeof easeOut, version, message }))`,
      'module'
    )
    const result = JSON.parse(out)
    expect(result.same).toBe(true)
    expect(result.easeOut).toBe('function')
    expect(result.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(result.message).toContain('in the browser')
  })

  test('requires from CommonJS', () => {
    const out = node(
      `const svifa = require(${JSON.stringify(join(root, 'dist/svifa.cjs'))})
       console.log(JSON.stringify({ named: typeof svifa.Svifa, fallback: typeof svifa.default, same: svifa.Svifa === svifa.default }))`,
      'commonjs'
    )
    expect(JSON.parse(out)).toEqual({ named: 'function', fallback: 'function', same: true })
  })

  test('renders the React entry on the server: the children render, and useSvifa() is null there', () => {
    const out = node(
      `import { createElement as h } from 'react'
       import { renderToString } from 'react-dom/server'
       import { SmoothScroll, useSvifa } from ${JSON.stringify(pathToFileURL(join(root, 'dist/react.js')).href)}
       let seen = 'not rendered'
       function Probe() { seen = useSvifa(); return h('p', null, 'child') }
       const html = renderToString(h(SmoothScroll, { lerp: 0.08 }, h(Probe)))
       console.log(JSON.stringify({ html, seen }))`,
      'module'
    )
    expect(JSON.parse(out)).toEqual({ html: '<p>child</p>', seen: null })
  })

  test('is typed: a consumer project compiles against the published types', () => {
    const dir = mkdtempSync(join(tmpdir(), 'svifa-types-'))
    writeFileSync(
      join(dir, 'use.ts'),
      `import Svifa, { type SvifaOptions, type ScrollToOptions } from ${JSON.stringify(join(root, 'dist/svifa.js').replace(/\\/g, '/'))}
       const options: SvifaOptions = { lerp: 0.08, subpixel: 'main > section', anchors: { offset: -80 } }
       const svifa = new Svifa(options)
       const go: ScrollToOptions = { offset: -80, lock: true }
       const arrived: Promise<boolean> = svifa.scrollTo('#contact', go)
       const stop: () => void = svifa.on('scroll', ({ scroll, progress, velocity }) => void [scroll, progress, velocity])
       void [arrived, stop]
       // @ts-expect-error an unknown option is refused
       new Svifa({ smooth: true })`
    )
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          module: 'ESNext',
          moduleResolution: 'Bundler',
          target: 'ES2020',
          lib: ['ES2020', 'DOM'],
          skipLibCheck: false,
        },
        files: ['use.ts'],
      })
    )
    execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(dir, 'tsconfig.json')], {
      encoding: 'utf8',
    })
  })

  test('carries its bill of materials: this version, its license, no third-party component, nothing two builds would differ in', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    const bom = JSON.parse(readFileSync(join(root, 'dist/sbom.cdx.json'), 'utf8'))
    expect(pkg.files).toContain('dist')
    expect(bom.bomFormat).toBe('CycloneDX')
    expect(bom.metadata.component).toMatchObject({
      group: '@arcwrightstudio',
      name: 'svifa',
      version: pkg.version,
      purl: `pkg:npm/%40arcwrightstudio/svifa@${pkg.version}`,
      licenses: [{ license: { id: 'MIT' } }],
    })
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([])
    expect(bom.components).toEqual([])
    expect([bom.serialNumber, bom.metadata.timestamp, bom.metadata.tools[0].version]).toEqual([undefined, undefined, undefined])
  })
})
