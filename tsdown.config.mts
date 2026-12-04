// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { minifySync } from 'rolldown/utils'
import { defineConfig, type UserConfig } from 'tsdown'

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string }

// Private names are written with a leading underscore (isolatedDeclarations and the package's tests hold the source to it), and the core
// builds shorten exactly those: to an underscore and a letter or two, never to a bare letter, which a property of a developer's own
// could be. The most used get the shortest, and the list comes from the source alone, so two builds of it name them alike.
const SOURCE = readdirSync('./src')
  .sort()
  .map((file) => readFileSync(`./src/${file}`, 'utf8'))
  .join('')
const PRIVATE = /(?<=\b(?:private|protected) (?:static )?(?:override )?(?:readonly )?(?:async )?(?:get |set )?)_\w+/g
const uses = (name: string) => SOURCE.split(name).length
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const short = (i: number): string =>
  i < LETTERS.length ? LETTERS[i]! : short(Math.floor(i / LETTERS.length) - 1) + short(i % LETTERS.length)
const mangleProps = {
  include: /^_[a-zA-Z]/,
  cache: Object.fromEntries(
    [...new Set(SOURCE.match(PRIVATE))]
      .sort((a, b) => uses(b) - uses(a) || (a < b ? -1 : 1))
      .map((name, i) => [name, `_${short(i)}`])
  ),
}
// a build left readable has its private names shortened and nothing else changed
const readable = { compress: false, mangle: false, codegen: { removeWhitespace: false }, mangleProps }
const minified = { compress: true, codegen: true, mangle: { keepNames: { class: true, function: false } }, mangleProps }

// The ES module build loads drawing between pixels as a second file: layer.lazy.ts takes layer.ts's place. The bundler shortens
// private names only in a build of one file, so each file of this one is shortened here, by the same list.
const later = {
  name: 'svifa-layer-later',
  resolveId: (id: string) => (id === './layer' ? resolve('src/layer.lazy.ts') : null),
  renderChunk(code: string, chunk: { fileName: string }) {
    if (!chunk.fileName.endsWith('.js')) return null // the type declarations pass through here too
    const out = minifySync(chunk.fileName, code, { ...readable, module: true, sourcemap: true })
    if (out.errors.length) throw new Error(out.errors.map((error) => error.message).join('\n'))
    return { code: out.code, map: out.map }
  },
}

// What every build shares: source maps, and the version written in.
const shared: UserConfig = {
  sourcemap: true,
  define: { __VERSION__: JSON.stringify(version) },
  // each build writes its own files into dist/, which the build script empties first
  clean: false,
  // An ES module is a .js file and a CommonJS module a .cjs file, as since 1.0.0. The package itself is "type": "commonjs": Yarn's
  // Plug'n'Play turns on its experimental ES module loader, and says so, for every project that installs a package marked
  // "type": "module". dist/package.json marks what is built as ES modules for Node instead.
  outExtensions: ({ format }) =>
    format === 'es' ? { js: '.js', dts: '.d.ts' } : format === 'cjs' ? { js: '.cjs', dts: '.d.cts' } : undefined,
}

// Declarations are written from the source alone (it states every exported type: isolatedDeclarations in tsconfig.json).
const dts = { generator: 'oxc' } as const

// The entry for each framework, and the modules of that framework it imports.
const FRAMEWORKS: Record<string, RegExp> = {
  react: /^react(\/|$)/,
  vue: /^vue(\/|$)/,
  nuxt: /^@nuxt\//,
  svelte: /^svelte(\/|$)/,
  solid: /^solid-js(\/|$)/,
  solid2: /^solid-js(\/|$)/,
  angular: /^@angular\//,
}

// The entries built a second time under legacy, in ES2019, for older browsers and build tools (webpack 4 cannot parse `?.`). Nuxt 3,
// Angular 19 and Solid 2 never came with such a build tool.
const LEGACY = ['react', 'vue', 'svelte', 'solid']

// Everything Svifa ships, once for each syntax it ships in. The types are written once, beside the ES2020 files.
const builds = (target: 'es2020' | 'es2019', outDir: string, frameworks: string[]): UserConfig[] => {
  const common: UserConfig = { ...shared, target, outDir }
  const types = target === 'es2020' ? dts : false
  return [
    // for bundlers and Node: an ES module and a CommonJS module, each with its types (the CommonJS module carries the class both as
    // Svifa and as default, as the ES module does). The ES module in ES2020 loads drawing between pixels as a second file.
    ...(['esm', 'cjs'] as const).map((format): UserConfig => {
      const split = format === 'esm' && target === 'es2020'
      return {
        ...common,
        entry: { svifa: 'src/index.ts' },
        format,
        platform: 'neutral',
        dts: types,
        minify: split ? false : readable,
        plugins: split ? [later] : [],
        outputOptions: (options) => ({
          ...options,
          ...(format === 'cjs' ? { exports: 'named' as const } : {}),
          ...(split ? { chunkFileNames: 'svifa.[name].js' } : {}),
        }),
        // the folder above legacy is marked too, so one mark covers both
        hooks: split ? { 'build:done': () => writeFileSync('dist/package.json', '{\n  "type": "module"\n}\n') } : {},
      }
    }),
    // Each framework's entry: the core stays out of it and is imported from the file beside it, the one the package's own export names
    // (./svifa.js, ./svifa.cjs), so a project holds one Svifa class whichever entry it uses and no lookup of the package by its name
    // is needed; the framework is the project's own. The React entry is a client component for frameworks with server components
    // (Next.js).
    ...frameworks.map((name): UserConfig => ({
      ...common,
      entry: { [name]: `src/${name}.ts` },
      format: ['esm', 'cjs'],
      platform: 'neutral',
      dts: types,
      deps: { neverBundle: [FRAMEWORKS[name]!, '@arcwrightstudio/svifa'] },
      outputOptions: (options, format) => ({
        ...options,
        // an entry with a default export alone (the Nuxt module) keeps it under that name in CommonJS, as its types say
        ...(format === 'cjs' && name === 'nuxt' ? { exports: 'named' as const } : {}),
        paths: { '@arcwrightstudio/svifa': format === 'cjs' ? './svifa.cjs' : './svifa.js' },
      }),
      banner: name === 'react' ? { js: "'use client'" } : undefined,
    })),
    // for a plain <script> tag: window.Svifa, readable and minified (class names are kept: DevTools still calls it Svifa)
    ...[false, true].map((minify): UserConfig => ({
      ...common,
      entry: { [minify ? 'svifa.global.min' : 'svifa.global']: 'src/global.ts' },
      format: 'iife',
      platform: 'browser',
      minify: minify ? minified : readable,
      // named as written (svifa.global.js), with no format in the name
      outputOptions: (options) => ({ ...options, entryFileNames: '[name].js' }),
    })),
  ]
}

export default defineConfig([...builds('es2020', 'dist', Object.keys(FRAMEWORKS)), ...builds('es2019', 'dist/legacy', LEGACY)])
