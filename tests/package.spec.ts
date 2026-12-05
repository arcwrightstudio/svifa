// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The package as a project receives it: importable on a server without a page, usable from CommonJS, and typed for both.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { parse } from 'acorn'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
// a script run by Node from inside the project (so bare names such as 'react' resolve), in the ignored test-results folder
const node = (code: string, type: 'module' | 'commonjs') => {
  mkdirSync(join(root, 'test-results'), { recursive: true })
  const dir = mkdtempSync(join(root, 'test-results', 'node-'))
  const file = join(dir, type === 'module' ? 'check.mjs' : 'check.cjs')
  writeFileSync(file, code)
  return execFileSync(process.execPath, [file], { cwd: root, encoding: 'utf8' }).trim()
}

// whether an edition of ECMAScript reads a built file as it stands
const reads = (file: string, ecmaVersion: 2019 | 2020) => {
  try {
    const sourceType = /\.global(\.min)?\.js$|\.cjs$/.test(file) ? 'script' : 'module'
    parse(readFileSync(join(root, file), 'utf8'), { ecmaVersion, sourceType })
    return true
  } catch {
    return false
  }
}
// the entries an older build tool can be using: Nuxt 3, Angular 19 and Solid 2 never came with one that stops at ES2019
const LEGACY = ['react', 'vue', 'svelte', 'solid']
const built = (folder: string) => [
  ...['svifa', ...LEGACY].flatMap((entry) => [`${folder}/${entry}.js`, `${folder}/${entry}.cjs`]),
  `${folder}/svifa.global.js`,
  `${folder}/svifa.global.min.js`,
]

