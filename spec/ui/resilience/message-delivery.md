# Message delivery rules

What sending and receiving a chat message must never break.
`packages/chat-core` and its tests are the record of how. What a reader or an editor may do is in [chat rules](../../behavior/chat/README.md).
The old text is in Git history at `d12b766`.

## Sending Messages

- A message is kept in the outbox before the network is touched, and stays there until the server has it or the member discards it.
- A phone or browser with no storage left still sends. What it can't save is held in memory and lost when the app closes, so a message with no saved copy never waits: with no connection a new one is refused and goes back to the composer, its files too, and a try that fails shows as failed at once. One whose files were already going up when the connection went is the exception, because it says that it is on its way.
- A message that went back to the composer is never left in the outbox, or it could still go out after the member sends it again.
- A device that can't save can't remove either. A message sent or discarded there is gone until the app closes. After that its saved copy is back: the server drops one it already has, but a discarded one may be sent.
- A message in a conversation can be sent before its photos and files are up (#9543). It is drawn at once for its sender alone, with how far each has got, and nobody else has it until every one is in, or the others would see it with a picture missing. What a file waits on never holds the next message, which can arrive first. A thread's reply and a message sent later still wait in the box, because neither can be drawn as on its way.
- With no connection its files wait, and go on by themselves. The phone saves them, and takes them up again after it was closed. A browser can't save a picked file, so it asks before the tab closes, and before a sign-out or another chapter; what was left anyway comes back with its words to copy, and Discard.
- A browser's other tabs never send or show a message whose files one tab has, or closing that tab would look like a failure in the rest.
- A failed message stays on screen with Retry and Discard. Where its files are why, Retry sends up only those that failed, and its sender hears of it wherever they are in the app. If its module is turned off, or a file was refused for good, it offers only Discard and its words to copy, because Retry fails the same way until an officer turns the module back on.
- A retry sends the same `client_message_id`, so a message whose answer was lost isn't posted twice.
- On a reconnect the outbox is sent oldest first in each channel, and no channel waits for another. However many places ask for it to be sent, a message isn't posted again while its send is going. A send that hasn't ended after 30 seconds counts as lost, and the messages behind it go before it is tried again.
- A slash command that writes a record bypasses the outbox. Never send it through the outbox's timeout and retry, because its unknown answers have rules of their own ([slash commands](../../behavior/chat/integrations.md#slash-command-dispatch)).
- A row whose write is unconfirmed or recorded is never drawn as delivered or as failed, and never offers Discard, because it can be the only trace of a saved write. Only an unconfirmed `/points` offers Retry, and it resends the original request.

## Receiving Messages (Realtime)

- A Postgres Changes row is the only thing that brings a message to an open thread, with polling behind it. The inbox says that a message exists, never what it says, so never draw one from it.
- The inbox often hears of a message before its row arrives. A thread gives the row `HEAL_GRACE_MS` before it reads the message itself, and a reaction that comes first is held `EARLY_ACTION_MS` for its message.
- A thread counts as joined only once rows are streaming. A row written between an early join and the stream would reach no one.
- After any gap, join first and then read what was missed. Polling uses that same read, so a message that arrives both ways lands once.
- While that read is put off or has failed, a live message must not move the cursor, or what was missed in between is never asked for again.
- A full page of missed messages may not reach back to the last one held. The older rows are then dropped and read again on scrolling back, because keeping them would hide the hole.
- That read brings only new messages. On coming back, on a rejoin, and on opening a thread that is still held, the newest page is read too, or a message deleted meanwhile stays on screen.
- That second read changes only rows that were edited or deleted since. It adds none and moves no cursor, so an answer that arrives late can't undo a live update.
- A channel is marked read only while its thread is in front and the app is too. Being subscribed isn't enough, because the phone's thread stays mounted under other screens.
- While a read mark is held back, every re-read of the counts waits for it, or the channel being read would count its own newest message as unread.
- Coming back to the app never tears down a socket that still answers. Presence and the other live updates share it.
- The chat's live connection is bound once for the whole app, never by the chat screen, because unread counts must move on every page.
- While polling, the app says "New messages may take a little longer." Where it says it: [connection state § One indicator](connection-state.md#one-indicator).

## Message Ordering

- Rows are ordered by the instant `created_at` names, never by its text, because the same time can arrive in two spellings that sort differently.

## Typing Indicators

- Typing is best effort. When its channel is down it shows nothing, and it needs no fallback.
