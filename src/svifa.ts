// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

import { childFeel, childOptions, READY_BOXES, retuned } from './boxes'
import { complain, shadowed } from './dom'
import { withLayer } from './layer'
import { followAnchor, leavesPage } from './links'
import { arrived, drawnPlace, goRound, restingGoal, restOnEnd, step } from './motion'
import { durationOr, easeOut, easingOr, finiteOr, lerpOr, retune, settingsOf, type ResolvedOptions, type Settings } from './options'
import { placesPerPixel, Scroller } from './scroller'
import { snapTurn, snapTypeOf, type Snapper, type SnapType } from './snap'
import type { Source, Subpixel } from './subpixel'
import { positionOf, resolve, reveal } from './target'
import { around, AxisView, Track } from './track'
import { along, atSelectionEnd, Finger, flickOf, reach } from './touch'
import type {
  Axis,
  AxisState,
  Easing,
  Point,
  SvifaEvent,
  SvifaOptions,
  SvifaTarget,
  ScrollToOptions,
  TunableOptions,
} from './types'
import { admits, scrollsByKey, takenInside, turnsOf, wheelDelta, type Inside } from './wheel'

export { easeOut, type ResolvedOptions }

type How = { lerp?: number; duration?: number; easing?: Easing; lock?: boolean }

// Where a glide goes on each axis, in the order of the tracks: undefined leaves that axis as it is.
type Goals = (number | undefined)[]

// A media query list as Safari before 14 has it: addListener and removeListener in place of the event methods.
type OlderMediaQueryList = { addListener(listener: () => void): void; removeListener(listener: () => void): void }

const CLASSES = ['svifa', 'svifa-gliding', 'svifa-stopped', 'svifa-subpixel']

// The Svifa on each scroller: one only, since two would each move it and each keep its own classes on it.
const installed = new WeakMap<HTMLElement, Svifa>()

// Set while a Svifa makes one for a scrolling box inside it.
let forBox = false

// A position on each axis, as opposed to one number, an element or a selector.
const isPoint = (value: unknown): value is Point =>
  typeof value === 'object' && value !== null && !(value instanceof Element) && ('x' in value || 'y' in value)

/**
 * Smooth scrolling for the page or any scrolling element. The wheel and the trackpad glide; touch (unless the `touch` option takes
 * it), the keyboard, the scrollbar and find in page stay the browser's own, and a glide gives way to them the moment they move the scroller.
 *
 * @example
 * const svifa = new Svifa()
 * svifa.scrollTo('#contact', { offset: -80 })
 * svifa.on('scroll', ({ scroll, progress }) => {})
 * svifa.destroy()
 */
export class Svifa {
  private readonly _settings: Settings
  /** How fast the scroller's drawn position is moving along its main axis, in pixels a second (positive toward the end). */
  velocity = 0
  /** Which way it last moved along its main axis: 1 toward the end, -1 toward the start, 0 before it has moved. */
  direction: -1 | 0 | 1 = 0

  // the scroller along its main axis (vertical, unless it moves only sideways): it carries the element, its events and its classes
  private readonly _area: Scroller
  // every axis Svifa moves, the main one first
  private readonly _tracks: Track[]
  private readonly _main: Track
  private readonly _views: Map<Track, AxisView>
  private _layer: Subpixel | null = null // once the class that draws between pixels is there, and the page can be drawn so
  // Firefox, which at a screen scale of 100% draws whole pixels whatever it is asked
  private readonly _firefox: boolean
  // the glide under way is drawn between pixels
  private _between = false
  // made by another Svifa for a scrolling box inside its scroller: it touches nothing but the box's scrolling and its layers
  private readonly _automatic: boolean
  // the Svifas this one made for scrolling boxes inside it, each with the feel the nested option gave it
  private readonly _children = new Map<Svifa, TunableOptions | null>()
  private readonly _reduced: MediaQueryList | null
  private readonly _listeners = new Map<SvifaEvent, Set<(svifa: Svifa) => void>>()

  private _settle: number | undefined // how close a lerp glide comes before it rests
  private _fromScrollTo = false // the glide under way came from scrollTo
  private _finish: ((arrived: boolean) => void) | null = null // settles scrollTo's promise
  private _locked = false // a scrollTo with `lock` is under way
  private _held = false // lock() holds the wheel until unlock()
  private _finger: Finger | null = null // the gesture under way, with the touch option
  private readonly _outside: EventTarget | null // the eventsTarget option: also listened to
  private readonly _heard = new WeakSet<Event>() // with it, the events already taken, which may pass both
  private _stopped = false
  private _destroyed = false
  private _frame = 0
  private _lastTime: number | null = null
  private _quietEnd = false // the browser's scrollend events for Svifa's own moves are held back
  private _keeper: MutationObserver | null = null // puts Svifa's classes back when something rewrites the class attribute

