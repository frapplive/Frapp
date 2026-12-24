/**
 * One thing that happened, in the one shape its writers and its readers share.
 * Never typed text, a name, an email, an address or a record's id
 * (`spec/behavior/observability.md` § Records).
 */
export interface Row {
  id: string;
  /** When it ended; only the day, for a feature whose rows name nobody. */
  at: string;
  kind: "request" | "job" | "fact";
  /** `POST /v1/tasks/{id}`, the job's handler, or the fact's own name. */
  name: string;
  outcome?: "ok" | "refused" | "failed" | "abandoned";
  /** The refusal's code, or where work was lost although it answered. */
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
