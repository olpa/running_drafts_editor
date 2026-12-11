# Run the Storybook workbench

From `web/`, install dependencies and start Storybook:

```sh
npm install
npm run storybook
```

Storybook opens `http://localhost:6006`. Use its Controls and Accessibility
panels for interactive inspection. To run without opening a browser:

```sh
npm run storybook -- --no-open
```

For a remote machine, forward the loopback port:

```sh
ssh -N -L 6006:127.0.0.1:6006 user@remote-host
```

Open `http://127.0.0.1:6006` locally. Use another local port when 6006 is
occupied. Press Ctrl+C in the Storybook terminal to stop the workbench.

## Capture stories

Capture stories make production states involving timing, delivery, recovery,
and failure repeatable without a microphone, backend, credentials, or saved
Project data. They are grouped by healthy completion, delivery and recovery,
failures, and allowances. Stories render production modules and Vue components
over typed in-memory adapters; unexpected operations fail visibly and never
reach an external service.

Those deterministic stories intentionally leave **Microphone level** inactive
because their simulated microphone has no signal. For opt-in real-device review,
open **Capture → Microphone level → Live Microphone**. Select **Start**, grant
microphone permission, and inspect the production meter with silence, quiet
voice, ordinary speech, and loud input. The story uses the production browser
Capture adapter with an in-memory acknowledging gateway: captured bytes are not
saved or sent to a backend. After Start it also shows the automatic gain, noise
suppression, and echo-cancellation settings reported by the browser. Select
**Stop** before leaving the story.

The **Capture view** toolbar menu switches every Capture story between two views
over the same scenario modules and adapters:

- **Experience** is the default. Read the review note, then activate **New
  recording** on the simulated Project page. The arranged sequence opens and
  runs through the real production Capture modal. Its focus trap, inert
  background, production controls, explicit dismissal, successful automatic
  close, alerts, and allowance feedback remain active. Capture alerts,
  **Acknowledge**, **Stop warning sound**, and any microphone-takeover prompt
  appear inside that one modal, as they do in the application.
- **Workbench** exposes the production Capture panel beside the arrangement
  controls and activity log. Activate **Play scenario** to prepare browser audio,
  perform the fixed arranged actions, and advance injected time. Production
  Capture controls are inactive here so the arranged state remains
  deterministic; its exposed **Acknowledge** and **Stop warning sound** actions
  remain outside the inert arranged panel and available when applicable.

Long setup is fast-forwarded, then the last one or two scheduler frames play at
2× review speed so the transition remains visible. Switching Capture view
reconstructs all scenario state. The toolbar belongs to Storybook rather than
the story iframe, so it remains available while the modal correctly makes its
background inert.

After playback finishes, **Replay scenario** constructs fresh scheduler,
adapters, Session and Capture state, pending work, alerts, and sound. The
bounded activity log keeps numbered history across Replay for comparison. In
Experience view, successful Capture closes the modal before Replay becomes
available; a failure remains in the modal for production recovery, dismissal,
or discard actions. Changing/remounting the story or refreshing the page starts
a fresh log.

### Reproducible review

Open **Capture → Delivery delay and recovery → Backlog Stop After Two Overdue
Frames**. In the default Experience view, activate **New recording** and inspect
the modal through the delayed-frame states, arranged recovery, retained
Unrequested Capture stop alert, and one Problem loop. Switch **Capture view** to
Workbench for the exposed final state and activity log. **Acknowledge** stops the
loop and clears the current alert. Activate **Replay scenario** to reconstruct
the original state and compare the new numbered activity with the retained
history.

## Allowance states

Open **Account → Profile → Allowances** to inspect fixed Free, Pro, granted, and
already-warned usage snapshots in the complete production Profile card. These
static stories open directly in their review state. They use complete
backend-shaped snapshots and never calculate thresholds or Plan behavior in
Storybook. The existing Signed In and Signed Out stories share the same
**Account → Profile** hierarchy, and Signed In includes baseline Usage. Zero
grant values are omitted. The loaded-at-warning state is visual and silent,
with the warning directly after the **Usage** heading.

Open **Capture → Allowances** to inspect storage, duration, overlapping-warning,
backend-rejection, and zero-remaining states. Activate **New recording** in
Experience view or **Play scenario** in Workbench view to show one healthy frame
before the warning transition. Backend-rejection stories add one warning frame
before the rejected frame. They leave pending audio and safe production errors
visible; they do not perform recovery.

### Reproducible allowance review

Open **Capture → Recording confidence → Storage Soft Limit To Hard Stop**.
Choose **Record**, **Allow microphone**, and **Capture a sentence**. Use
**Capture until the soft limit** to inspect the browser estimate, then use
**Fill storage and send the next upload** to see the Capture error above
the Account storage status. Choose **Stop alert sound** to silence the
alarm while keeping both boxes. To recover the unsaved tail, choose **Free up
simulated storage**, **Retry saving**, **Advance delivery**, and **Confirm
sealing**. **Discard unsaved tail** opens a confirmation that explains which
audio remains saved.

Open **Capture → Allowances → Backend Storage Rejection** and activate **Play
scenario** in Workbench view. Inspect the healthy frame, warning frame, backend
rejection, retained pending audio, safe Section error, and Capture alarm.
Recording and **Retry saving** controls are inactive. **Acknowledge**
remains usable to stop the Problem sound and clear the alert. Repeat in
Experience view with **New recording** to review the same state in the production
modal.

## Sound configuration

Open **Capture → Sound configuration → Configure Sounds**. Select any retained
candidate, inspect its source and license, audition it with the local repetition
controls, and assign it independently to Capture-started, Capture-paused,
Healthy heartbeat, Problem, or Capture-completed.

Assignments affect Capture stories for the current Storybook page lifetime and
reset to production defaults on refresh. Audition repetition never changes
production cue behavior. Capture stories continue to use production
`CuePlayer`; production modules decide when cues start, repeat, overlap, stop,
or require acknowledgement. A Capture story shows a short assignment summary
only while overrides are active.

Retain exact source, author, license, and attribution data when maintaining the
candidate catalog. Bundled Kenney assets retain their notices under
`src/recording/sound-lab/assets/`.

## Authoring Capture scenarios

Use standard typed Storybook CSF stories and the shared workbench. Do not create
a scenario registry, authoring DSL, custom Storybook control panel, or a second
implementation of production behavior. Supply environmental outcomes through
the same typed injection seams as production. Keep each arranged sequence only
as general as its current scenario requires.

Every arranged story supplies four distinct semantic review-note fields:

- **Initial condition**
- **Play scenario**
- **Inspect**
- **Interaction**

Keep these fields as separate semantic markup through the shared review-note
module; do not collapse them into one prose string. This lets presentation move
without parsing or rewriting story text.

Log scenario start and Replay, arranged actions, adapter requests and outcomes,
semantic cue starts and stops, Capture events, and significant public module
outcomes. Do not log private reactive mutations. Focused production tests remain
the acceptance evidence; Storybook supports implementation and human review.
