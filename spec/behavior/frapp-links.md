# Frapp links rules

What someone changing the links on a task or an event has to know and cannot get from the code or the tests. The code and its tests are the record of everything else. The old text is in Git history at `c731e38`.

A Frapp link is one shared object for everything a task or an event points at, on both apps (Paul, 2026-11-22). Don't add a second kind of link list.

## Names are read per reader

- A record link stores ids and never a name, because a copied name would show to people who can't open the record and would go stale on a rename.
- A record the reader can't open answers "hidden" with no name. So does one whose module is off.
- An event's record links do carry a title, because older phone builds require one. The API sets it to the kind's word ("Document") whatever is sent. Never put the record's name there.
- A save without `attachments_all_kinds: true` comes from a build that can't see minutes, event or message links, so the API puts the stored ones back.
- The card made by [sending minutes to a channel](meetings.md#sending-minutes-to-a-channel) names its meeting to everyone there, on purpose. It is not a Frapp link.

## Writing a list

- The list is sent whole, so only what was newly added is checked. A record deleted since, or an address saved before a rule existed, must never block a later save.
- A message link's channel is read from the message and never taken from the request.
- A new web address must name a public site, because a phone can't open a local or test address.
- Copies of a group or repeating task share one list, checked once.

## Not yet

- Nothing warns when a person given a task can't open a record attached to it. Don't widen their access to fix it. What to do is waiting on Paul.
