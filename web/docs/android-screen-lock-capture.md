# Android screen lock and Capture

Research for [editor #161](https://github.com/olpa/running_drafts_editor/issues/161),
8 December 2026.

## What the phone report establishes

Capture worked with the screen unlocked. During a locked-screen session the
user heard cues, but speech from that interval was missing from the recording.
The cue type, precise cutoff, resume behavior, and device software versions
remain unverified. A Xiaomi Redmi Note 13 test with final playback is needed
to identify the failure mode. The product defines unattended Capture as
speaking without continuously watching the screen. Locked-screen support
depends on the browser and device.
[Product Capture terminology](https://github.com/olpa/running_drafts_product/blob/HEAD/CONTEXT.md) ·
[Product cue decision](https://github.com/olpa/running_drafts_product/blob/HEAD/docs/adr/0002-health-and-error-cues.md)

Loss of microphone input during screen lock is a credible platform limitation.
The closest first-party report is Google issue 406162248. A Google tester
reproduced loss of microphone input while playback continued on Samsung and
Pixel phones using Chrome, with input returning on unlock. Follow-up reports
include Android 14, 15, and 17 on different Chrome versions. The reproducer
uses WebRTC calls. Running Drafts uses MediaRecorder, so this is evidence that
the symptom occurs in Chrome, with the exact Xiaomi cause still unconfirmed.
The thread discusses AAudio and power management as hypotheses.
[Google issue 406162248](https://issuetracker.google.com/issues/406162248)

## What can happen between the microphone and the saved audio

| Layer | Possible behavior during lock | Evidence |
| --- | --- | --- |
| Android microphone input | Android documents that background recording without an eligible foreground app or service can receive silence. Android also arbitrates input when another app or a call takes priority. Playback and microphone input have separate policies, so audible cues can coexist with missing speech. | [Android audio input sharing](https://developer.android.com/media/platform/sharing-audio-input) |
| Browser track | The browser can report temporary interruption with `mute` and recovery with `unmute`, or permanent loss with `ended`. A live track can produce silence. The specification advises exposing OS microphone contention via mute events, so the absence of an event cannot establish healthy input. | [W3C media flow and track lifecycle](https://www.w3.org/TR/mediacapture-streams/#media-flow) |
| Recorder and browser page | MediaRecorder can encode silence from a muted or disabled audio track. A separate failure mode is late blob delivery. MDN documents Chrome for Android pausing `dataavailable` under screen lock in its discussion of `timeslice`. Chrome can also suspend timers and callbacks in frozen pages and discard pages without running a final callback. | [W3C MediaStream Recording](https://www.w3.org/TR/mediastream-recording/#dom-mediarecorder-start) · [MDN dataavailable](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event) · [Chrome Page Lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) |
| Delivery and playback | A delayed frame can arrive intact after unlock, appear as silence, or fail before acknowledgement. Distinguish the three by comparing blob timing, delivery outcomes, and finalized playback. A gap in callbacks alone measures a delay in what the page can observe. | [W3C MediaStream Recording](https://www.w3.org/TR/mediastream-recording/#dom-mediarecorder-requestdata) · [Running Drafts frame cycles](adr/0003-section-capture-delivery-owns-frame-cycles.md) |

Chromium has an internal feature named `AndroidEnableBackgroundMediaCapturing`.
The change that introduced it gates the browser's capture notification
foreground service behavior.
Current Chromium source sets the feature off by default and enables it in
Chrome's desktop Android configuration. This is browser policy. The main
branch cannot establish the exact feature rollout on the reported phone, and a
web page has no supported API to enable it. Desktop Android here is a device
form factor. Chrome's **Desktop site** option is a separate setting.
[Chromium change](https://chromium.googlesource.com/chromium/src/+/0abd2db63712ff9c8bedac17426604c3342ceb6e%5E!/) ·
[Feature default](https://chromium.googlesource.com/chromium/src/+/main/media/base/media_switches.cc) ·
[Chrome field trials](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/chrome_browser_field_trials.cc)

Xiaomi documents a background power manager that can limit apps, release
locks, or terminate a process under some conditions. That provides a reason
to record the HyperOS version and per-app battery setting. It does not identify
Xiaomi's power manager as the cause of this report. Separately, some Xiaomi
settings can turn off mobile data during screen lock, and Android Doze can
defer network activity when its idle conditions are met. Those can delay
acknowledgements even while the microphone still supplies input.
[Xiaomi Powerkeeper](https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1628) ·
[Xiaomi lock-screen mobile data settings](https://www.mi.com/global/support/faq/details/KA-170677/) ·
[Android Doze and App Standby](https://developer.android.com/training/monitoring-device-state/doze-standby)

## What Running Drafts currently measures

- Capture uses an audio-only WebM/Opus MediaRecorder with one continuous start
  and explicit `requestData()` calls. MDN's `timeslice` observation concerns a
  different way of scheduling blobs. Test both separately. The app handles
  recorder data, errors, and stop, and listens for a microphone track ending.
  The current adapter has no `mute` or `unmute` listener.
  [Recorder adapter](../src/recording/capture.ts)
- The adapter ignores zero-byte events and assigns time intervals from a
  monotonic clock when blobs arrive, excluding user-paused time. Those intervals
  and the UI timer cannot establish continuous microphone input. Listen to the
  finalized recording or original download to check which phrases survive.
  [Recorder adapter](../src/recording/capture.ts)
- Delivery schedules the next frame cycle with a five-second fixed delay and
  measures completion from the actual request. A frozen page can defer that
  request and its deadline callback. A delayed blob can also grow large enough
  to hit the Transport Frame size bound. Both are test hypotheses.
  [Frame-cycle decision](adr/0003-section-capture-delivery-owns-frame-cycles.md) ·
  [Section delivery](../src/recording/section-delivery.ts)
- The healthy heartbeat plays for an acknowledged nonfinal Transport Frame
  while Capture is active. It confirms durable storage of bytes. It can reflect
  a frame captured before lock and acknowledged afterward, or a frame holding
  silence. The user may also have heard a different cue. The microphone meter
  samples input separately and its readings do not govern the cue.
  [Cue logic](../src/recording/capture-feedback.ts) ·
  [Frame-cycle decision](adr/0003-section-capture-delivery-owns-frame-cycles.md)

## Workarounds and trade-offs

| Option | What it can do | Limit |
| --- | --- | --- |
| Keep the app visible and extend screen timeout | Immediate workaround on the affected phone. Play back a short test before a session. | The screen stays on. Pressing the power button, app switches, and calls still need physical testing. |
| Use Screen Wake Lock only during active Capture | In HTTPS, `navigator.wakeLock.request("screen")` can prevent automatic display sleep while the page is visible. Release when the microphone stops, including interruption and route cleanup. Watch for release and reacquire on return only if the same Capture is active and the option remains enabled. | The browser may reject or release the lock for visibility or system reasons. It gives the web app no control over manual locking, microphone priority, or background processing. Measure battery and heat on the device. [W3C Screen Wake Lock](https://www.w3.org/TR/screen-wake-lock/) |
| Communicate risk and detect observable interruptions | Explain the limit before Capture. Use `visibilitychange`, wake-lock release, track `mute` / `unmute` / `ended`, and recorder errors to inform the UI. Say “Capture may have been interrupted” when all the app knows is that the page was hidden or frame production became uncertain. When an interruption is confirmed, stop positive cues while that condition holds, preserve accepted audio, and show recovery on return. | Hidden can mean a tab switch or another app. Silence can be a thinking pause. A frozen or discarded page may be unable to warn immediately. Use the existing microphone meter as supplemental evidence and avoid automatic stop based solely on a low level. [Chrome Page Lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api) · [W3C track lifecycle](https://www.w3.org/TR/mediacapture-streams/#mediastreamtrack) |
| Compare browser version, browser, and battery settings | A controlled test can establish a combination that works on this phone. Change one variable at a time and restore temporary battery settings after testing. | A different browser or unrestricted battery setting cannot grant the page a foreground microphone service. A result on one device applies to the tested configuration. [Android input rules](https://developer.android.com/media/platform/sharing-audio-input) · [Xiaomi Powerkeeper](https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1628) |
| Record with a phone recorder when the screen must lock | A native recorder is an immediate alternative for capturing source audio. Verify locked-screen playback on the phone first. | Using a separate recorder means keeping and transferring the file separately. |
| Build native Android Capture if screen-off recording becomes a requirement | A user-started native recording can use a microphone foreground service and the Android recording configuration callback to observe OS silencing. Local audio storage can protect captured bytes during upload delays. | Requires Android permissions, a foreground-service notification, and native capture code. Start the microphone service from a visible activity under Android's while-in-use rules. Even with the service, calls, microphone arbitration, and device lifecycle still need testing. [Android microphone foreground service](https://developer.android.com/develop/background-work/services/fgs/service-types#microphone) · [Android audio recording configuration](https://developer.android.com/reference/android/media/AudioRecordingConfiguration#isClientSilenced()) |

Installing the site as a PWA or putting it in a Trusted Web Activity retains
the browser capture path. The current `getUserMedia()` API is exposed on the
window's navigator. Service workers cannot acquire the microphone, and moving
an existing track to a dedicated worker leaves source lifetime under control of
the creating context. Changing encoders, adding WebRTC, or playing a keepalive
sound does not restore microphone samples the OS never supplied.
[Chrome Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity) ·
[W3C Media Capture API](https://www.w3.org/TR/mediacapture-streams/#mediadevices) ·
[Track transfers and source lifetime](https://www.w3.org/TR/mediacapture-streams/#transferable-mediastreamtrack)

## Device evidence to resolve the cause

1. Record the model and variant, HyperOS and Android versions, browser version,
   app build, battery settings, and whether Bluetooth audio is in use. Run an
   unlocked baseline and a manual lock case. Speak distinct phrases before
   lock, during lock, and after unlock. Repeat with a longer lock to expose a
   delayed cutoff. Stop in the foreground and compare the entire playback.
2. Record lifecycle, track, and recorder events with elapsed timestamps. For
   the app, capture frame request/callback time, blob size, acknowledgement
   time, rejected requests, and cue identity. Check the original saved audio
   locally if in-app playback is ambiguous. A late acknowledgement with all
   three phrases present shows delivery lag. An acknowledged frame with
   missing speech warrants checking the local recorder output.
   Use disposable speech and share event metadata only.
3. If Running Drafts loses speech, compare a minimal microphone-only page
   using one MediaRecorder and explicit `requestData()` in the same browser.
   Play its final blob locally. Repeat separately with `timeslice`. Test a
   native recorder on the same handset as a device control. Loss in both web
   cases with intact native playback points toward the browser or its OS
   privileges. Intact local web audio with missing app playback points toward
   the app's framing, delivery, or playback path.
4. Test automatic timeout, manual lock, and app switching independently.
   A wake-lock test passes when it prevents automatic sleep during active
   visible Capture and releases at the end. Manual lock still needs its own
   interruption test. Record whether the app can give feedback on return and
   whether all previously acknowledged audio remains playable.

For #161, the practical web scope is clear screen-lock guidance, preservation
of secured audio, and honest feedback where the browser exposes evidence of
interruption. A Capture-only screen wake lock is a candidate for preventing
automatic lock. The reported device behavior and the effect of each workaround
still need physical verification.