  /**
   * Starts smooth scrolling on the page, or on `options.scroller`. Throws outside a browser, and when the scroller already has a
   * Svifa (destroy that one first).
   */
  constructor(options: SvifaOptions = {}) {
    if (typeof window === 'undefined') {
      throw new Error('Svifa runs in the browser: create it in client-side code (in React, inside useEffect).')
    }
    const forBoxNow = forBox
    this._automatic = forBoxNow
    forBox = false
    this._settings = settingsOf(options)
    if ([options.scroller, options.eventsTarget].some((given) => given instanceof Element && shadowed(given))) {
      throw new Error('Svifa: this form has a control or image named after a DOM property, so Svifa cannot scroll it. Rename it.')
    }
    const axis = this._settings.axis
    this._area = new Scroller(options.scroller, axis === 'horizontal' ? 'horizontal' : 'vertical')
    const other = installed.get(this._area.root)
    if (other && !other._destroyed) {
      // one made for a box gives way to one made for it on purpose
      if (!other._automatic) throw new Error('Svifa: this scroller already has a Svifa. Destroy that one before creating another.')
      other.destroy()
    }
    installed.set(this._area.root, this)
    // both ways: the same element, read and moved sideways as well
    const areas = [this._area]
    if (axis === 'both') areas.push(new Scroller(this._area.isPage ? window : this._area.root, 'horizontal'))
    this._tracks = areas.map((area, i) => new Track(area, i === 0 ? this : { velocity: 0, direction: 0 }, this._settings.infinite))
    this._main = this._tracks[0]
    this._views = new Map(this._tracks.map((track) => [track, new AxisView(track)]))
    // Drawing between pixels needs the translate property (every browser since 2022); without it, and for a right-to-left horizontal
    // scroller, the browser's own drawing stands. Svifa chooses no elements where drawing between pixels shows nothing: in Firefox,
    // and on a device with only a touch screen, where nothing glides under a finger.
    const supports = typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    const translates = supports && CSS.supports('translate', '1px')
    const forward = areas.every((area) => !area.reversed)
    this._firefox = supports && CSS.supports('-moz-appearance', 'none')
    // matchMedia is missing in some test environments (jsdom): a pointer is then taken as there, and motion as not reduced
    const media = typeof window.matchMedia === 'function'
    const pointer = !media || window.matchMedia('(any-pointer: fine)').matches
    const given = this._settings.subpixel
    const source: Source | null = given === false ? null : given === true ? (this._firefox || !pointer ? null : 'auto') : given
    this._reduced = this._settings.reducedMotion && media ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (source !== null && translates && forward) {
      const host = { gliding: () => this.isGliding, chosen: (boxes: HTMLElement[]) => this._chose(boxes), quiet: forBoxNow }
      withLayer((Layer) => {
        if (!this._destroyed) this._adopt(new Layer(source, areas, host))
      })
    }

    const events = this._area.events
    const outside = options.eventsTarget
    this._outside = outside && outside !== events && typeof outside.addEventListener === 'function' ? outside : null
    this._listen(true)
    // a framework that writes the class attribute itself (a theme on <html>) would wipe Svifa's classes, and with them svifa-stopped
    if (typeof MutationObserver === 'function' && !this._automatic) {
      this._keeper = new MutationObserver(() => this._mark())
      this._keeper.observe(this._area.root, { attributes: true, attributeFilter: ['class'] })
    }
    this._mark()
  }

  /**
   * The Svifa of a scroller: the one made for the page (`window`, `<html>` or `<body>`) or for an element, one that Svifa made by itself for a
   * scrolling box inside included. Null when it has none.
   */
  static get(scroller: Window | Element): Svifa | null {
    if (typeof window === 'undefined') return null
    const page = scroller === window || scroller === document.body || scroller === document.documentElement
    const found = installed.get(scroller as HTMLElement) ?? (page ? installed.get(document.documentElement) : undefined)
    return found && !found._destroyed ? found : null
  }

  // ---- what anyone may read

  /**
   * Where the content is now along the main axis, in pixels from the start: the glide's exact position while it moves, and otherwise
   * where the browser has the scroller (read at once, so a scroll listener that runs before Svifa's own still reads the new place).
   */
  get scroll(): number {
    return this._main.scroll
  }

  /** Where the scroller is heading along the main axis: the end of the glide under way, or where it is when nothing glides. */
  get target(): number {
    return this._main.target
  }

  /** The furthest the scroller can go along the main axis, in pixels, measured as it is now. */
  get limit(): number {
    return this._area.measure()
  }

  /** How far along the main axis it is, from 0 at the start to 1 at the end (1 when it cannot scroll at all). */
  get progress(): number {
    const limit = this._area.measure()
    return limit > 0 ? this.scroll / limit : 1
  }

  /** The sideways axis (scroll, target, limit, progress, velocity, direction), or null when Svifa does not move the scroller sideways. */
  get x(): AxisState | null {
    return this._view(true)
  }

  /** The up and down axis (scroll, target, limit, progress, velocity, direction), or null when Svifa moves the scroller only sideways. */
  get y(): AxisState | null {
    return this._view(false)
  }

  private _view(horizontal: boolean): AxisState | null {
    const track = this._tracks.find((each) => each.area.horizontal === horizontal)
    return track ? (this._views.get(track) ?? null) : null
  }

  /** Whether a glide is under way. */
  get isGliding(): boolean {
    return this._tracks.some((track) => track.motion !== null)
  }

  /** Whether Svifa is stopped (see `stop`). */
  get isStopped(): boolean {
    return this._stopped
  }

  /** Whether the wheel is held off, by `lock` or by a `scrollTo` with `lock` under way. */
  get isLocked(): boolean {
    return this._held || this._locked
  }

  /** The element that scrolls: <html> for the page. */
  get element(): HTMLElement {
    return this._area.root
  }

  /** The direction the scroller moves in. */
  get axis(): Axis {
    return this._settings.axis
  }

  /** The options in use, every default filled in: a frozen copy (change them with `configure`). */
  get options(): ResolvedOptions {
    return Object.freeze({ ...this._settings })
  }

  // ---- what anyone may do

  /**
   * Glides to a target: a position, an element, a selector or `#id`, or `'top'` / `'bottom'`; on a scroller that moves both ways,
   * also `{ x, y }`. Resolves `true` once it arrives and `false` if something else moves the scroller first or the target is not on
   * the page. With the reader's reduced-motion setting on (and `reducedMotion` left on), it moves at once.
   */
  scrollTo(target: SvifaTarget, options: ScrollToOptions = {}): Promise<boolean> {
    if (this._destroyed || (this._stopped && !options.force)) return Promise.resolve(false)
    this._sync()
    const goals = this._goalsOf(target, options.offset)
    if (goals === null) {
      console.warn('Svifa: nothing on the page matches the target', target)
      return Promise.resolve(false)
    }

    // a scroller that snaps rests on the snap point nearest the target; unless Svifa snaps it, it is left to the browser, which puts
    // every move on a snap point, so there the move is made at once
    const snap = this._snapping()
    if (snap) this._snapGoals(goals, snap)
    if (options.immediate || this._reduced?.matches || (this._area.snaps && !snap)) {
      this._jumpTo(goals)
      return Promise.resolve(true)
    }
    const there = (track: Track, i: number) => {
      const goal = goals[i]
      return goal === undefined || Math.abs(goal - track.value) < 0.5 / placesPerPixel()
    }
    if (!this.isGliding && this._tracks.every(there)) return Promise.resolve(true)

    // its own lerp or duration first, then Svifa's: a set duration (its own or Svifa's) makes it a timed glide
    const own = options.lerp !== undefined || options.duration !== undefined
    const how: How = {
      lerp: lerpOr(options.lerp, this._settings.lerp),
      duration: durationOr(own ? options.duration : this._settings.duration),
      easing: easingOr(options.easing, this._settings.easing),
      lock: options.lock,
    }
    return new Promise((done) => {
      this._glideTo(goals, how, true)
      this._finish = done
    })
  }

