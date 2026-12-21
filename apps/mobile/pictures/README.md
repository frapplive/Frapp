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
| `entry.ts`, `picture-clock.ts`, `picture-dictation.ts` | The app's entry for this check only: sets the app's clock to the recording's time, starts the app, and pins the composer's mic on. |
| `approved/` | The approved pictures, at half size (603 px wide). |

The scripts are in `scripts/phone-pictures/`: `walk-on-mac.sh` is the check
(boot, walk, compare), `replay-server.mjs` answers the app from the
recordings, `compare.mjs` compares pictures (`difference.mjs` says what
counts as changed), `walk-pictures.mjs` lists the pictures the walk takes (only those
are compared), `record.sh` records and
`pictures-from-log.mjs` fetches a run's pictures. The job is `phone-pictures`
in `.github/workflows/ci.yml`.

## Why the pictures repeat exactly

- The app talks to the replay server, never a live stack: same answers every run.
- That includes the emoji images, which the app fetches from the web app's
  address (#6735): the check's build names the replay server as that address
  (`EXPO_PUBLIC_APP_URL` in the job), and the server answers from the
  installed `emoji-datasource-google`, the files web serves. Fetched from
  production, a slow answer left the reaction pills blank in the picture and
  a failed one drew the system's emoji (#8446).
- The app's clock starts at the recording's time, so times and "Today" read the same.
- The simulator's status bar shows 9:41 and a full battery.
- The composer's mic is always drawn (#8446). The app draws it only where the
  phone's speech recogniser says it can run, and a simulator on a CI Mac
  answers yes on one run and no on the next. Any other answer the app takes
  from the machine and draws needs the same pin.
- Reduce Motion is on, which stills the season's snow and other motion.

Two things don't repeat, and nothing on the simulator stops either, so the
comparison (`scripts/phone-pictures/difference.mjs`) takes them as the same
screen:

- The text cursor fades in and out. A screen with the cursor in it is taken
  three times (`<name>.png`, `<name>~2.png`, `<name>~3.png`), and a
  difference that is only the cursor (a thin blue strip a line of text tall)
  counts as the same. A screen may also have more than one approved look,
  `<name>~<anything>.png`.
- A blurred bar is drawn one of two ways, each exact from run to run and 2
  levels of 255 apart at most (#8446). A pixel within 2 levels of the approved
  one on every channel is the same pixel, so a change nobody could see, a
  colour moved by 2 levels or less, is not caught either.

## When a picture changes

The `phone-pictures` check fails and its summary lists each new, changed or
missing picture.

1. Get the pictures it took. In a session that can't download artifacts:
   `node scripts/phone-pictures/pictures-from-log.mjs <run id>` (the number
   after `/actions/runs/` in the check's link). Otherwise the `phone-pictures`
   artifact has them, with a `.diff.png` marking the changed pixels in red.
   A picture named `zz-…` or `step-…` shows where a go of the walk stopped:
   it is for reading a failure and is never approved.
2. Look at every one yourself. Then have them looked at by someone who didn't
   write the change: the `picture-reviewer` agent (`.claude/agents/`) gets
   only the pictures, the issue and the concept, never the code.
3. If they show what was asked, copy them into `approved/` and commit. The
   pull request then shows the old and new picture side by side, and that is
   what Paul looks at. A screen Paul ruled on waits for his word there.
4. If they don't, it is a bug your change brought in. Fix it.

Never approve a picture nobody has looked at.

## When the walk asks for something nobody recorded

The check fails with "The walk asked for answers nobody recorded" and lists each request (`api GET /v1/...`). Walk the same
steps in `scripts/phone-pictures/record-walk.mjs` (it mirrors `flow.yaml`),
then re-record:

```sh
# a local stack with the demo chapter and the API on :3001, then:
bash scripts/phone-pictures/record.sh
# in a cloud session, point it at the preinstalled browser:
CHROMIUM_PATH=/opt/pw-browsers/chromium bash scripts/phone-pictures/record.sh
```

## Adding a screen

Add its steps to `flow.yaml` and to `record-walk.mjs`, re-record, run the
check, and commit the new picture to `approved/` after looking at it.
