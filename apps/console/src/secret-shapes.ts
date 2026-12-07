/**
 * What a secret looks like, in one place.
 *
 * Three parts of the console read words that people and agents wrote and
 * must not keep a credential in them: the playbook and the notes and
 * messages refuse a text that holds one (playbook.ts, agent-talk.ts), and
 * the call log blanks one out of what it records (call-log.ts). They used
 * to keep a list each, and the lists disagreed, so a key a lesson was
 * refused for was still kept by the log. Now all three read this one.
 *
 * These are shapes. A secret in a shape nobody listed gets through, so this
 * is a net for a slip and never a proof: the rule for a writer stays "say
 * where it lives, never its value".
 */

/**
 * The shapes of the keys and tokens this repository uses. Each begins where
 * the secret begins, and may follow anything but a letter or a digit: a key
 * pasted after "=", a quote, an underscore or at the start of a line is
 * caught, and "task-" is not taken for the start of an "sk-" key.
 */
const KEY_SHAPES: readonly RegExp[] = [
  // GitHub
  /(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{20,}/,
  /(?<![A-Za-z0-9])github_pat_\w{20,}/,
  // Anthropic, OpenAI
  /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{20,}/,
  // Stripe
  /(?<![A-Za-z0-9])(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/,
  /(?<![A-Za-z0-9])whsec_[A-Za-z0-9]{10,}/,
  // Slack, AWS, Google
  /(?<![A-Za-z0-9])xox[abprs]-[A-Za-z0-9-]{10,}/,
  /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}/,
  /(?<![A-Za-z0-9])AIza[\w-]{30,}/,
  // Infisical
  /(?<![A-Za-z0-9])st\.[A-Za-z0-9-]{8,}\.[A-Za-z0-9]{8,}\.[A-Za-z0-9]{8,}/,
  // Supabase, Sentry, PostHog
  /(?<![A-Za-z0-9])sbp_[0-9a-f]{20,}/,
  /(?<![A-Za-z0-9])sb_secret_[\w-]{10,}/,
  /(?<![A-Za-z0-9])sntry[su]_[A-Za-z0-9+/=_-]{20,}/,
  /(?<![A-Za-z0-9])phx_[A-Za-z0-9]{20,}/,
  // A private key or key block: to its end, or to the end of the text when it was cut short
  /-----BEGIN [A-Z ]*PRIVATE KEY[A-Z ]*-*(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY[A-Z ]*-----|[\s\S]*)/,
  // A signed web token
  /(?<![\w-])eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]{8,})?/,
];

/**
 * `Bearer <value>`, in any case. A writer is refused for a value of 20
 * characters or more that is not a name in capitals, so "bearer
 * authentication" and "Bearer INFISICAL_SERVICE_TOKEN" can be written. The
 * log blanks any value of 8 or more: it loses nothing by it.
 */
const BEARER = /\bbearer\s+([\w.~+/=-]{20,})/i;
const BEARER_SHORT = /\bbearer\s+[\w.~+/=-]{8,}/gi;
/**
 * A password in an address: `scheme://user:password@`. Each part is bounded,
 * so a long text of "a+a+a+" costs nothing. The local stack's own address
 * (127.0.0.1 or localhost) holds a password everyone has, and is left alone.
 */
const URL_PASSWORD = /(?<![a-z0-9+])([a-z][a-z0-9+]{1,19}:\/\/[^\s/:@]{1,128}:)[^\s/@]{1,256}(@)(?!127\.0\.0\.1|localhost)/;
/**
 * A value given to a name that says it is a secret: a name ending in token,
 * secret or password, or a compound one ending in key ("api_key", not the
 * word "key" alone, which a cache key or a sort key also is). A writer is
 * refused when `valueLike` takes what follows for a value, so
 * "TOKEN=<from Infisical>" and "secret: GITHUB_WEBHOOK_SECRET_V2" pass.
 */
const GIVEN = /\b([a-z0-9_]*(?:token|secret|password|passwd|[a-z0-9]_key|apikey)["']?\s*[=:]\s*["']?)([^\s"',;&<>]{12,})/i;
/** The name of a value, written in capitals as this repository names its secrets: "INFISICAL_SERVICE_TOKEN". */
const named = (word: string) => /^[A-Z][A-Z0-9_]*$/.test(word);
/** A value and not the name of one: it has a digit in it, and is not a name written in capitals. */
const valueLike = (word: string) => /\d/.test(word) && !named(word);
/**
 * A word of exactly 43 url-safe characters: the shape of the console's own
 * tokens and cookies (32 random bytes).
 */
const BARE_TOKEN = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/;
/** Such a word with capitals, small letters and digits in it, which a word a person wrote rarely has. */
const mixed = (word: string) => /[a-z]/.test(word) && /[A-Z]/.test(word) && /[0-9]/.test(word);

/** What is put where something shaped like a secret was, in everything the console keeps. */
export const NOT_RECORDED = "[not recorded]";

const all = (shape: RegExp) => new RegExp(shape.source, shape.flags.includes("g") ? shape.flags : `${shape.flags}g`);

/** True when a text holds something shaped like a secret. For what is refused before it is stored. */
export function holdsSecret(text: string): boolean {
  if (KEY_SHAPES.some((shape) => shape.test(text)) || URL_PASSWORD.test(text)) return true;
  if ([...text.matchAll(all(BEARER))].some((found) => !named(found[1] ?? ""))) return true;
  if ([...text.matchAll(all(GIVEN))].some((found) => valueLike(found[2] ?? ""))) return true;
  return (text.match(all(BARE_TOKEN)) ?? []).some(mixed);
}

const KEYS_ALL = KEY_SHAPES.map(all);
const URL_PASSWORD_ALL = all(URL_PASSWORD);
const GIVEN_ALL = all(GIVEN);
const BARE_TOKEN_ALL = all(BARE_TOKEN);

/**
 * A text with everything `holdsSecret` knows taken out, and `put` in its
 * place. For what is kept whatever it holds, which is the call log. It is
 * wider than `holdsSecret` in one way: every 43-character word goes, mixed
 * or not, since nothing is lost by blanking one.
 */
export function withoutSecretShapes(text: string, put: string): string {
  let left = text;
  for (const shape of KEYS_ALL) left = left.replace(shape, put);
  return left.replace(BEARER_SHORT, `Bearer ${put}`).replace(URL_PASSWORD_ALL, `$1${put}$2`).replace(GIVEN_ALL, (whole: string, name: string, value: string) => (valueLike(value) ? `${name}${put}` : whole)).replace(BARE_TOKEN_ALL, put);
}