  /**
   * Changes how Svifa feels while the page is open: `lerp`, `duration`, `easing`, `wheel`, `wheelSpeed`, `touch`, `flickSpeed`, `flickLerp`,
   * `input`, `nested`, `native`, `chain`, `anchors`, `stopOnNavigate` and `snap`, each as described for the options. Each one given replaces the one in use, from the next glide or wheel turn;
   * `duration: undefined` goes back to gliding by `lerp`. A number that is not a finite one leaves that option as it was. The other
   * options belong to the scroller itself and are set when Svifa is made.
   *
   * @example
   * svifa.configure({ lerp: 0.05 }) // slower and softer
   * svifa.configure({ duration: 1.2, easing: (t) => 1 - (1 - t) ** 3 })
   */
  configure(changes: TunableOptions): void {
    if (this._destroyed) return
    const settings = this._settings
    const had = settings.touch
    retune(settings, changes)
    if (had !== settings.touch) this._followFinger(settings.touch)
    this._followClicks()
    // The Svifas made for boxes inside feel the same, but for what the nested option gave each of its own. When what decides for a
    // box changes (a component hands over its functions again on every render), each is asked again and retuned where it is, so a box
    // gliding goes on gliding
    const decided = 'nested' in changes || 'native' in changes
    for (const [child, feel] of this._children) {
      if (child._destroyed) continue
      const own = decided ? childFeel(child._area.root, this._area.root, settings) : feel
      this._children.set(child, own)
      child.configure(retuned(changes, settings, own, decided))
    }
  }

  /**
   * Stops where it is, for a dialog or menu: the wheel no longer moves the scroller until `start` (with svifa.css, neither do the
   * keyboard or the scroll bar).
   */
  stop(): void {
    if (this._stopped || this._destroyed) return
    const before = this._tracks.map((track) => track.value)
    this._halt()
    this._stopped = true
    this._area.holdGutter(true)
    this._mark()
    if (this._tracks.some((track, i) => track.value !== before[i])) this._emit()
  }

  /** Lets the scroller move again after `stop`. */
  start(): void {
    if (!this._stopped || this._destroyed) return
    this._stopped = false
    for (const track of this._tracks) track.value = track.goal = track.area.position
    this._mark()
    this._area.holdGutter(false)
  }

  /**
   * Holds the wheel until `unlock`. Unlike `stop`, a glide under way goes on, and `scrollTo`, the keyboard and the scroll bar still
   * scroll.
   */
  lock(): void {
    this._held = true
  }

  /** Gives the wheel back after `lock`. */
  unlock(): void {
    this._held = false
  }

  /**
   * Moves a glide on to `time` (milliseconds, as `requestAnimationFrame` gives it). Only needed with `autoRaf: false`, called from
   * your own frame loop every frame.
   */
  raf(time: number): void {
    // the Svifas made for boxes inside move on the same frames (with autoRaf off, this is the only call they get)
    if (!this._settings.autoRaf) for (const child of this._children.keys()) if (!child._destroyed) child.raf(time)
    const dt = this._lastTime === null ? 0 : Math.max(0, (time - this._lastTime) / 1000)
    this._lastTime = time
    if (!this.isGliding) return
    // A script that moved the scroller earlier in this frame, before its scroll event has been sent, has taken over: follow it.
    if (this._tracks.some((track) => track.written !== null && Math.abs(track.area.position - track.written) >= 1)) {
      this._giveWay()
      for (const track of this._tracks) track.written = track.area.position
      return
    }

    const before = this._tracks.map((track) => track.value)
    const held = !this._between || this._firefox
    const done = this._tracks.map((track) => step(track, dt, held, this._settle))
    for (const [i, track] of this._tracks.entries()) {
      const report = track.report
      if (dt > 0 && track.motion) report.velocity = (track.value - before[i]) / dt
      if (track.value !== before[i]) report.direction = track.value > before[i] ? 1 : -1
    }

    if (this._settings.infinite) for (const track of this._tracks) goRound(track)
    const aimed = this._tracks.map((track) => track.motion?.to)
    const learned = this._draw(done)
    const finished: Track[] = []
    for (const [i, track] of this._tracks.entries()) {
      const motion = track.motion
      if (!motion) continue
      // a move that showed the browser's grid is judged again on it: drawn on the pixel of its end, the glide is there
      if (learned[i] && !done[i] && motion.kind === 'lerp' && arrived(track, motion.to, this._settle)) done[i] = true
      // the first move showed the browser's grid and the end moved onto it: one more frame gets there
      if (done[i] && motion.to !== aimed[i]) done[i] = false
      if (!done[i]) continue
      // at rest the position is wherever the browser put the scroller (its own grid, or held short at an end), reported before the
      // last scroll event goes out so every listener sees where it stopped
      if (track.written !== null) track.value = track.written
      finished.push(track)
    }
    // the last frame of a glide is reported while it is still under way, as every frame of it is; then it rests
    const ending = finished.map((track) => track.motion)
    if (this._tracks.some((track, i) => track.value !== before[i])) this._emit()
    // a listener may have begun another glide from that frame, or stopped Svifa: only the glides still the same come to rest
    const rested = finished.filter((track, i) => track.motion === ending[i])
    for (const track of rested) track.motion = null
    if (!this.isGliding) {
      if (rested.length > 0) this._arrive()
    } else for (const track of rested) track.report.velocity = 0
  }

  /** Calls `listener` whenever the scroller's drawn position changes. Returns the function that stops it. */
  on(event: SvifaEvent, listener: (svifa: Svifa) => void): () => void {
    let set = this._listeners.get(event)
    if (!set) this._listeners.set(event, (set = new Set()))
    set.add(listener)
    return () => this.off(event, listener)
  }

