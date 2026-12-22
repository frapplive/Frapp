# Service hours rules

What someone changing service hours has to know and can't get from the code or its tests, which are the record of everything else. The old text is in Git history at `c731e38`.

## Logging
- A proof file must sit in the folder of the member logging the hours, so nobody can attach another member's file and then read or delete it through their own entry.
- One file belongs to one entry, so deleting an entry can't take another entry's proof with it.
- The file type and size limits live on the storage bucket, because a signed upload link can't pin a content type.
- A refused proof path answers 400, never 409, because installed phone builds drop the file and upload it again only on a 400.
- Never rename the code `service_entry.receipt_required`. Installed builds match on it, and a member can't read the setting that asks for proof.
- Sending the same proof path again answers with the entry already saved, even if other fields differ. That lookup runs before the path check, because paths saved before members had their own folders must still resend.
- Accepted: proof uploaded for an entry that was never saved stays in the bucket. Nothing sweeps it.

## Approval Workflow
- Nobody approves their own hours, and that check runs before the status checks, so the refusal never depends on the entry's state. A chapter with one approver has to give `service:approve` to a second person for that approver's own hours.
- The points rate is read when the hours are approved, not when they were logged, so a new rate applies to everything still waiting.
- A reviewed entry shows the points it was paid, never today's rate applied to it.
- An approval is final. To undo a mistake, adjust the member's points by hand.

## Visibility
- Every older proof path stays readable through the chapter's folder. Never sign a path outside it.
