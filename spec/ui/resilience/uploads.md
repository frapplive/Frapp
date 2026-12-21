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
       │ ← timeout: 60s plus 1s per 32 KB, on every web PUT to a signed URL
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
| Signed URL request fails | A definitive refusal (a 4xx other than the intermediary statuses 408, 499 and 460: no posting rights, a file the API rejects, the throttler's 429) is not retried, because a retry gets the same answer ([API retry § Writes](api-retry.md#writes), #2199, #3100). Any other failure: web retries 2x, mobile doesn't retry. In chat, on both apps, the photo or file stays in the box with a retry mark and one error toast says how many didn't upload, with the server's reason for a refusal or the rate-limit line for a 429, and Try again unless every one was refused for good (`failureReason` and `uploadsFailure` in `packages/hooks/src/action-failure.ts`, #8544). Web's other uploads (documents, backwork, service proof, avatar) toast the body's message as-is, which for a 429 is still the throttler's framework text (#3142). |
| Upload to Storage fails (network) | Show "Upload interrupted. [Retry]". Do NOT re-request signed URL (reuse). |
| Upload to Storage fails (timeout) | Every web PUT to a signed upload URL goes through `putSignedUpload` (`packages/hooks/src/put-signed-upload.ts`), which aborts it after 60s plus 1s per 32 KB (`signedUploadTimeoutMs`) and fails with "This upload stopped responding. Check your connection, then try again." (`SignedUploadTimeoutError`, worded by `errorCopy` and offered Try again by `canTryAgain`). Surfaces that run several uploads at once share the link, so each upload's allowance for its bytes is multiplied by how many run together: the Documents folder import (6) and the Discord archive import (4). That covers chat attachments and photo album uploads, Documents uploads and the folder import, an uploaded minutes file, backwork (single and bulk), service proof, task photos, profile photos, the chapter logo and chat background, and the Discord archive import (#5402). `fetch` reports no upload progress, so this caps the whole PUT and is sized for about 0.25 Mbps; an idle timeout read from progress is #7140. A meeting recording goes up resumably in pieces (`uploadResumable`, `packages/hooks/src/resumable-upload.ts`), not through a signed PUT, and has no timeout. Backwork bulk upload also bounds flattening a document, at a minute plus 20s a page, and gives each document an overall limit (`stallAfterMs` in `apps/web/lib/bulk-upload/queue.ts`), so a step with no limit of its own (a pdf.js render that never returns) fails the same way instead of reading "Uploading" until the tab closes. The sign-in check in front of every upload is bounded too ([API retry § Per-Endpoint Timeout Configuration](api-retry.md#per-endpoint-timeout-configuration)): a session read gives up after 15s, and the sign-in refresh after 15s, so a refresh the network never answered fails as a dropped connection instead of holding every later Retry until a reload. |
| Confirm metadata fails | File is in storage but not tracked. Web retries a transient failure 2x; a refusal isn't retried. On persistent failure: "File uploaded but not saved. [Retry]" |

## Chunked Upload (Future Enhancement)

For files > 5MB, consider chunked upload for resumability. Not in v1 scope, but the signed URL flow supports it.

---