  /** Stops calling `listener` (the function `on` returns does the same). */
  off(event: SvifaEvent, listener: (svifa: Svifa) => void): void {
    this._listeners.get(event)?.delete(listener)
  }

  /** Takes Svifa off the page: the scroller is left where it is, and every listener, class and style Svifa added is removed. */
  destroy(): void {
    if (this._destroyed) return
    if (installed.get(this._area.root) === this) installed.delete(this._area.root)
    for (const child of this._children.keys()) child.destroy()
    this._children.clear()
    this._halt()
    this._layer?.destroy()
    this._destroyed = true
    if (this._frame) cancelAnimationFrame(this._frame)
    this._frame = 0
    for (const track of this._tracks) clearTimeout(track.still)

    this._listen(false)
    this._keeper?.disconnect()
    this._listeners.clear()
    if (!this._automatic) this._area.root.classList.remove(...CLASSES)
    // the sideways scroller first, so what both changed is put back last by the main one, as it was before either
    for (let i = this._tracks.length - 1; i >= 0; i--) this._tracks[i].area.destroy()
  }

  // ---- input

  // Puts every listener on, as a new Svifa is made, or takes them all off again.
  private _listen(on: boolean) {
    const set = on ? 'addEventListener' : 'removeEventListener'
    const events = this._area.events
    for (const target of this._inputs()) {
      target[set]('wheel', this._onWheel as EventListener, { passive: false })
      target[set]('touchstart', this._onTouch as EventListener, { passive: true })
    }
    events[set]('scroll', this._onScroll, { passive: true })
    events[set]('scrollend', this._onScrollEnd, { capture: true })
    this._followFinger(on && this._settings.touch)
    events[set]('pointerdown', this._onPointerDown as EventListener, { passive: true })
    events[set]('keydown', this._onKey as EventListener, { passive: true })
    if (on) this._followClicks()
    else {
      document.removeEventListener('click', this._onClick)
      window.removeEventListener('click', this._onLeave, true)
    }
    window[set]('resize', this._onResize, { passive: true })
    // the reduced-motion setting can change while the page is open (older Safari only has addListener)
    const reduced = this._reduced
    if (!reduced) return
    if (typeof reduced.addEventListener === 'function') reduced[set]('change', this._onMotionSetting)
    else (reduced as unknown as OlderMediaQueryList)[on ? 'addListener' : 'removeListener'](this._onMotionSetting)
  }

  // What the wheel and a finger are listened for on: the scroller, and what the eventsTarget option names.
  private _inputs(): EventTarget[] {
    return this._outside ? [this._area.events, this._outside] : [this._area.events]
  }

  // Whether this is the first time an event is seen: one inside an eventsTarget around the scroller passes both.
  private _first(event: Event) {
    if (!this._outside) return true
    if (this._heard.has(event)) return false
    this._heard.add(event)
    return true
  }

  // Where a movement is looked at up to for a box that takes it: the scroller, or for one outside it, the eventsTarget.
  private _boundary(event: Event): EventTarget {
    const root = this._area.root
    return !this._outside || event.composedPath().includes(root) ? root : this._outside
  }

  private _onWheel = (event: WheelEvent) => {
    if (!this._first(event)) return
    // zooming, already handled by something else, or part of a gesture the browser has already begun scrolling on its own
    if (event.ctrlKey || event.defaultPrevented || !event.cancelable) return
    // stopped or locked, the wheel is held whatever the other settings (a box of its own inside still takes it)
    const holding = this._stopped || this.isLocked
    if (!holding && (!this._settings.wheel || this._reduced?.matches)) return

    const { clientWidth, clientHeight } = this._area.sized
    const delta = wheelDelta(event, { width: clientWidth, height: clientHeight })
    let turns = turnsOf(this._tracks, event, delta)
    // a box inside that can still move the way the wheel turned takes it itself: also a sideways turn, which a scroller that moves
    // only up and down leaves alone
    const sideways = Math.abs(delta.x) > Math.abs(delta.y) ? [{ turn: delta.x, sideways: true }] : null
    for (const { turn, sideways: across } of turns ?? sideways ?? []) {
      if (turn === 0) continue
      const inside = takenInside(event, this._boundary(event), across, turn, this._settings.nested, this._settings.native)
      if (inside === null) continue
      if (inside !== 'native') this._passOn(inside, event)
      return
    }
    // the page's own say, now that the movement is this Svifa's: it may change it, or leave it to the browser
    if (this._settings.input && !holding) {
      const movement = { x: delta.x, y: delta.y, event }
      if (!admits(this._settings.input, movement)) return
      turns = turnsOf(this._tracks, event, movement)
    }
    if (!turns) return

    if (holding) {
      event.preventDefault()
      return
    }
    // scrolling switched off on the scroller (a dialog's scroll lock), or a scroller that snaps when Svifa does not snap it: the
    // browser's own wheel stands
    // the position of a reversed scroller counts the other way from the screen (a horizontal one's up and down, which the wheel
    // gives it besides, already means toward its end)
    const moving = turns.map((each, i) => {
      const area = this._tracks[i].area
      return area.frozen ? 0 : area.reversed && each.sideways === area.horizontal ? -each.turn : each.turn
    })
    const snap = this._snapping()
    if (moving.every((turn) => turn === 0) || (this._area.snaps && !snap)) return

    this._sync()
    const goals: Goals = this._tracks.map(() => undefined)
    let chained = true
    for (const [i, track] of this._tracks.entries()) {
      const turn = moving[i]
      if (turn === 0) continue
      const limit = track.area.measure()
      if (snap && (track.area.horizontal ? snap.x : snap.y)) {
        const by = turn * this._settings.wheelSpeed
        const jumped = this._fromScrollTo
        const { goal, end } = snapTurn(track, by, limit, snap.strict, event.timeStamp, jumped, this._snapper)
        if (!end) chained = false
        goals[i] = goal
        continue
      }
      const from = this._fromScrollTo ? track.value : track.goal
      if (track.loops && limit > 0) {
        goals[i] = from + turn * this._settings.wheelSpeed
        chained = false
        continue
      }
      const goal = Math.min(Math.max(from + turn * this._settings.wheelSpeed, 0), limit)
      // at an end the wheel goes on to what is around, as the browser's does; less than a pixel from one is at it (scaled screens)
      if (!(Math.abs(goal - from) < 1 && (turn > 0 ? limit - track.value < 1 : track.value < 1))) chained = false
      goals[i] = goal
    }
    // every way the wheel turned is at its end: it goes on to whatever is around the scroller
    if (this._settings.chain && chained) return

    event.preventDefault()
    const how = { lerp: this._settings.lerp, duration: this._settings.duration, easing: this._settings.easing }
    this._glideTo(goals, how, false, event.timeStamp)
  }

