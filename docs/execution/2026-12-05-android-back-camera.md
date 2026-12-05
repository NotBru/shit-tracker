# Android: the Camera button asks for the back camera

- **Date:** 2026-12-05
- **Status:** accepted
- **Instructions:** [`docs/instructions/design.md`](../instructions/design.md) (Temp notes screen); TODO in `TODOs.md`

## Context

The notes' Camera button (and a web screen's capture input) opens the phone's camera app with `IMAGE_CAPTURE`, which
opens whichever camera was used last, often the front one. The web's `capture="environment"` only says this to
browsers; Android's intent has no standard way to ask.

## Decision

`TakeBackPicture`, `TakePicture` with the extras camera apps are known to read for this:
`android.intent.extras.CAMERA_FACING` = 0 (AOSP and Google Camera), `android.intent.extras.LENS_FACING_BACK` = 1, and
`android.intent.extra.USE_FRONT_CAMERA` = false. Apps that don't know them ignore them.

## Alternatives considered

- **A camera of our own (CameraX).** This always gives the back camera, but it's a new dependency and a screen of
  its own, and you lose the phone's camera app (zoom, HDR, focus). Worth it only if the phone's camera app ignores the
  extras.

## Consequences

Whether it works depends on the phone's camera app. The emulator's AOSP camera has no camera switch in capture mode,
so it opened on the back camera both before and after this change. **The extras weren't seen to work: check on the
phone.**

Also seen again: if the app doesn't have the CAMERA permission, Android refuses `IMAGE_CAPTURE` (logcat:
"Permission Denial … with revoked permission android.permission.CAMERA"), so a fresh install whose barcode scanner
was never allowed the camera can't take pictures. Not changed here.
