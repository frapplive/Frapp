# Image and file upload resilience

> Part of [Network resilience](README.md).

## Upload Flow

```
[User selects file]
       │
       ▼
[Request signed URL from API]  ← web retries a transient failure 2x
       │
       ▼
[Upload file to Supabase Storage via signed URL]
       │ ← show progress bar (XHR progress event)
       │ ← timeout: 60s plus 1s per 32 KB, on every web upload
       │
       ▼
[Confirm upload with API (send metadata)]  ← web retries a transient failure 2x
       │
       ▼
[Success: show uploaded file/image]
```

## Progress Indicator

For file uploads, show a progress bar with percentage:

```typescript
const xhr = new XMLHttpRequest();
xhr.upload.onprogress = (e) => {
  if (e.lengthComputable) {
    setProgress(Math.round((e.loaded / e.total) * 100));
  }
};
```

## Upload Failure Recovery

| Failure Point | Recovery |
|---------------|----------|
| Signed URL request fails | A definitive refusal (a 4xx other than the intermediary statuses 408, 499 and 460: no posting rights, a file the API rejects, the throttler's 429) is not retried, because a retry gets the same answer ([API retry § Writes](api-retry.md#writes), #2199, #3100). Any other failure: web retries 2x, mobile doesn't retry. In chat, the toast shows the server's reason for a refusal, or asks the member to retry in a moment for a 429; that copy lives with each client's chat upload flow (`uploadFailureDescription` in `apps/web/components/chat/composer.tsx`, `UPLOAD_FAILED` in `apps/mobile/lib/chat/attachment-upload.ts`). Web's other uploads (documents, backwork, service proof, avatar) toast the body's message as-is, which for a 429 is still the throttler's framework text (#3142). |
| Upload to Storage fails (network) | Show "Upload interrupted. [Retry]". Do NOT re-request signed URL (reuse). |
| Upload to Storage fails (timeout) | Every web PUT to a signed upload URL goes through `putSignedUpload` (`packages/hooks/src/put-signed-upload.ts`), which aborts it after 60s plus 1s per 32 KB (`signedUploadTimeoutMs`) and fails with "This upload stopped responding. Check your connection, then try again." (`SignedUploadTimeoutError`, worded by `errorCopy`, and offered Try again by `canTryAgain`). That covers chat attachments, Documents uploads and the folder import, backwork (single and bulk), service proof, task photos, profile photos, the chapter logo and chat background, and the Discord archive import (#5402). `fetch` reports no upload progress, so this caps the whole PUT and is sized for about 0.25 Mbps. Backwork bulk upload also bounds flattening a document, at a minute plus 20s a page, and gives each document an overall limit (`stallAfterMs` in `apps/web/lib/bulk-upload/queue.ts`), so a step with no limit of its own (a pdf.js render that never returns) fails the same way instead of reading "Uploading" until the tab closes. The sign-in check in front of every upload is bounded too: a session read gives up after 15s (`readSession`, `apps/web/lib/auth/request-token.ts`), and each request to Supabase Auth, the sign-in refresh included, after 15s (`withAuthRequestTimeout`, `apps/web/lib/supabase/auth-fetch.ts`), so a refresh the network never answered fails as a dropped connection and a later Retry goes through without a reload. |
| Confirm metadata fails | File is in storage but not tracked. Web retries a transient failure 2x; a refusal isn't retried. On persistent failure: "File uploaded but not saved. [Retry]" |

## Chunked Upload (Future Enhancement)

For files > 5MB, consider chunked upload for resumability. Not in v1 scope, but the signed URL flow supports it.

---
