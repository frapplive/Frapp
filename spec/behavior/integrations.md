# Ops integration rules

What every module shares: how it shows up in chat, how it is switched on and off, and whose name an action carries. The code and its tests are the record of the rest, and each module's own page in this folder has its rules. The old text is in Git history at `c731e38`.

## Integration Pattern
- Chat is where a module is used first. A page of its own is second, and only when it adds something a card can't.
- A module gets a slash command only when it makes something that belongs in a message. Backwork, Reports and Onboarding have none on purpose.
- A module gets no channel of its own (2026-09-23), because each one would add an empty channel to every member's list, and taking them out again would mean deleting data.

## Module Gating
- A module is on unless `enabled_modules` says `false` for it. A missing key means on, so a chapter older than the module still has it, and a misspelled key never switches anything off.
- Switching a module off hides it and refuses its writes. It never deletes anything, so switching it on again brings everything back.
- Switching Tasks, Events or Recruitment off also stops its reminders, and no repeating task makes a new copy. An event that ends while Events is off never marks anyone absent.

## Actor Identity
- Who did something always comes from the signed-in session. An id sent by the client is never trusted for it.

## Audit-Write Triggers
- An officer action that changes the chapter writes a row to `chapter_audit_log`, because Logs is the only place officers can see who changed what. No channel shows these any more (Paul, 2026-11-21).
