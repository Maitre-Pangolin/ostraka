// This window as the server knows it, for the work overview's and the Lead section's schedules.

/** This window's id: the server polls faster while any window is visible. */
export const CLIENT = crypto.randomUUID()

/** Sent on `window` each time live updates (re)connect, so a view reporting to the server can report again. */
export const LIVE_READY = 'ostraka:live-ready'
