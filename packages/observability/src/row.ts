/**
 * One thing that happened, in the one shape its writers and its readers share.
 * Never typed text, a name, an email, an address or a record's id, save a
 * chapter's public name on its own `state` row
 * (`spec/behavior/observability.md` § Records).
 */
export interface Row {
  id: string;
  /** When it ended; only the day, for a feature whose rows name nobody. */
  at: string;
  /** Every night, `state` is how a chapter stands and `forget` is a deleted account. */
  kind: "request" | "job" | "fact" | "state" | "forget";
  /** `POST /v1/tasks/{id}`, the job's own name, or the fact's. */
  name: string;
  outcome?: "ok" | "refused" | "failed" | "abandoned";
  /** The refusal's code, or where something went wrong although it answered. */
  code?: string;
  ms?: number;
  person?: string;
  chapter?: string;
  app?: string;
  platform?: string;
  version?: string;
  api_commit?: string;
  request_id?: string;
  sentry_id?: string;
  /** One JSON object. A request's or a job's holds its facts by name. */
  facts?: string;
}