  // A box inside glides this turn itself. One that has a Svifa already had the turn first (its listener is nearer the target) and left
  // it to the browser; one that has none is given one, which takes this first turn.
  private _passOn({ box, feel }: Inside, event: WheelEvent) {
    const own = installed.get(box)
    if (own && !own._destroyed) return
    this._prune()
    this._makeChild(box, feel)?._onWheel(event)
  }

  // A Svifa for a scrolling box inside, with this one's feel (and the box's own, from the nested option).
  private _makeChild(box: HTMLElement, feel: TunableOptions | null): Svifa | null {
    let child: Svifa
    forBox = true
    try {
      child = new Svifa(childOptions(box, feel, this._settings))
    } catch {
      return null
    } finally {
      forBox = false
    }
    // on this one's clock, so a glide it starts in the middle of this one's frames moves from its first frame
    child._lastTime = this._lastTime
    this._children.set(child, feel)
    return child
  }

  // The layer is there: in the constructor, or later in the ES module build, a glide perhaps under way (which stays on whole pixels).
  private _adopt(layer: Subpixel) {
    this._layer = layer
    layer.enable(!this._reduced?.matches)
    this._mark()
  }

  // The layer chose its elements again: the subpixel class follows, and each scrolling box found inside gets a Svifa of its own now,
  // so its layers are ready before the wheel first turns over it. A box the wheel does not glide gets one too, which only draws: the
  // browser draws a box with layers inside on whole pixels, and its Svifa puts back the part of a pixel this one draws around it.
  private _chose(boxes: HTMLElement[]) {
    this._mark()
    this._prune()
    let made = 0
    for (const box of boxes) {
      if (made >= READY_BOXES) break
      const own = installed.get(box)
      if (own && !own._destroyed) continue
      // a box Svifa may glide takes the wheel setting from this one, so turning the wheel on reaches it
      if (this._makeChild(box, childFeel(box, this._area.root, this._settings))) made++
    }
  }

  // This scroller's content was drawn between pixels a frame (or came to rest): the Svifas made for boxes inside it, and those inside
  // them, draw again what their content needs to move with it.
  private _followInside() {
    for (const child of this._children.keys()) {
      if (child._destroyed) continue
      child._layer?.follow()
      child._followInside()
    }
  }

  // Forgets the Svifas made for boxes that are gone, or have one made for them on purpose (a map lets go of keys as it is walked).
  private _prune() {
    for (const child of this._children.keys()) {
      if (!child._destroyed && child._area.root.isConnected) continue
      child.destroy()
      this._children.delete(child)
    }
  }

  // what a turn of the wheel on a snapping axis asks of this Svifa
  private readonly _snapper: Snapper = {
    offset: (element, area) => this._drawnOffset(element, area),
    rest: (track, place) => this._browserRest(track, place),
  }

  // Where the browser's own snapping rests the scroller for `place` on this track's axis: a position written with snapping on is put
  // at once on the snap position the browser picks. Every axis goes back where it was, and snapping as it was, before anything is
  // drawn; the scroll events this sends are known as Svifa's own, and its scrollend is held back.
  private _browserRest(track: Track, place: number) {
    const known = track.rests.get(place)
    if (known !== undefined) return known
    const before = this._tracks.map((each) => each.area.position)
    this._quietEnd = true
    // asked with nothing drawn between pixels: the browser places snap points where the content is drawn
    const ask = () =>
      this._area.withSnap(() => {
        track.area.put(place)
        return track.area.position
      })
    const rest = this._layer ? this._layer.bare(ask) : ask()
    for (const [i, each] of this._tracks.entries()) {
      each.area.put(before[i])
      if (!each.motion) each.written = before[i]
    }
    track.rests.set(place, rest)
    return rest
  }

  // How the scroller snaps when Svifa snaps it (the `snap` option, and CSS it can read), or null.
  private _snapping(): SnapType | null {
    return this._settings.snap && !this._settings.infinite ? snapTypeOf(this._area.snapType, this._area.root) : null
  }

  // Puts each goal of a move on an axis that snaps where the browser would rest the scroller for it, as it does a move of its own.
  private _snapGoals(goals: Goals, snap: SnapType) {
    for (const [i, track] of this._tracks.entries()) {
      const goal = goals[i]
      if (goal === undefined || !(track.area.horizontal ? snap.x : snap.y)) continue
      track.rests.clear()
      goals[i] = this._browserRest(track, goal)
    }
  }

  // A finger on the screen or a middle-button press (the browser's autoscroll) takes over from a glide. With the touch option, one
  // finger begins a gesture Svifa may move the scroller for, and while it is stopped or locked a finger moves nothing.
  private _onTouch = (event: TouchEvent) => {
    if (!this._first(event)) return
    const touch = this._settings.touch
    if (this.isGliding && !(touch && (this._stopped || this.isLocked))) this._halt()
    // a start something on the page has taken (a drawing pad, a slider) is not Svifa's to move for
    const free = touch && event.touches.length === 1 && !event.defaultPrevented && !atSelectionEnd(event.touches[0])
    this._finger = free ? new Finger(event.touches[0], event.timeStamp) : null
  }

