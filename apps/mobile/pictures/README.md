# Phone pictures

The phone picture check (#8381) builds the app for the iPhone simulator on a
GitHub Mac runner, walks it through a fixed list of screens and compares each
picture with the approved one in `approved/`. A changed, new or missing
picture fails the check until the change commits the new picture, so every
change to how a phone screen looks is seen, as a picture, in the pull request.

It exists because tests written with the code can't see a phone screen
(react-test-renderer does no layout) and agree with the code by construction.

## What's here

| File | What it is |
| --- | --- |
| `flow.yaml` | The walk (Maestro). One `takeScreenshot` per picture. |
| `recordings.json` | The answers the walk is served: recorded from the real local stack with the demo chapter. |
| `entry.js` | The app's entry for this check only: sets the app's clock to the recording's time. |
| `approved/` | The approved pictures. |

The scripts are in `scripts/phone-pictures/`: `replay-server.mjs` answers the
app from the recordings, `compare.mjs` compares pictures, `record.sh` records.

## Why the pictures repeat exactly

- The app talks to the replay server, never a live stack: same answers every run.
- The app's clock starts at the recording's time, so times and "Today" read the same.
- The simulator's status bar shows 9:41 and a full battery.
- Reduce Motion is on, which stills the season's snow and other motion.

## When a picture changes

1. Look at the job summary: it lists each changed picture.
2. If the change is the one you meant, copy the new pictures into `approved/`
   and commit them. The pull request then shows the old and new picture side
   by side, and that is what the reviewer and Paul look at.
3. If it isn't, it is a bug your change brought in. Fix it.

Never approve a picture you haven't looked at.

## When the walk asks for something nobody recorded

The check fails and names the request (`MISS api GET /v1/...`). Walk the same
steps in `scripts/phone-pictures/record-walk.mjs` (it mirrors `flow.yaml`),
then re-record:

```sh
# a local stack with the demo chapter and the API on :3001, then:
bash scripts/phone-pictures/record.sh
```

## Adding a screen

Add its steps to `flow.yaml` and to `record-walk.mjs`, re-record, run the
check, and commit the new picture to `approved/` after looking at it.
