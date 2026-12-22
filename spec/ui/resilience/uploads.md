# Upload rules

Files on a slow or broken link. The code and its tests are the record of the rest.
The old text is in Git history at `d12b766`.

- Every web upload to a signed link goes through `putSignedUpload`, because `fetch` has no limit of its own and an upload that stalls would spin until the tab closes.
- A screen that sends several files at once multiplies each file's time by how many run together, because they share one link.
- A meeting recording goes up in pieces that can resume (`uploadResumable`), never through one signed PUT, because it is too large to start again and can't be recorded twice.
- A refused link request is final, except the throttler's 429 in chat, the Documents folder import and Backwork, which wait and ask again ([API retries § Writes](api-retry.md#writes)). Removing the file stops the wait.
