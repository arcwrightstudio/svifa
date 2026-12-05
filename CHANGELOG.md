# Changelog

Svifa follows [semantic versioning](https://semver.org).

## Unreleased

### Fixed

- On a screen scaled to 125% or 150%, the first wheel or trackpad movement past the end of a frame or a scrolling box could be lost
  instead of going on to the page around it, and with `touch` a finger pulling past the end could be held. Less than a pixel from an
  end now counts as at it.
- The documentation says what Svifa does on a touch screen.

## 1.3.0

### Changed

- Imported through a bundler, drawing between pixels is a second file, loaded by the first Svifa that draws, so a page's first load
  is about 5 kB smaller. Until it arrives, glides are on whole pixels. The script build, CommonJS and `legacy` stay one file.
- Private members of the classes are shortened in what is built.
- The package ships as ES2020, which makes it about half a kilobyte smaller. For a build tool that stops at ES2019 (webpack 4),
  or a browser older than Chrome and Edge 80, Firefox 74 or Safari 13.1, the same code is under `legacy`:
  `@arcwrightstudio/svifa/legacy`, `/legacy/react`, `/legacy/vue`, `/legacy/svelte`, `/legacy/solid` and
  `dist/legacy/svifa.global.min.js`.

### Added

- `lock()`, `unlock()` and `isLocked`: hold the wheel alone, while a glide under way, `scrollTo` and the browser's own scrolling
  go on.
- `touch`: move the scroller through Svifa for a finger too, with a glide after a flick. Off by default.
- `infinite`: the wheel and `scrollTo` go round, from the end of the content on to its start and back.
- `input`: sees every movement of the wheel before Svifa uses it, to change it or leave it to the browser.
- `flickSpeed` and `flickLerp`: how far a flick glides on, and how quickly it comes to rest.
- `eventsTarget`: an element, or `window`, outside the scroller whose wheel turns and finger move it too.
- `stopOnNavigate`: stop the glide under way when a link to another page of the site is followed.
- `Svifa.get(scroller)`: the Svifa that moves a scroller, the one made for a box inside included.
- Nuxt: a module, `@arcwrightstudio/svifa/nuxt`, that adds `SmoothScroll`, `useSvifa` and the stylesheet.
- Switching guides in the README, one for each library it compares Svifa with.
- Solid 2: `SmoothScroll` and `useSvifa` from `@arcwrightstudio/svifa/solid2`. `@arcwrightstudio/svifa/solid` stays for Solid 1.

### Fixed

- While the page glided around a scrolling box, the box's content could be drawn a whole pixel off for a frame, when
  what was left of a pixel came out at almost exactly half of one.
- On a page without `<!doctype html>` (quirks mode) Svifa took the page to have nothing to scroll: the wheel stayed the
  browser's own, and `scrollTo` resolved `true` without moving.
- A scrolling box that comes after a sticky, fixed or overlapping element with no `z-index` was drawn over it once what the box
  holds had layers of its own. The box now draws on whole pixels there, and the console says which element to give a `z-index`.
- In Firefox 159, which keeps a scroll position between two pixels, a glide to the end of a page whose height is not a whole pixel
  rested up to a pixel short of it. It now rests where the browser's own end is.
- A flex box laid out in reverse (a chat log held at its newest message, a row in reverse): the wheel, `scrollTo` and snapping
  now work on it as the browser does. In right-to-left content the wheel moved a horizontal scroller, and a box inside the page,
  the wrong way.
- A form with a control named after a DOM property (`parentElement`, `children`, `contains` and others) could freeze the page.
- `scroller={window}` in React is the page, also when an element or frame on it has the id or name `current`.
- A `scrollTo` made by a `scroll` listener on the last frame of a glide is carried out, on a single animation frame loop.
- A form with such a control can be scrolled to, followed as a link and snapped to, and a fixed element inside one is seen.
- A `scroll` listener that throws no longer stops the glide or the other listeners; its error is still reported.
- In a framework's component, a render no longer cuts off a glide in a scrolling box inside.
- `configure({ wheel: true })` now reaches the scrolling boxes inside, and `configure({ native })` those already found.
- On an element scroller, a `scrollTo` selector takes a match inside the element before one elsewhere on the page.
- On a scroller moved both ways in a browser without `behavior: 'instant'`, `destroy` puts its own `scroll-behavior` back.

## 1.2.0

### Added

- Drawing between pixels is on by default, with no CSS. Svifa chooses the blocks that scroll with the content and gives each a layer
  of its own (`will-change: translate`, which it sets for as long as it runs and then puts back), splitting a block around a fixed
  element inside it or a `z-index` that reaches past it, and holding sticky elements still while they are held. It chooses once the
  page is idle and again when the page changes; an element that becomes fixed inside a block loses that block's layer before the
  page is drawn again. Where a layer would change what is drawn over what (a fixed or sticky element with no `z-index`, followed by
  content), it draws on whole pixels and says why once in the console. `data-svifa-subpixel="off"` leaves an element on whole
  pixels, and `subpixel: false` turns it off. Firefox, which at a screen scale of 100% draws whole pixels whatever it is asked, and
  a device with only a touch screen get no layers.
- Scrolling boxes inside the scroller glide the wheel themselves, with the same feel and drawn between pixels, and hand it on at
  their end. Boxes found on the page are ready before the wheel first turns over them; a box with a Svifa of its own keeps it.
  `nested: 'native'` leaves boxes to the browser, and a function decides for each box, giving one a feel of its own if it returns
  options. `configure` passes on to them. While the page glides, a box's content moves with it exactly: the browser moves a box
  with a layer of its own only by whole pixels, and Svifa puts back the part of a pixel it leaves out, in every box inside, also
  one whose wheel is left to the browser.
- `snap`: a scroller with `scroll-snap-type` glides to the snap points its CSS sets. The wheel moves as far as it would without
  snapping and the glide rests on the nearest snap point; with `mandatory`, one notch or one trackpad swipe moves one point.
  `scrollTo` and same-page links rest on the snap point nearest their target. `scroll-padding`, `scroll-margin`,
  `scroll-snap-stop: always` and areas longer than the visible area are honoured, and every rest is where the browser itself would
  let the scroller rest, so its own snapping never moves it afterwards. `configure` changes it while Svifa runs.
- Components for every major framework, beside the React one: Vue and Nuxt (`@arcwrightstudio/svifa/vue`: `SmoothScroll`,
  `useSvifa`), Svelte and SvelteKit (`@arcwrightstudio/svifa/svelte`: `smoothScroll`, `useSvifa`), Solid
  (`@arcwrightstudio/svifa/solid`: `SmoothScroll`, `useSvifa`), Angular (`@arcwrightstudio/svifa/angular`: `provideSmoothScroll`,
  `injectSvifa`, `createSvifa`) and Astro (`@arcwrightstudio/svifa/astro`: `SmoothScroll`, view transitions included). Each renders
  on a server and is tested on the oldest version of its framework it supports: Vue 3.3, Svelte 4, Solid 1.6 and Angular 19.
- Examples for Vue, Nuxt, SvelteKit, Solid, Angular and Astro (Nuxt, SvelteKit and Angular rendered on the server). Every example
  is built with its framework's own tool from the package as it would be published, served as its framework serves it, and driven
  in a browser, on each change.

### Changed

- `nested: true`, the default, now glides a scrolling box inside the scroller; it left the box to the browser before. `nested:
  'native'` is the earlier behaviour.
- A page that names its elements in `subpixel` keeps them and no longer needs a CSS rule for them: Svifa sets each one's layer
  itself.
- Drawn on whole pixels (with `subpixel: false`, in Firefox, which at a screen scale of 100% draws whole pixels, or where Svifa
  cannot draw between pixels), a glide never moves slower than one pixel a sixtieth of a second (60 px a second), at any refresh
  rate. Its last pixels come at an even pace instead of ever more slowly, which showed as the page standing still for up to about
  180 ms and then hopping a pixel. On whole pixels a glide therefore ends sooner (one wheel notch at the default `lerp`: about 530 ms
  instead of 874 ms), and a timed glide whose easing starts or ends slowly arrives a little before its time. Drawn between pixels, a
  glide slows to a stop along its own curve, as before.

### Fixed

- Zoomed to a part of a pixel (a browser zoom such as 80% or 125%, or a screen scale such as 125%), a page drawn between pixels
  shimmered as it glided: the browser draws each scroll position on a whole device pixel, up to half of one off it, and Svifa drew
  the rest of the way from the scroll position, not from where the browser drew it. It now draws from there, and the glide ends
  where the browser draws the page at rest. The position Svifa reports is unchanged.
- At a device scale of a part of a pixel, a glide drawn between pixels could report a position up to half a device pixel past
  where it was sent, before the browser had shown which places it keeps (at 125%, 6.4 for a glide sent to 6). A glide already past
  the place it then aims at is held there.
- Drawn on whole pixels at a device scale of a part of a pixel, a glide could take its last pixel early (at 125%, a glide sent to 1
  rested while its curve was at 0.42, since on the device grid both are 0.8). Until the browser shows which places it keeps, a glide
  rests only once it is on its last pixel on both grids.
- Drawn between pixels, a glide could go up to a pixel past the end of the page: the fraction drawn on the last block made the page
  that much longer for the browser. The scroller is now put on the whole pixel just before the place, and the content is only ever
  moved toward the start.
- In Firefox, the wheel over a `<textarea>` that scrolls glided the page (Firefox reports a textarea's overflow as visible). It is
  left to the textarea, as is every form control and editable text.
- Installing Svifa in a Yarn Plug'n'Play project no longer turns on Yarn's experimental ES module loader, nor its warning that the
  loader is experimental. The package is `"type": "commonjs"`; `dist/package.json` marks the built ES modules for Node, every file
  keeps its name, and each framework entry imports the core from the file beside it.
- React: a prop taken off `SmoothScroll` (left out of its props) now goes back to its default; it kept the value it had.
- The README gave the size as under 8 kB minified and gzipped, which 1.1.0 already passed (8.6 kB). It now gives the size as
  measured, and a test keeps it true. It also compares Svifa with the most used smooth scroll libraries, as measured.

## 1.1.0

### Added

- `axis: 'both'`: a scroller that moves up and down and sideways glides both ways at once, each axis by its own part of a wheel or
  trackpad movement, and Shift with a mouse wheel moves it sideways. `svifa.x` and `svifa.y` report each axis; `scrollTo` takes
  `{ x, y }` and `offset` takes `{ x, y }`.
- The package carries its software bill of materials, `dist/sbom.cdx.json` (CycloneDX).

### Fixed

- In a browser that keeps whole CSS pixels on a screen with more than one device pixel to a CSS pixel, a page's first glide near
  either end now behaves as it does everywhere else: a glide within a pixel of the end reaches it (a one-pixel wheel turn there did
  nothing), the scroller is drawn within half a pixel of the glide from its first frame, and the glide stops on the frame it is
  drawn at its end.
- An `easing` that is not a function is left out, as a number that is not finite already was. A timed glide given one stopped with
  an error on its first frame.
- With `anchors`, keyboard focus now follows a same-page link pressed with Enter in Firefox too, which counts that press as one
  click.

## 1.0.0

First release.
