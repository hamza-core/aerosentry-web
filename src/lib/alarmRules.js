// Which alerts should be ringing (the same rule as the iOS app).
// "open" = the alerts nobody has taken yet (status New), newest first.

// What is already there when the list is first read is not new (the number on Incidents shows it), so signing in is quiet.
export function createAlertWatcher() {
  let known = null
  return (open) => {
    const fresh = known === null ? [] : open.filter((a) => !known.has(a.id))
    known = new Set([...(known ?? []), ...open.map((a) => a.id)])
    return fresh
  }
}

// The ringing alerts, newest first. One that somebody has acknowledged or closed (here or elsewhere) is no longer
// open, so it stops ringing.
export function nextRinging(ringing, fresh, open) {
  const stillOpen = new Map(open.map((a) => [a.id, a]))
  const ids = [...fresh, ...ringing].map((a) => a.id)
  return [...new Set(ids)].filter((id) => stillOpen.has(id)).map((id) => stillOpen.get(id))
}
