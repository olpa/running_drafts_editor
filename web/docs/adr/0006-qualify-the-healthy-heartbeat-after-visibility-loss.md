---
status: accepted
---

# Qualify the Healthy heartbeat after visibility loss

We want people to be able to rely on Capture while they speak without watching
the screen. Running Drafts runs in a browser, so it cannot guarantee that the
microphone keeps supplying speech. We introduced the Healthy heartbeat to
reassure people that Capture is still working. The Android experiments exposed
a case where that reassurance can be misleading. A browser can supply silence
while the server continues to acknowledge Transport frames, so the usual cue
can sound even when speech is missing.

## Decision

When the page goes hidden during active Capture, suppress the Healthy heartbeat
and report that speech may be missing. Visibility is the signal the Android
experiments observed consistently. Silence could be a natural pause, and the
browser may continue to report a live, unmuted track while supplying zeros.
An intentional pause already excludes microphone input. A screen wake lock can
reduce automatic locking during Capture. Manual locking and leaving the page
still need feedback.

Use the shared Capture alarm for visibility warnings. Another condition can
keep the same alarm playing. Preserve previously secured audio and keep it
playable.
Phone calls take priority over dictation. The warning can be inaudible during
a call, as observed on Android. The warning box gives the user feedback on
return when the page detected an affected interval.

When the page is visible again and the recorder is still running with a live,
unmuted microphone track, record when those conditions were met. Recovery for
cue purposes requires durable acknowledgement of a Transport frame captured
entirely after that point. On that acknowledgement, end the visibility warning's
request for the alarm and allow the Healthy heartbeat to resume. Older acknowledgements can confirm
storage while Capture remains uncertain. Stop also silences the warning.

Show a separate local warning box for each affected interval, using the observed
start and end to show when speech may be missing. Recovery and finalization
leave the boxes visible. **Acknowledge** dismisses its box and silences the
shared alarm, even if another box remains. A new alert can start the sound
again. The boxes clear when Capture closes. Sealing still
saves a playable recording. The clean-completion cue stays silent for a Capture
that had a visibility warning, even if the warning was acknowledged.

## Rationale

Stopping Capture on hide would still leave someone speaking without knowing
their speech might be lost. Waiting for the first acknowledgement of any frame
after the page becomes visible could make queued audio sound like recovery.
The chosen behavior gives an audible warning when the browser lets the page
react and keeps a visible account of the affected time after the sound ends.

This decision refines the Healthy heartbeat and Problem sound policy in
[Web ADR 0003](0003-section-capture-delivery-owns-frame-cycles.md) and
[Product ADR 0002](https://github.com/olpa/running_drafts_product/blob/HEAD/docs/adr/0002-health-and-error-cues.md).
The Android experiment and physical playback and listening checks are tracked
in [editor #161](https://github.com/olpa/running_drafts_editor/issues/161).
