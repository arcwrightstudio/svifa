// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Reading a page whose markup may shadow the DOM's own properties. A form hands out its controls (and images) by id and name in
// place of whatever it is asked for: with a control named "parentElement", form.parentElement is that control, whose parent is the
// form again, and a walk up the page would go round for ever.

let up: ((this: Node) => HTMLElement | null) | undefined

/** An element's parent, as the DOM has it. */
export function parentOf(node: Node): HTMLElement | null {
  // read once, when first asked: there is no Node on a server
  up ??= Object.getOwnPropertyDescriptor(Node.prototype, 'parentElement')?.get as (this: Node) => HTMLElement | null
  return up.call(node)
}

/** An element's children, as the DOM has them. */
export function childrenOf(parent: Element | ShadowRoot): Element[] {
  if (parent instanceof Element) {
    children ??= Object.getOwnPropertyDescriptor(Element.prototype, 'children')?.get as (this: Element) => HTMLCollection
    return Array.from(children.call(parent))
  }
  return Array.from(parent.children)
}
let children: ((this: Element) => HTMLCollection) | undefined

/** An element's box on the screen, as the DOM has it. */
export const boxOf = (element: Element): DOMRect => Element.prototype.getBoundingClientRect.call(element)

/** The boxes an element is drawn as, none when it is not drawn, as the DOM has them. */
export const rectsOf = (element: Element): DOMRectList => Element.prototype.getClientRects.call(element)

// What Svifa asks of an element it did not make.
const ASKED = [
  'children',
  'childElementCount',
  'style',
  'tagName',
  'getAttribute',
  'hasAttribute',
  'querySelector',
  'querySelectorAll',
  'contains',
  'isConnected',
  'isContentEditable',
  'scrollWidth',
  'scrollHeight',
  'clientWidth',
  'clientHeight',
  'clientLeft',
  'clientTop',
  'scrollLeft',
  'scrollTop',
  'scrollBy',
  'scrollTo',
  'getBoundingClientRect',
  'getClientRects',
  'compareDocumentPosition',
  'addEventListener',
  'removeEventListener',
  'dispatchEvent',
  'classList',
  'shadowRoot',
  'setAttribute',
  'removeAttribute',
  'focus',
] as const

/**
 * Whether an element answers one of those with markup of its own (a form with a control or image of that id or name). Svifa leaves
 * such an element alone: it is never drawn between pixels, never read for a box, and its wheel turns go to what is around it.
 */
export function shadowed(element: Element): boolean {
  if (typeof HTMLFormElement === 'undefined' || !(element instanceof HTMLFormElement)) return false
  const form = element as unknown as Record<string, unknown>
  return ASKED.some((name) => {
    const value = form[name]
    return value instanceof Node || (typeof RadioNodeList === 'function' && value instanceof RadioNodeList)
  })
}

/** The overflow values of an element that scrolls. */
export const SCROLLING: ReadonlySet<string> = new Set(['auto', 'scroll', 'overlay'])

/** The form controls that scroll, and take the keys, the browser's own way. */
export const EDITABLE: ReadonlySet<string> = new Set(['TEXTAREA', 'SELECT', 'INPUT'])

/** An error from a function the page handed over, reported as an uncaught one of its own, so what Svifa was doing carries on. */
export const complain = (error: unknown): void =>
  void setTimeout(() => {
    throw error
  })
