// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

export default defineNuxtConfig({
  compatibilityDate: '2026-10-01',
  app: { head: { title: 'Svifa with Nuxt' } },
  // Svifa's module: SmoothScroll and useSvifa without an import, and its stylesheet
  modules: ['@arcwrightstudio/svifa/nuxt'],
  css: ['~/assets/style.css'],
  devtools: { enabled: false },
  // Nitro looks @vue/shared up with a trailing slash when it leaves it outside the server bundle, which Node reports as deprecated
  // (DEP0155); bundled in, it is never looked up that way
  nitro: { externals: { inline: ['@vue/shared'] } },
  // package.json holds Vite on 8.3: Nuxt 4.7 sets css.devSourcemap, which Vite 8.4 warns is deprecated
})