  // The listeners the touch option needs beside the one for a finger's arrival: one for its movements that may hold the browser's
  // scrolling, put on only while the option is on, so a page without it keeps the browser's fastest touch scrolling.
  private _followFinger(on: boolean) {
    const set = on ? 'addEventListener' : 'removeEventListener'
    for (const target of this._inputs()) {
      target[set]('touchmove', this._onTouchMove as EventListener, { passive: false })
      target[set]('touchend', this._onTouchEnd as EventListener, { passive: true })
      target[set]('touchcancel', this._dropFinger, { passive: true })
    }
    if (!on) this._finger = null
  }

  private _dropFinger = () => {
    this._finger = null
  }

  private _onTouchMove = (event: TouchEvent) => {
    if (!this._first(event)) return
    const finger = this._finger
    if (!finger || finger.ours === false) return
    // two fingers (a zoom), a gesture the browser has begun to scroll, or one something else has taken: the browser's
    if (event.touches.length !== 1 || !event.cancelable || event.defaultPrevented) return this._dropFinger()
    const by = finger.moved(event.touches[0])
    if (by.x === 0 && by.y === 0) return
    const holding = this._stopped || this.isLocked
    const movement = { x: by.x, y: by.y, event }
    const admitted = holding || !this._settings.input || admits(this._settings.input, movement)
    // who moves the scroller is settled by the first movement, for the whole gesture
    finger.ours ??= admitted && this._takesFinger(event, movement, holding)
    if (!finger.ours) return
    event.preventDefault()
    if (holding || !admitted) return
    finger.note(movement, event.timeStamp)
    this._sync()
    const goals = this._tracks.map((track) => {
      const part = along(track, movement)
      return part === 0 ? undefined : reach(track, (track.motion ? track.goal : track.value) + part)
    })
    if (goals.some((goal) => goal !== undefined)) this._glideTo(goals, { lerp: 1 }, false, event.timeStamp)
  }

  // A finger lifted on the move: the content glides on from the velocity it had.
  private _onTouchEnd = (event: TouchEvent) => {
    const finger = this._finger
    this._finger = null
    if (!finger?.ours || event.touches.length > 0 || this._stopped || this.isLocked) return
    const velocity = finger.velocity(event.timeStamp)
    const goals = this._tracks.map((track) => {
      const on = this._settings.flickSpeed * flickOf(along(track, velocity), this._settings.flickLerp)
      return on === 0 ? undefined : reach(track, (track.motion ? track.goal : track.value) + on)
    })
    if (goals.some((goal) => goal !== undefined)) this._glideTo(goals, { lerp: this._settings.flickLerp }, false, event.timeStamp)
  }

  // Whether Svifa moves the scroller for a gesture that begins with `movement`.
  private _takesFinger(event: TouchEvent, movement: { x: number; y: number }, holding: boolean) {
    const across = Math.abs(movement.x) > Math.abs(movement.y)
    // across a scroller that moves one way, the swipe is for whatever else it is for
    if (this._tracks.length === 1 && across !== this._area.horizontal) return false
    const turn = across ? movement.x : movement.y
    if (takenInside(event, this._boundary(event), across, turn, this._settings.nested, this._settings.native) !== null) return false
    if (holding) return true
    if (this._reduced?.matches || this._area.snaps) return false
    // at its end the way the finger goes, the browser's own: the page around an element, pull to refresh, the bounce at an end
    return this._tracks.some((track) => {
      const by = along(track, movement)
      if (by === 0 || track.area.frozen) return false
      const limit = track.area.measure()
      if (limit <= 0) return false
      if (track.loops || (!this._area.isPage && !this._settings.chain)) return true
      return by > 0 ? limit - track.area.position >= 1 : track.area.position >= 1
    })
  }

  private _onPointerDown = (event: PointerEvent) => {
    if (event.button === 1 && this.isGliding) this._halt()
  }

  // A key that scrolls takes over from a glide at once. Some browsers (Firefox) scroll for a key a moment later, and Svifa's next
  // frame would otherwise undo it before it was seen.
  private _onKey = (event: KeyboardEvent) => {
    if (this.isGliding && scrollsByKey(event)) this._halt()
  }

  // Clicks are listened for only while an option has a use for them.
  private _followClicks() {
    const { anchors, stopOnNavigate } = this._settings
    if (anchors) document.addEventListener('click', this._onClick)
    else document.removeEventListener('click', this._onClick)
    // on the way down, before an app's router has taken the click and changed the address
    if (stopOnNavigate) window.addEventListener('click', this._onLeave, true)
    else window.removeEventListener('click', this._onLeave, true)
  }

  // A link to another page of the site (with the stopOnNavigate option): an app may show it in this one, so the glide ends here.
  private _onLeave = (event: MouseEvent) => {
    if (this.isGliding && leavesPage(event)) this._halt()
  }

  // A same-page link (with the anchors option).
  private _onClick = (event: MouseEvent) => {
    followAnchor(event, this._area, this._settings.anchors, this._stopped, (to, options) => void this.scrollTo(to, options))
  }

  // ---- the browser's own scrolling

  private _onScroll = () => {
    let taken = false
    for (const track of this._tracks) {
      const actual = track.area.position
      // the echo of Svifa's own last move (it arrives a frame later, even after a glide has ended): already drawn and reported
      if (actual === track.written) continue
      // within a pixel of Svifa's own move is the browser's rounding, not someone else; nor is a move in the moment a glide began
      if (track.motion && (track.written === null || Math.abs(actual - track.written) < 1)) continue
      taken = true
    }
    if (!taken) return
    // something else moved the scroller (a key, the scrollbar, find in page, the browser restoring a place): it wins, on every axis
    this._giveWay()
  }

  // The scroller was moved by someone else: the glide under way ends, and every axis is taken from where the browser has it.
  private _giveWay() {
    this._halt()
    for (const track of this._tracks) {
      track.written = null
      this._follow(track, track.area.position)
    }
    this._emit()
  }

  // A scroll of the browser's own (or a script's) along one axis: follow it, and let its scrollend through.
  private _follow(track: Track, actual: number) {
    this._quietEnd = false
    const now = performance.now()
    const before = track.value
    const report = track.report
    track.value = track.goal = actual
    const dt = (now - track.lastNative) / 1000
    report.velocity = dt > 0 && dt < 0.25 ? (actual - before) / dt : 0
    if (actual !== before) report.direction = actual > before ? 1 : -1
    track.lastNative = now
    clearTimeout(track.still)
    track.still = setTimeout(() => (report.velocity = 0), 150)
  }

