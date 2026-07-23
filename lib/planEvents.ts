// Lightweight cross-component signal for "the user's plan just changed".
// This app has no global query cache wired up yet (TanStack Query is
// installed but unused — every component does its own local fetch), so a
// real cache-invalidation call isn't available. This event lets any client
// component that independently fetches /api/profile re-fetch immediately
// after checkout succeeds, without a full page reload.
const PLAN_CHANGED_EVENT = 'tg:plan-changed'

export function notifyPlanChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PLAN_CHANGED_EVENT))
}

export function onPlanChanged(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(PLAN_CHANGED_EVENT, cb)
  return () => window.removeEventListener(PLAN_CHANGED_EVENT, cb)
}
