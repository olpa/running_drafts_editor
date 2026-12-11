---
status: accepted
---

# Route durable Project views, not Capture

Give the durable Project collection and each Project stable history URLs at
`/projects` and `/projects/{projectId}`. Keep Capture as application-lifetime
activity in a modal over the current Project route: it has no URL or history
entry, and the router must neither reconstruct it nor own its safety state.
This lets Project links survive refresh and move between authenticated browsers
without making transient, memory-only Capture look recoverable from navigation.

Vue Router owns URL matching, browser history, scroll, and navigation guards.
Authentication, Project reads, Capture, and retained audio remain owned by their
application modules. The current route is the only destination state.
Entering a Project route refreshes the authoritative data for that view. The
private `/account` route uses the current Application Session and usage
without reading Projects. Browser history restoration waits for the routed
Project content before applying a saved scroll position. Navigation never
creates, binds, disposes, or restores Capture state.

If the Application Session ends while Capture still holds unsaved work, keep
the modal and its audio in the current tab. Retry requires the original
Account. Sign-in and a Session recheck from inside the modal are intentionally
deferred. The modal still offers discard and confirmation.

## Considered alternatives

- A `/record` route would give transient Capture a durable-looking address and
  allow Back, Forward, refresh, or direct load to imply restoration that the
  page-lifetime audio model cannot provide.
- Mirroring the route in a component or Project-module view selector would
  create two navigation authorities that can disagree with browser history.
- Encoding mutable Project titles in URLs would make rename affect identity;
  Project IDs are the stable opaque route identity instead.
