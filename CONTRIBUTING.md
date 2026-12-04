# Contributing to Svifa

Thank you for helping. Bug reports, fixes and improvements to the docs are all welcome.

## Reporting a bug

Open an issue with the bug form. The most useful report links to a page that shows the problem: open one of the
[examples](./examples) on StackBlitz, change it until the problem shows, and paste the link. Say which browser and system you saw it
in, and your display's refresh rate and scaling, since smooth scrolling depends on both.

For a question, or to share a site that uses Svifa, start a [discussion](https://github.com/arcwrightstudio/svifa/discussions) instead.

## Changing the code

Development needs Node 22.18, 24.11, 26 or later. To set up, install the tools, then the browsers the tests run in (once):

```sh
npm ci
npm run setup:solid2   # Solid 2, for its entry's types and tests (the project's own solid-js is Solid 1)
npx playwright install
```

Each check, on its own:

```sh
npm run lint             # oxlint for defects, and Prettier for the code style (npm run format applies it)
npm run typecheck        # the library, then the tests and the config files
npm run build            # dist/: the ES module, the CommonJS file, the script builds, the framework entries, the types, the SBOM
npm test                 # the suite in Chromium, Firefox and WebKit, about a minute
npm run coverage         # how much of src/ the tests run, file by file; fails below the floors in scripts/coverage.mjs
npm run check:package    # the exports and types as every module resolution reads them, and the CDN tags' pinned hashes
npm run check:installs   # installs the packed package with npm, pnpm, Yarn 1 and 4 (Plug'n'Play), Bun and Deno; fails on warnings
npm run check:examples   # builds every example from the packed package with its framework's own tool and drives it in a browser
npm run check:oldest     # each framework entry's tests on the oldest version of its framework that package.json supports
```

A framework entry's tests run against another version of its framework when its variable names a `node_modules` folder that holds
it (`SVIFA_REACT_DIR`, `SVIFA_VUE_DIR`, `SVIFA_SVELTE_DIR`, `SVIFA_SOLID_DIR` or `SVIFA_ANGULAR_DIR`), for example:

```sh
SVIFA_VUE_DIR=../vue-3.3/node_modules npx playwright test tests/vue.spec.ts
```

`check:oldest` does this for the oldest version of each.

### When the checks run

On every pull request and every push to `main`, CI runs the lint, the license lines, the types, the build, the suite in all three
engines on the newest Node release and the newest long-term support release, the coverage floors, the package checks, every example
built and driven in a browser, each framework entry on the oldest version of its framework, and the reproducible build check; a pull
request also gets dependency review and the sign-off check, and CodeQL analyses both. A pull request can merge only once the
required checks pass. Before a version is staged on npm, the Release workflow checks the dependencies with `npm audit` and runs the
lint, the types, the build, the suite and the package checks again.

CI also runs on `main` once a day, and once a week the suite runs against the newest releases of the browsers and the frameworks
(`.github/workflows/newest.yml`). A run on `main`, a release or a publication of the demo page that fails opens an issue labelled
`regression` naming what failed, and the next run that passes closes it. What the tests hold fails the run: behaviour in all three
engines, the work a frame costs, the size limit, the coverage floors, the README's and `llms.txt`'s cover of the API, and a
security review of the minor version being built.

### How it works

Svifa is one object per scroller. Its input handlers (the wheel, keys, touch, same-page links) turn what the reader does into a
place to go, or step aside for the browser. A frame loop, running only while something moves, carries the position toward that
place by the time since the last frame. Each move is written on the browser's own pixel grid, and the part of a pixel left over is
drawn on the chosen elements. Anything else that moves the scroller (a key, the scroll bar, a script) takes over at once. The files:

- `src/svifa.ts`: the `Svifa` class: options, input (wheel, keys, touch, anchors), the frame loop, the motion (a damped approach by
  `lerp`, or a timed curve), what it reports (`scroll` events, one `scrollend` per glide, classes), and the Svifas it makes for the
  scrolling boxes inside its scroller.
- `src/scroller.ts`: the page or a scrolling element along one axis: reading and writing its position on the browser's pixel grid
  (device pixels, or whole CSS pixels in browsers that keep those, learned from the first move), its end, snapping, overflow.
- `src/subpixel.ts`: draws the part of a pixel the browser cannot scroll by as a `translate` on the chosen elements, holding sticky
  elements still while they are held; gives each its layer for as long as Svifa runs, and chooses again when the page changes.
- `src/pick.ts`: which elements Svifa draws between pixels when it chooses them itself: the scroller's top-level blocks, split
  around anything a layer would change.
- `src/target.ts`: what a `scrollTo` target names and the position it stands for (scroll-margin, scroll-padding, nested boxes).
- `src/snap.ts`: snapping (`snap`): the places a scroller may rest, read from its CSS, and which of them a movement rests on. The
  browser has the last word: `src/svifa.ts` asks it where it would rest the scroller before each glide.
- `src/wheel.ts`: a wheel event in pixels, and whether an element inside the scroller takes it itself (the browser, or a box that
  glides).
- `src/types.ts`: the public types; their JSDoc is the reference editors show.
- `src/react.ts`, `src/vue.ts`, `src/svelte.ts`, `src/solid.ts`, `src/solid2.ts` (Solid 2), `src/angular.ts` and `astro/SmoothScroll.astro`: the framework
  entries, each importing the core by the package's own name (`tsconfig.json` maps it to `src/index.ts`), so a project holds one
  Svifa class whichever it uses. `src/adapter.ts` is what they share: which options retune a Svifa and which make it again.
- `tests/`: one spec per area. `tests/setup.ts` loads the script build and steps Svifa frame by frame on a clock of the test's own
  (`autoRaf: false`), so every run sees the same frames at any chosen refresh rate. A test for something only some engines have is
  tagged (`@chromium-only`, `@not-webkit`) or listed in `playwright.config.ts`, so it runs only there and nothing is reported
  skipped.
- `tests/properties.spec.ts`: what must hold for every input, checked on many generated cases by
  [fast-check](https://fast-check.dev), new ones on every run: wheel turns, glides and frame timings of every size, and options of
  kinds the types do not allow. A failure prints the seed and path that replay it.

### Code style

TypeScript and JavaScript are formatted by [Prettier](https://prettier.io) with the settings in `.prettierrc.json`: no
semicolons, single quotes, lines of up to 132 characters. [oxlint](https://oxc.rs/docs/guide/usage/linter.html) checks the code for
defects with its correctness and suspicious rules, as `.oxlintrc.json` sets them (the tests may reuse a name inside the page they
drive, and call a constructor for what it does). `npm run lint` checks both, and CI runs it on every change. An exception to a
rule is rare, and is written where it applies, with the reason beside it.

Every source file opens with two lines: the license as an [SPDX](https://spdx.dev/learn/handling-license-info/) identifier, and the
copyright that `LICENSE` gives. CSS, HTML, Vue, Svelte and Astro files write them in their own comments. A new file starts with them
too, and CI checks every file for them.

```ts
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio
```

### Rules every change follows

- A fix comes with a test that fails without it. Write the test first, see it fail against the old code, then fix, and put the fault
  back once more to see the test catch it.
- A new feature or option comes with tests for what it does, in every engine it runs in, and for what it must leave alone.
- Motion is judged in time, never in frames: every rule gives the same result at any refresh rate, from 60 to 1000 Hz
  (`w.frame(g, hz)`). A test on the browser's own frames waits for what it checks, never for a number of frames.
- Positions read back from the browser carry rounding (a float32 in Chromium); compare with the slop `scroller.ts` uses, not `===`.
- A scroll Svifa did not make (a key, the scroll bar, a script, the browser) always wins over a glide under way.
- No dependencies. Anything a browser from the last few years lacks is detected and left to the browser, never polyfilled.
- Every exported function, method and accessor states its types (`isolatedDeclarations`): the declarations are written from the
  source alone, so the published types are exactly what the code says.
- esbuild runs an install script, approved by version in `allowScripts` in `package.json`. After updating esbuild, approve it
  again:

  ```sh
  npm install-scripts approve esbuild
  ```
- The JSDoc in `src/`, `README.md` and `llms.txt` describe the same API and change with the code. A statement in any of them is
  something a test or a measurement shows.

### Signing off

Every commit carries a `Signed-off-by:` line with its author's name and email, which `-s` adds:

```sh
git commit -s
```

It certifies the [Developer Certificate of Origin](https://developercertificate.org): that you wrote the change, or otherwise have
the right to give it under the project's MIT license. CI checks every commit of a pull request for it. To sign off the last commit
made without it:

```sh
git commit --amend -s
```

Or every commit of the branch:

```sh
git rebase --signoff main
```

Open a pull request against `main` with one change in it, and say what it fixes and how you checked it. CI runs every check on the
newest Node release and on the newest long-term support release.

### A first contribution

Issues labelled [good first issue](https://github.com/arcwrightstudio/svifa/labels/good%20first%20issue) are small and
self-contained, and say what done looks like. Say in the issue that you are taking one, so two people do not work on it at once.

### How a change is reviewed

Every pull request is reviewed and approved by a code owner (`.github/CODEOWNERS`) and passes every check before it merges, as one
squashed commit. A review asks:

- Does the change belong in Svifa, by the roadmap in the README and the rules above?
- Is there a test that fails without it, in every engine it runs in, and do the property tests still hold?
- Does it leave the browser's own keyboard, scroll bar, touch, find in page and reduced motion as they were?
- Is motion judged in time, giving the same result at any refresh rate?
- Does it add a dependency, or anything a strict Content Security Policy would refuse? Neither is accepted.
- Do the types, the JSDoc, the README and `llms.txt` describe it, and does `CHANGELOG.md` say what changed for users?
- Does every commit carry its sign-off?

The reviewer asks in the pull request for anything missing and approves once every point holds. A commit pushed after an approval
needs a new one.

## Security

Report a vulnerability privately, as [SECURITY.md](./SECURITY.md) describes, never in a public issue.
