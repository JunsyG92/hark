/**
 * Should the side panel hide when it loses focus? (click outside, like aska)
 *
 * It must NOT hide for focus changes that belong to the panel itself: a native <select> list or a date
 * picker opened from the panel, a save/confirm dialog, devtools, or the spurious blur some window
 * managers send right after showing a window. The robust signal for "clicked elsewhere" is: the
 * pointer is outside the panel when focus is lost.
 */

export interface BlurContext {
  enabled: boolean // the "hide when I click elsewhere" setting (pin button off)
  visible: boolean
  dialogOpen: boolean
  devToolsOpen: boolean
  msSinceShow: number
  cursor: { x: number; y: number }
  bounds: { x: number; y: number; width: number; height: number }
  /** A drag and drop is in progress in the panel (or just ended). */
  dragging?: boolean
  /** Where the page itself saw the pointer last (null = unknown). Trusted over `cursor`, which
   *  Wayland does not report reliably (apps cannot read the global pointer position there). */
  pointerInside?: boolean | null
}

export const SHOW_GRACE_MS = 300

export function pointInside(p: { x: number; y: number }, b: BlurContext['bounds']): boolean {
  return p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height
}

export function shouldHideOnBlur(c: BlurContext): boolean {
  return hideReason(c) === 'outside'
}

/** Why the panel would (or would not) hide on blur, for the logs. 'outside' = hide. */
export function hideReason(c: BlurContext): string {
  if (!c.enabled) return 'pinned'
  if (!c.visible) return 'hidden'
  if (c.dialogOpen) return 'dialog'
  if (c.devToolsOpen) return 'devtools'
  if (c.dragging) return 'dragging'
  if (c.msSinceShow < SHOW_GRACE_MS) return 'just-shown'
  const inside = c.pointerInside ?? pointInside(c.cursor, c.bounds)
  return inside ? 'pointer-inside' : 'outside'
}