test.describe('the package', () => {
  test('ships ES2020, and lowers nothing further than that', () => {
    for (const file of built('dist')) expect(reads(file, 2020), file).toBe(true)
    expect(reads('dist/svifa.global.min.js', 2019)).toBe(false)
  })

  test('carries all of it in ES2019 as well, under legacy, for older browsers and build tools', () => {
    for (const file of built('dist/legacy')) expect(reads(file, 2019), file).toBe(true)
    const paths = ['legacy', ...LEGACY.map((entry) => `legacy/${entry}`)]
    // by the package's exports
    const found = node(
      `console.log(JSON.stringify(${JSON.stringify(paths)}.map((path) => require.resolve('@arcwrightstudio/svifa/' + path))))`,
      'commonjs'
    )
    expect((JSON.parse(found) as string[]).map((file) => relative(root, file).split(sep).join('/'))).toEqual(
      ['svifa', ...LEGACY].map((entry) => `dist/legacy/${entry}.cjs`)
    )
    // and by folder, for a build tool that reads no exports (webpack 4)
    for (const path of paths) {
      const stub = JSON.parse(readFileSync(join(root, path, 'package.json'), 'utf8'))
      const entry = path === 'legacy' ? 'svifa' : path.slice('legacy/'.length)
      expect([stub.main, stub.module, stub.types].map((to) => join(root, path, to))).toEqual(
        [`dist/legacy/${entry}.cjs`, `dist/legacy/${entry}.js`, `dist/${entry}.d.ts`].map((to) => join(root, to))
      )
    }
    // a framework's entry there takes the core from beside it, never the ES2020 one
    for (const entry of LEGACY) expect(readFileSync(join(root, `dist/legacy/${entry}.js`), 'utf8')).toContain('"./svifa.js"')
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).files).toContain('legacy')
  })

  test('scrolls from the ES2019 script build as from the other', async ({ page }) => {
    await page.setContent('<!doctype html><div style="height: 4000px"></div>')
    await page.addScriptTag({ path: join(root, 'dist/legacy/svifa.global.min.js') })
    const arrived = await page.evaluate(async () => {
      const Svifa = (window as unknown as { Svifa: new () => { scrollTo(y: number): Promise<boolean> } }).Svifa
      return [await new Svifa().scrollTo(500), window.scrollY]
    })
    expect(arrived).toEqual([true, 500])
  })

  // DevTools names an object by its class, so the one a developer holds keeps its name through minifying
  test('calls the class Svifa in every script build', () => {
    for (const file of built('dist')
      .concat(built('dist/legacy'))
      .filter((file) => file.includes('.global'))) {
      const window: { Svifa?: { name: string } } = {}
      runInNewContext(readFileSync(join(root, file), 'utf8'), { window })
      expect(window.Svifa?.name, file).toBe('Svifa')
    }
  })

  // a private name is written with a leading underscore, which is how the build knows that it may shorten it
  test('writes every private name with an underscore, and shortens them all in what it builds', () => {
    const source = readdirSync(join(root, 'src'))
      .map((file) => readFileSync(join(root, 'src', file), 'utf8'))
      .join('\n')
    // (at the start of a line, or among a constructor's parameters on one line)
    const declared = [
      ...source.matchAll(
        /(?:^\s+|constructor\([^)\n]*?)(?:private|protected) (?:static )?(?:override )?(?:readonly )?(?:async )?(?:get |set )?(\w+)/gm
      ),
    ].map((found) => found[1]!)
    expect(declared.length).toBeGreaterThan(100)
    expect(
      declared.filter((name) => !name.startsWith('_')),
      'private, without its underscore'
    ).toEqual([])
    // (read where they are properties: a constructor's parameter keeps its name, and a shortened name is at most three long)
    for (const file of ['svifa.js', 'svifa.cjs', 'svifa.global.js', 'svifa.global.min.js', 'legacy/svifa.js']) {
      const code = readFileSync(join(root, 'dist', file), 'utf8')
      expect(
        declared.filter((name) => name.length > 3 && new RegExp(`\\.${name}\\b`).test(code)),
        file
      ).toEqual([])
    }
  })

  // so a property a developer adds to a Svifa, or to a class of their own made from it, never lands on one of Svifa's
  test('keeps to names with an underscore for everything on a Svifa that is not public', async ({ page }) => {
    await page.setContent('<!doctype html><div style="height: 4000px"></div>')
    await page.addScriptTag({ path: join(root, 'dist/svifa.global.min.js') })
    const keys = await page.evaluate(() => {
      const Svifa = (window as unknown as { Svifa: new () => object }).Svifa
      return Object.keys(new Svifa())
    })
    const types = readFileSync(join(root, 'dist/svifa.d.ts'), 'utf8')
    const open = (name: string) => new RegExp(`^\\s+(?:readonly )?(?:get )?${name}\\??[:(]`, 'm').test(types)
    expect(keys.filter((name) => !name.startsWith('_') && !open(name))).toEqual([])
    expect(keys.filter((name) => name.startsWith('_')).length).toBeGreaterThan(20)
  })

  test('is as small as the README says, minified and gzipped, to within half a kilobyte', () => {
    const said = /about (\d+(?:\.\d+)?) kB minified and gzipped/.exec(readFileSync(join(root, 'README.md'), 'utf8'))
    expect(said, 'the README gives the size as "about N kB minified and gzipped"').not.toBeNull()
    const size = gzipSync(readFileSync(join(root, 'dist/svifa.global.min.js')), { level: 9 }).length / 1000
    expect(Math.abs(size - Number(said![1]))).toBeLessThan(0.5)
  })

  // the limit: past it, the weight is brought down, or the limit raised for a reason worth the bytes
  test('stays under 16.9 kB minified and gzipped', () => {
    expect(gzipSync(readFileSync(join(root, 'dist/svifa.global.min.js')), { level: 9 }).length).toBeLessThan(16_900)
  })

  test('leaves drawing between pixels out of what a bundled app loads first, and keeps every other build whole', async () => {
    const bundled = await build({
      stdin: { contents: "import Svifa from './dist/svifa.js'\nnew Svifa()", resolveDir: root },
      bundle: true,
      splitting: true,
      format: 'esm',
      minify: true,
      write: false,
      metafile: true,
      outdir: join(root, 'test-results', 'first-load'),
      absWorkingDir: root,
    })
    const outputs = bundled.metafile.outputs
    const first = new Set([Object.keys(outputs).find((file) => outputs[file]!.entryPoint)!])
    for (const file of first)
      for (const found of outputs[file]!.imports) if (found.kind === 'import-statement') first.add(found.path)
    const sizes = bundled.outputFiles
      .filter((file) => first.has(relative(root, file.path).split(sep).join('/')))
      .map((file) => gzipSync(file.contents, { level: 9 }).length)
    expect(Object.keys(outputs).length).toBeGreaterThan(first.size)
    expect(sizes.reduce((all, size) => all + size, 0)).toBeLessThan(13_100)
    for (const file of [...built('dist/legacy'), 'dist/svifa.cjs', 'dist/svifa.global.js', 'dist/svifa.global.min.js'])
      expect(readFileSync(join(root, file), 'utf8'), file).not.toMatch(/\bimport\(/)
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
