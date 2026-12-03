// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// The entry for Solid 2, whose effects, context and element type differ from Solid 1's (src/solid.ts).
import { Svifa, type SvifaOptions } from '@arcwrightstudio/svifa'
import {
  createComponent,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  untrack,
  useContext,
  type Accessor,
  type Element,
} from 'solid-js'
import { feelOf, subpixelKey, subpixelOf } from './adapter'

/** SmoothScroll's props: Svifa's options (with `scroller` also taking a function) and what renders inside. */
export type SmoothScrollProps = Omit<SvifaOptions, 'scroller'> & {
  /** What scrolls: leave it out for the page, or pass an element or a function that returns one (an element set with `ref`). */
  scroller?: Window | Element_ | (() => Window | Element_ | null | undefined)
  /** What renders inside: anything there reaches the Svifa with `useSvifa`. */
  children?: Element
}

type Element_ = globalThis.Element

const SvifaContext = createContext<Accessor<Svifa | null> | null>(null)

/**
 * Smooth scrolling as a component, for Solid 2. Render it once, near the root; its props are Svifa's options. Changing `lerp`,
 * `duration`, `easing`, `wheel`, `wheelSpeed`, `touch`, `flickSpeed`, `flickLerp`, `input`, `nested`, `native`, `chain`, `anchors`, `stopOnNavigate` or `snap` retunes the Svifa it made; changing
 * `scroller`, `axis`, `subpixel` (true, false or a selector), `eventsTarget`, `infinite`, `reducedMotion` or `autoRaf` makes it again. Anything inside it reaches
 * the Svifa with `useSvifa`. On the server it renders only what it holds.
 *
 * @example
 * <SmoothScroll lerp={0.08} anchors={{ offset: -80 }}>{props.children}</SmoothScroll>
 */
export function SmoothScroll(props: SmoothScrollProps): Element {
  const [svifa, setSvifa] = createSignal<Svifa | null>(null)
  // what it scrolls makes it again; each is a memo, so one handed over anew but unchanged is no change
  const scroller = createMemo(() => (typeof props.scroller === 'function' ? props.scroller() : props.scroller))
  const axis = createMemo(() => props.axis)
  const subpixel = createMemo(() => subpixelKey(props.subpixel))
  const eventsTarget = createMemo(() => props.eventsTarget)
  const infinite = createMemo(() => props.infinite)
  const reducedMotion = createMemo(() => props.reducedMotion)
  const autoRaf = createMemo(() => props.autoRaf)
  createEffect(
    () => {
      subpixel()
      const shape = { target: scroller(), axis: axis(), eventsTarget: eventsTarget(), infinite: infinite() }
      return { ...shape, reducedMotion: reducedMotion(), autoRaf: autoRaf() }
    },
    (shape) => {
      if (shape.target === null) return
      const made = untrack(
        () =>
          new Svifa({
            ...feelOf(props),
            scroller: shape.target ?? undefined,
            axis: shape.axis,
            // a subpixel list or function is read through the props as they are, so a new one each time is no change
            subpixel: subpixelOf(() => untrack(() => props.subpixel)),
            eventsTarget: shape.eventsTarget,
            infinite: shape.infinite,
            reducedMotion: shape.reducedMotion,
            autoRaf: shape.autoRaf,
          })
      )
      setSvifa(made)
      return () => {
        made.destroy()
        setSvifa(null)
      }
    }
  )
  // how it feels is retuned in place
  createEffect(
    () => ({ current: svifa(), feel: feelOf(props) }),
    ({ current, feel }) => {
      current?.configure(feel)
    }
  )
  return createComponent(SvifaContext, {
    value: svifa,
    get children() {
      return props.children
    },
  })
}

/**
 * The Svifa made by the nearest SmoothScroll, as an accessor: null on the server and until it is made. Given `onScroll`, calls it with
 * the Svifa on every change of the scroll position, whatever moved it, while the component is in the page.
 *
 * @example
 * const svifa = useSvifa()
 * return <button onClick={() => svifa()?.scrollTo('#pricing')}>Pricing</button>
 */
export function useSvifa(onScroll?: (svifa: Svifa) => void): Accessor<Svifa | null> {
  const svifa: Accessor<Svifa | null> = useContext(SvifaContext) ?? (() => null)
  if (onScroll) {
    createEffect(
      () => svifa(),
      (current) => current?.on('scroll', onScroll)
    )
  }
  return svifa
}
