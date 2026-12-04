// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The Nuxt module: SmoothScroll and useSvifa from Svifa's Vue entry, there without an import, and svifa.css on every page.
import { addComponent, addImports, defineNuxtModule } from '@nuxt/kit'
import type { NuxtModule } from '@nuxt/schema'

/** The module's own settings, under `svifa` in nuxt.config. */
export interface ModuleOptions {
  /** Add svifa.css to every page. @default true */
  css: boolean
}

const VUE = '@arcwrightstudio/svifa/vue'

/**
 * Svifa as a Nuxt module: `<SmoothScroll>` and `useSvifa` are there without an import, and svifa.css is added.
 *
 * @example
 * // nuxt.config.ts
 * export default defineNuxtConfig({ modules: ['@arcwrightstudio/svifa/nuxt'] })
 */
const svifa: NuxtModule<ModuleOptions> = defineNuxtModule<ModuleOptions>({
  meta: { name: '@arcwrightstudio/svifa', configKey: 'svifa', compatibility: { nuxt: '>=3.0.0' } },
  defaults: { css: true },
  setup(options, nuxt) {
    if (options.css) nuxt.options.css.push('@arcwrightstudio/svifa/svifa.css')
    addComponent({ name: 'SmoothScroll', export: 'SmoothScroll', filePath: VUE })
    addImports({ name: 'useSvifa', from: VUE })
  },
})

export default svifa
