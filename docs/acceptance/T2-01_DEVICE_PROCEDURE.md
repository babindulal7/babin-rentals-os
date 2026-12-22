# T2-01 real-device verification procedure (RC17-04, 22 Dec 2026)

**Status: NOT COMPLETE.** No device test has been performed. T2-01 stays open until every step below has recorded evidence on a real device.

## What the card is

Card **T2-01 · Camera evidence upload**, in `docs/plans/T2_FLOOR.md` (lines 29 to 45). Status there: `doing`. The first part landed on 26 Oct (`3fca220`). The rest moved to T2-18, which is done (PR #80 and PR #309). Staging evidence for Done-when 1 to 3 has not been recorded.

The card asks for:
- Camera capture (`<input type="file" accept="image/*" capture="environment" multiple>`) at Pack, Handover, Return (damage photo per flagged unit) and Reset (QC defect photo), and in the Evidence workspace.
- On-device shrink before upload: damage photos at most 10 MB, all other photos at most 3 MB. EXIF location stripped. HEIC converted to JPEG.
- The same `clientUuid` on retry (Law 8). Offline: say so inline and keep the photo until it can send (Law 12, R-40). Never fake success.

**Done when** (from the card):
1. On staging, Pack completes on a real booking after one photo, and Handover likewise.
2. Return refuses a Damage flag without a photo and accepts it with one.
3. The photo is readable by staff with access to the booking and not by Client B.
4. Warehouse sees no money on the screens touched.
5. A failed upload leaves the gate red and the photo retryable.
6. Tests cover compression (a 12 MB phone photo ends at or under 3 MB; a damage photo at or under 10 MB), several photos in one step, retry with the same uuid, and offline refusal.

The "text not in the repo" note in the findings file is wrong: the card is in `T2_FLOOR.md`. No clarification of its meaning is needed. Item 6 is covered by unit tests, which are inherited evidence only. Items 1 to 5 need a staging run and a device.

## What only a real device can show

- The phone camera capture itself (`capture="environment"`) on iOS Safari and Android Chrome.
- The on-device shrink of a real photo, including HEIC from an iPhone, and EXIF location stripping.
- The offline behaviour with airplane mode switched on the device.
- Touch targets at phone width (44 px or larger).

## Preconditions (all must be met before the test starts)

- The owner confirms the review backend is staging `klhmsrunqrdxjudyhnkm`, not live, and names the target booking. Use an existing synthetic booking from the named set (for example booking 6). No new booking is created.
- The build commit is confirmed from the Cloudflare Pages record. The UI shows only a constant `v3.0.0`.
- The owner signs the Warehouse seat (EMP-RC17-WH) in on the device through Cloudflare Access and the app. The tester types no password. Seat passwords pasted into chat must be rotated first.
- For Done-when 3, a Client seat is needed to test "not by Client B". The Client seats are inactive since 19 Dec, so item 3 stays BLOCKED until the owner reactivates a seat through the app.
- Photos use a non-identifiable test subject. No people, no client property, no faces.
- Device day: 10 Jan 2027 per PLAN, unless the owner schedules earlier.

## Procedure

Record for every step: device model, OS version, browser, build commit, timestamp, seat, result, and the evidence named.

**A. Capture and shrink (run on an iPhone with HEIC, and on an Android phone):**
1. Open Pack for the named synthetic booking. Tap the photo control and capture with the camera, not the gallery.
2. Upload. Record the original file size if the device shows it.
3. Owner runs a read-only query on the new `evidence_files` row. Check `file_size_bytes` is at most 3,145,728 for a non-damage photo, and that the stored file is JPEG.
4. Check the stored file has no GPS tag. Download it to a scratch folder and inspect it with `exiftool`, then delete the copy.
5. The Pack gate passes after one photo (Done-when 1).
6. Repeat on Return for a unit flagged Damage. The damage photo is at most 10,485,760 bytes (Done-when 2, accept with photo).

**B. Refusal (Done-when 2):** On Return, set a unit to Damage with no photo. Expect an inline refusal. Attach a photo. Expect it to accept.

**C. Several photos (Done-when 6):** In one step, take three photos. All three are listed. The gate needs at least one.

**D. Offline and retry (Done-when 5, Law 8, Law 12):**
1. Switch on airplane mode. Take a photo and tap upload. Expect an inline offline message, and the photo kept on screen.
2. Switch airplane mode off. The upload sends.
3. Check `evidence_files` has exactly one row for that `client_uuid`. A retry must not create a second row.

**E. Failed upload (Done-when 5):** Disconnect the network during an upload. Expect the gate to stay red and the photo to be retryable.

**F. Readable by staff only (Done-when 3):** The Warehouse seat and the Coordinator seat can open the photo. A Client seat cannot. This item is BLOCKED until a Client seat is reactivated.

**G. No money (Done-when 4):** On each screen touched, record whether any amount appears in the page text, a popover, a PDF or a network response on the Warehouse seat.

**H. Touch targets:** Record the size of the capture control on the device. It must be 44 px or larger.

## Pass and fail

- **PASS** only when every step above has evidence recorded on a real device. A missing record means NOT RUN.
- Any failed Done-when item is **FAIL**. A failure is not a note.
- Passing unit tests, or a desktop or browser-pane run, does not count as device evidence.

## Evidence to return

- Device list: model, OS, browser for each device.
- Device-captured screenshots of each step.
- Database rows: `evidence_files` ids, `file_size_bytes`, `client_uuid`, `booking_id`, and the stored MIME type.
- The `exiftool` output showing no GPS tag, and the deleted scratch copy noted.
- Build commit, timestamps, and the seat used.

## Privacy

Test photos may contain personal data. Delete them from the device after the test. Keep evidence rows only in the synthetic set.
