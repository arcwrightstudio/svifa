// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Arcwright Studio

// Links that are clicked: same-page ones, glided to with the anchors option, and ones to another page of the site, which end a glide
// with the stopOnNavigate option.
import { shadowed } from './dom'
import type { Settings } from './options'
import type { Scroller } from './scroller'
import type { ScrollToOptions } from './types'

// Gives keyboard focus to the place a link leads to, without scrolling: an element that cannot take focus takes it for as long as it
// keeps it (tabindex -1 until it loses focus), so the next Tab carries on from there.
function focusPlace(element: HTMLElement) {
  // a form that answers for these itself is left without the focus
  if (shadowed(element)) return
  if (!element.hasAttribute('tabindex') && element.tabIndex < 0) {
    element.setAttribute('tabindex', '-1')
    element.addEventListener('blur', () => element.removeAttribute('tabindex'), { once: true })
  }
  element.focus({ preventScroll: true })
}

// The fragment of an address, '#' included, or null when it has none ('#' alone is a fragment, an empty one).
const fragmentOf = (href: string) => {
  const at = href.indexOf('#')
  return at < 0 ? null : href.slice(at)
}

// The link of this site that a click follows in this window, or null: another button, a held key, a download or another site.
function followedLink(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const link = event.composedPath().find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement)
  if (!link || !link.hasAttribute('href') || link.hasAttribute('download')) return null
  if (link.target && link.target !== '_self') return null
  const url = new URL(link.href, location.href)
  return url.origin === location.origin ? { link, url } : null
}

const samePage = (url: URL) => url.pathname === location.pathname && url.search === location.search

// A link's '#fragment' as the id it names; a malformed escape is taken as written.
function decodeHash(hash: string) {
  const raw = hash.slice(1)
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/** Whether a click follows a link to another page of the site. */
export const leavesPage = (event: MouseEvent): boolean => {
  const followed = followedLink(event)
  return followed !== null && !samePage(followed.url)
}

/**
 * Follows a clicked same-page link: `go` glides to the place, and what the browser's own jump does besides is done too: the link put
 * in the address as a new history entry, hashchange sent, and (when the link was pressed from the keyboard, as a skip link is)
 * keyboard focus carried to the place.
 */
export const followAnchor = (
  event: MouseEvent,
  area: Scroller,
  anchors: Settings['anchors'],
  stopped: boolean,
  go: (to: Element | 'top', options: ScrollToOptions) => unknown
): void => {
  const followed = followedLink(event)
  if (!followed || !samePage(followed.url) || event.defaultPrevented) return
  const { link, url } = followed
  // only a link to a place on this page: '#', '#top' or '#id'
  if (!url.hash && !link.getAttribute('href')?.endsWith('#')) return
  const id = decodeHash(url.hash)
  const element = id ? document.getElementById(id) : null
  // '#' and '#top' (when nothing has that id) are the top of the page, as the browser takes them; any other missing id is left to it,
  // and so is the top of the page for a Svifa on an element
  if (!element && ((id !== '' && id !== 'top') || !area.isPage)) return
  // a place outside an element scroller is not this Svifa's to reach
  if (element && !area.root.contains(element)) return

  event.preventDefault()
  const options = typeof anchors === 'object' ? anchors : {}
  // stopped: the link moves nothing, as nothing else may (unless the anchors options force it)
  if (stopped && !options.force) return
  go(element ?? 'top', options)
  const from = location.href
  if (url.href !== from) {
    history.pushState(history.state, '', url.href)
    if (fragmentOf(url.href) !== fragmentOf(from)) {
      // as the browser sends it: in a task of its own, after the address has changed
      setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: from, newURL: url.href })))
    }
  }
  // a click with no pointer behind it (Enter on the link) moves keyboard focus to the place: one with no count, or one of no
  // pointer type (Firefox counts Enter as one click)
  const keyboard = event.detail === 0 || (event as PointerEvent).pointerType === ''
  if (keyboard && element) focusPlace(element)
}
