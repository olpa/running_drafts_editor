# Physical Android checks for Running Drafts

Use a Xiaomi Redmi Note 13 to record physical-device evidence for
[editor #140](https://github.com/olpa/running_drafts_editor/issues/140).
Earlier phone use can count for any row where you can describe the action and
its outcome. Leave the other rows pending.

- Date and app build or deployment
- Phone model, Android version, and browser version
- Battery level, battery saver setting, and audio output

Use a disposable Project and nonprivate test audio. For interruptions, note
what Capture reported before and after the event. Reopen the Project and play
back the audio the app reported as secured. Capture may pause or stop when
Android interrupts it. Check whether the app explains what happened and whether
previously secured audio remains available.

| Check | What to try and observe | Result |
| --- | --- | --- |
| Microphone permission | Deny the prompt and check that Capture explains how to recover. Grant permission and verify that Capture starts and saved audio plays. | Pending |
| Screen lock | Lock the phone during Capture, wait, then unlock. Note whether Capture continued, paused, or stopped and what the app reports on return. | Issue observed. Capture worked with the screen unlocked. With the screen locked, cues were audible but speech was not captured. Exact cutoff and recovery behavior remain unverified. |
| Tab and app backgrounding | Switch tabs during Capture, then repeat by switching to another app. Return after each interruption and check Capture state, recovery, and playback. | Pending |
| Incoming call and audio focus | Receive and answer a call during a test Capture. After hanging up, check Capture state, cue behavior, and playback around the interruption. | No Capture cues were audible during the call. The tester accepted this behavior and confirmed checking the return to Capture. |
| Battery and heat | Run a Capture for a duration representative of normal use. Record elapsed time, starting and ending battery levels, any heat warning or slowdown, and whether the recording saved and played. | Pending |
| Cue audibility | With the phone in its usual position and volume, check whether you can hear and distinguish the cues during Capture without looking at the screen. Record the audio output and any missed or confusing cue. | Pending |
| Accidental Stop | Hold the phone as you normally would. Tap nearby controls and scroll around the Capture screen to check that these actions leave Capture running. Then deliberately tap Stop and check that it is easy to activate and finalization is clear. | Pending |

## Follow-up for editor #161

The tester exercised manual locking and the Android Home control. The quiet
warning was too quiet at −20 dB. The tester accepted −16 dB after trying it.
See [editor #161](https://github.com/olpa/running_drafts_editor/issues/161).

The tester confirmed checking automatic screen timeout, repeated interruption
warnings and acknowledgement, finalized playback after lock and Home, and
return from a call. The Android and browser versions, app build, cue timing,
Capture state on return, and which phrases played back were not supplied.

For each row, record **Pass**, **Issue**, or **Pending** and a short observation.
For an issue, include the steps, the state shown on return, and what audio
played back.

Chromium Android emulation at 393×873 is a separate acceptance check owned by
[product #49](https://github.com/olpa/running_drafts_product/issues/49). It
covers first-viewport hierarchy and the core journey. Physical testing provides
evidence about Android process lifecycle, audio focus, heat, cue audibility, and
touch on the device.