  // The browser sends a scrollend after each of Svifa's moves; they are held back while it glides, and one is sent when it arrives.
  // Only this scroller's own: a box inside it (or anywhere on the page) keeps its scrollend.
  private _onScrollEnd = (event: Event) => {
    const own = this._area.isPage ? event.target === document || event.target === window : event.target === this._area.root
    if (own && this._quietEnd && !(event instanceof CustomEvent && event.detail?.svifa)) event.stopImmediatePropagation()
  }

  private _onResize = () => {
    for (const track of this._tracks) track.area.measure()
  }

  // The reader turned reduced motion on or off: a glide under way finishes at once, and the layers and the subpixel class follow the
  // setting.
  private _onMotionSetting = () => {
    if (this._reduced?.matches && this.isGliding) {
      const finish = this._finish
      this._finish = null
      this._jumpTo(this._tracks.map((track) => (track.motion ? track.goal : undefined)))
      finish?.(true)
    }
    this._layer?.enable(!this._reduced?.matches)
    this._mark()
  }

  // ---- gliding

  // Where a target puts each axis Svifa moves (undefined: that axis stays), or null when it names nothing on the page. A number is the
  // main axis; `{ x, y }` names each; an element, a selector or a keyword names a place on every axis. `offset` is added the same way.
  private _goalsOf(target: SvifaTarget, offset: number | Point | undefined): Goals | null {
    const point = isPoint(target) ? target : null
    const named = point ? null : resolve(target as Exclude<SvifaTarget, Point>, this._area)
    if (point && [point.x, point.y].some((value) => value !== undefined && !Number.isFinite(value))) return null
    if (!point && typeof named !== 'number' && !(named instanceof Element)) return null
    // an element inside a scrolling box of its own is first brought into view there, as a link to it would be
    if (named instanceof Element) reveal(named, this._area)
    return this._tracks.map((track) => {
      const area = track.area
      const isMain = track === this._main
      let found: number | undefined
      if (point) found = area.horizontal ? point.x : point.y
      else if (named instanceof Element) found = positionOf(named, area, (element) => this._drawnOffset(element, area))
      else if (typeof target === 'number') found = isMain ? (named as number) : undefined
      else found = resolve(target as Exclude<SvifaTarget, Point>, area) as number
      if (found === undefined) return undefined
      const by =
        typeof offset === 'object' && offset !== null ? (area.horizontal ? offset.x : offset.y) : isMain ? offset : undefined
      const limit = area.measure()
      const wanted = found + finiteOr(by, 0)
      if (!track.loops || limit <= 0) return Math.min(Math.max(wanted, 0), limit)
      // going round, a place past an end is one from the other, and the shorter way leads there
      const goal = around(wanted, limit)
      const gap = goal - track.value
      return Math.abs(gap) > limit / 2 ? goal - Math.sign(gap) * limit : goal
    })
  }

  // How far an element is drawn from where the browser alone puts it along an axis (Svifa's drawing between pixels), so a position
  // measured mid-glide is exact.
  private _drawnOffset(element: Element, area: Scroller) {
    return this._layer?.offsetOf(element, area.horizontal) ?? 0
  }

  // At rest, starts from where the browser has the scroller when it is somewhere else: a scroll of its own made a moment ago (a script,
  // the browser bringing an element into view) may not have been reported yet. Where it is not, the goal keeps the fraction of a pixel
  // earlier turns left, so small trackpad movements add up. (A quarter pixel is less than any device pixel, and far above rounding.)
  private _sync() {
    if (this.isGliding) return
    for (const track of this._tracks) {
      const actual = track.area.position
      if (Math.abs(actual - track.value) >= 0.25) track.value = track.goal = actual
    }
  }

  // `since` is when the move was asked for (an input event's time), so the first frame moves by the time since then
  private _glideTo(goals: Goals, how: How, fromScrollTo: boolean, since = performance.now()) {
    this._finish?.(false)
    this._finish = null
    this._fromScrollTo = fromScrollTo
    this._locked = Boolean(how.lock)
    this._quietEnd = true
    // the browser's snapping would put every frame on a snap point: it is held off until the glide rests on the place it is aimed at
    if (this._area.snaps) this._area.holdSnap(true)
    const fresh = !this.isGliding
    this._layer?.begin(fresh)
    // drawn between pixels or on whole pixels, the same way all through a glide
    if (fresh) this._between = Boolean(this._layer?.active)
    for (const [i, track] of this._tracks.entries()) {
      const goal = goals[i]
      if (goal === undefined) continue
      track.goal = goal
      // A glide asked for from rest or by scrollTo owns the scroller from its first frame: a scroll the browser makes in this same
      // moment (a focus scrolling a field into view, a link's own jump) is not taken for someone else's, nor is its scrollend sent.
      if (!track.motion || fromScrollTo) track.written = null
      if (!track.motion) {
        track.origin = track.area.position
        track.moved = false
        // drawn between pixels from rest, the content starts where the browser draws it
        track.lastValue = track.value
        track.lastOffset = track.area.drawnAt(track.value) - track.value
        track.blendTo = Number.NaN
      }
      if (track.loops) track.area.measure()
      const to = this._between ? restingGoal(track, goal) : goal
      if (how.duration !== undefined) {
        track.motion = { kind: 'timed', from: track.value, to, duration: how.duration, easing: how.easing ?? easeOut, elapsed: 0 }
      } else {
        track.motion = { kind: 'lerp', to, rate: (how.lerp ?? this._settings.lerp) * 60 }
      }
    }
    this._settle = this._between ? this._layer?.settle : undefined
    this._mark()
    this._run(since)
  }

