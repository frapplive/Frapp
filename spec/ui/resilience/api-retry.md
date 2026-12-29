# API retry rules

Which failed requests the apps send again, and how long a request may run.
The counts and waits are in the code and its tests: `isRetryableFailure` and `REQUEST_TIMEOUT_MS` in `packages/api-sdk/src/`, and each app's query client.
The old text is in Git history at `d12b766`.

## Reads

- One predicate, `isRetryableFailure`, decides what is worth sending again, for both apps and for reads and writes. Never write a second one.
- It relies on honest statuses. A guard that couldn't finish its lookup must answer 503, never 401 or 403, or the app treats a passing fault as a refusal and gives up.
- The throttler's 429 is not retried, reads included, because every try inside the block is refused again. Search is the exception: it waits the block out and asks once more, and says so meanwhile, because nobody types a search again to find out whether it works now.

### Server busy

- Cloud Run answers 429 itself when every copy of the API is full. Only its text tells it apart from the throttler's, so no API error may use the words `Rate exceeded.`
- A busy 429 is retried with a random part in each wait, because clients turned away together must not come back together. It says the server is busy, never that the member sent too much.
- Not checked: whether a browser ever sees this 429. Cloud Run answers before the API adds its CORS headers, so web may read it as a dropped connection.

## Writes

- A create with no idempotency key can be written twice, when the first try lands and only its answer is lost. This is accepted, because the other choice is to fail every write that a passing fault interrupts.
- A write whose repeat does harm needs its own protection. Give it an idempotency key, or set `retry: false`.
- A write that expects a state (a task's status, resolving a report) sets `retry: false`. If its first try landed, the retry is refused, and the member is told a finished write failed.
- On the phone a write doesn't retry by default. The exception is a repeat-safe stamp nobody waits for, because a retry waits for the connection and holds up whatever waits on it.
- By default no write waits out the throttler's 429. The exceptions (`waitOutRateLimit`) are chat, Documents folder import and Backwork uploads, because a person who picks many files at once uses the limit up by themselves, and a note typed while recording a meeting.

## Per-Endpoint Timeout Configuration

- Every request has a limit, because the phone's own network layer has none and a request with no answer would hang the screen.
- A request that runs out fails with no status, so it is retried and worded as a dropped connection.
- On web, only Auth's token endpoint is bounded among sign-in calls. The ones that send an email can wait on the mail provider, and a sign-out cut short would keep the session.
