# Browser recording

Language for browser recording, audio delivery, and recording feedback.
The [shared glossary](../GLOSSARY.md) defines recording, recording ID,
transport frame, decode span, and chunk; those definitions also apply here.

## Language

**Capture**:
Acquiring audio from the microphone for a recording.
_Avoid_: Recording when referring only to microphone activity.

**Microphone access** (`MicrophoneAccess`):
The exclusive right to use the microphone for one recorder run within the application.
It is distinct from browser microphone permission. Ending Capture releases this
right even when delivery of captured audio continues. A paused run retains it.

**Paused Capture**:
A recorder run that temporarily excludes new microphone audio and can resume
in the same Audio Asset. The pause adds no time to the recorded audio.
Previously captured audio can still be delivered while paused.

**Unrequested Capture stop**:
Capture ending for any reason other than an explicit user stop, including
automatic limits and failures. Failure before Capture begins is not a stop.

**Capture alert**:
An application-lifetime request for the user's attention after a Capture
condition that can arise while the application is unattended. A Capture alert
has an identity so its condition can resolve independently of other alerts.
Acknowledging Capture alerts clears the current requests for attention without
performing recovery or claiming that their underlying conditions are resolved.
_Avoid_: Notification as a synonym, local alert, unrequested-stop alarm.

**Captured audio**:
Audio already acquired from the microphone for a recording.
Different portions can be secured or unsecured while capture continues or after
it stops.

**Capture finalization**:
Collecting the remaining captured audio after capture stops.
It is complete when all captured audio is available for delivery, even if some
audio remains unsecured.
_Avoid_: Recording completion, transcription completion.

**Capture interruption**:
An unexpected end to one recorder run because its delivery backlog reached the
limit or microphone capture failed. It describes browser capture only; it does
not claim that the backend accepted an interruption command or sealed the Audio
Asset.
_Avoid_: Interrupted asset unless backend sealing is confirmed.

**Secured audio**:
The portion of captured audio acknowledged as durably retained by the server,
independently of transcription progress.
_Avoid_: Uploaded audio as proof of durable retention, transcribed audio.

**Unsecured audio**:
The portion of captured audio whose durable retention by the server has not been
acknowledged, including audio still being finalized or awaiting an upload
acknowledgement.
_Avoid_: Lost audio, untranscribed audio.

**Delivery recovery**:
User-initiated delivery of retained unsecured audio after automatic attempts for
that Section have stopped. Recovery preserves its Audio Asset identity, frame
sequence, timing, and bytes, and remains independent of later recorder runs.
_Avoid_: Resume recording, reopen asset.

**Storage soft limit**:
The effective Account storage threshold at which the editor asks for
confirmation before each new Capture. The backend reports this threshold as
`warningAtBytes`. Confirmation leaves the hard storage limit unchanged.