  // Draws every moving axis where it is now (an axis whose glide is `done` is put at its end). Returns, for each, whether this move
  // showed that the browser keeps whole CSS pixels.
  private _draw(done: boolean[]): boolean[] {
    this._quietEnd = true
    const learned = this._tracks.map((track, i) => {
      const motion = track.motion
      if (!motion) return false
      const area = track.area
      // at its end, the scroller is put on the place it rests on, where the browser draws the content as the glide has it
      const at = this._between ? drawnPlace(track, motion.to) : track.value
      const shown =
        done[i] && this._between ? area.moveTo(motion.to, true, area.drawnAt(motion.to)) : area.moveTo(at, this._between)
      if (done[i] && !track.loops && track.goal > area.limit - 1 && restOnEnd(track)) return shown
      const actual = area.position
      // Held short of the place written, at the page's real end: the page ends nearer than it did when the glide began (its height is
      // not a whole pixel, or content went away). The glide ends where the page ends, and is never drawn past it.
      if (track.loops) {
        // there is no end to hold it short of: past one it goes on from the other
      } else if (area.short && actual >= area.measure() - 1) {
        track.goal = Math.min(track.goal, actual)
        motion.to = Math.min(motion.to, actual)
        track.value = Math.min(track.value, actual)
      } else if (this._between && track.value > actual && actual >= area.limit - 1) {
        // Drawn between pixels, the scroller is put at or before the place, so a page that grew shorter by less than a pixel is not
        // seen holding it short: within a pixel of the end, the end is measured, and the content never drawn past it.
        const end = area.measure()
        if (track.value > end) {
          track.goal = Math.min(track.goal, end)
          motion.to = Math.min(motion.to, area.restingPlace(end))
          track.value = end
        }
      }
      track.written = actual
      if (actual !== track.origin) track.moved = true
      return shown
    })
    if (this._between) {
      // each axis is drawn where its glide draws it (one at rest stays where the browser draws it), from where the browser draws its
      // scroll position
      const wanted = this._tracks.map((track) => {
        if (!track.motion) return track.area.drawnAt(track.area.position)
        const at = drawnPlace(track, track.motion.to)
        track.lastValue = track.value
        track.lastOffset = at - track.value
        return at
      })
      this._layer?.place(
        wanted,
        this._tracks.map((track) => (track.area.short ? null : track.area.drawnAt(track.written ?? track.area.position)))
      )
      this._followInside()
    }
    // the browser turned out to keep whole CSS pixels: aim the glide under way at a place it can rest on. Until now it was aimed at
    // the nearest device pixel, which zoomed to a part of a pixel can lie past that place (at 125%, 6.4 for a glide sent to 6): a
    // glide already past it is held there, so it is never reported past where it will rest
    for (const [i, track] of this._tracks.entries()) {
      const motion = track.motion
      if (!learned[i] || !this._between || !motion) continue
      motion.to = restingGoal(track, track.goal)
      if ((track.value - motion.to) * track.report.direction > 0) track.value = motion.to
    }
    return learned
  }

  private _arrive() {
    for (const track of this._tracks) track.report.velocity = 0
    this._end(true)
    // One scrollend for the whole glide (if it moved the scroller at all), unless another glide has begun by then. The browser's own
    // scrollend for Svifa's last move stays held back; the next scroll of the browser's own lets them through again.
    if (!this._tracks.some((track) => track.moved)) return
    requestAnimationFrame(() => {
      if (this.isGliding || this._destroyed) return
      const target = this._area.isPage ? document : this._area.root
      target.dispatchEvent(new CustomEvent('scrollend', { bubbles: this._area.isPage, detail: { svifa: true } }))
    })
  }

  // Stops a glide where the browser has the scroller, for whatever is taking over.
  private _halt() {
    if (!this.isGliding) return
    for (const track of this._tracks) {
      track.motion = null
      track.written = null
      track.value = track.goal = track.area.position
    }
    this._quietEnd = false
    this._end(false)
  }

  // What the end of a glide undoes, however it ends; `reached` is what its scrollTo resolves with.
  private _end(reached: boolean) {
    this._locked = false
    this._fromScrollTo = false
    this._layer?.clear()
    this._followInside()
    this._area.holdSnap(false)
    this._mark()
    const finish = this._finish
    this._finish = null
    finish?.(reached)
  }

  // A move at once: like the browser's own, it is followed by its own scroll and scrollend events.
  private _jumpTo(goals: Goals) {
    this._halt()
    this._quietEnd = false
    for (const [i, track] of this._tracks.entries()) {
      const goal = goals[i]
      if (goal === undefined) continue
      track.area.moveTo(track.loops ? around(goal, track.area.measure()) : goal)
      track.value = track.goal = track.written = track.area.position
      track.report.velocity = 0
    }
    this._emit()
  }

  // Svifa's own frame loop runs only while something moves; it starts from the moment the move was asked for, so the first frame
  // already moves (an input event's time is earlier than the frame that follows it)
  private _run(since: number) {
    if (!this._settings.autoRaf || this._frame) return
    this._lastTime = since
    this._frame = requestAnimationFrame(this._tick)
  }

  private _tick = (time: number) => {
    this._frame = 0
    this.raf(time)
    // a glide begun by a listener during this frame has already asked for the next one
    if (this.isGliding && !this._destroyed && !this._frame) this._frame = requestAnimationFrame(this._tick)
  }

  private _emit() {
    const set = this._listeners.get('scroll')
    if (!set) return
    // a copy on purpose: a listener added by another one during this call is first called on the next change, not this one
    // oxlint-disable-next-line unicorn/no-useless-spread
    for (const listener of [...set]) {
      try {
        listener(this)
      } catch (error) {
        // a glide and the other listeners carry on
        complain(error)
      }
    }
  }

  // The classes on the scroller's element: svifa (installed), svifa-gliding, svifa-stopped, and svifa-subpixel while Svifa draws
  // between pixels (elements are chosen, and the reader does not ask for reduced motion, when it never glides). toggle() with a state
  // touches the attribute only when that class changes, so nothing else on the page is restyled and the keeper above never sees a
  // change of Svifa's own. A Svifa made for a box puts none on it.
  private _mark() {
    if (this._destroyed || this._automatic) return
    const list = this._area.root.classList
    list.toggle('svifa', true)
    list.toggle('svifa-gliding', this.isGliding)
    list.toggle('svifa-stopped', this._stopped)
    list.toggle('svifa-subpixel', Boolean(this._layer?.active))
  }
}
