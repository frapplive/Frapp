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

/** The shapes of the keys and tokens this repository uses. Each begins where the secret begins. */
const KEY_SHAPES: readonly RegExp[] = [
  // GitHub
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bgithub_pat_\w{20,}/,
  // Anthropic, OpenAI
  /\bsk-[A-Za-z0-9_-]{20,}/,
  // Stripe
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/,
  /\bwhsec_[A-Za-z0-9]{10,}/,
  // Slack, AWS, Google
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}/,
  /\bAIza[\w-]{30,}/,
  // Infisical
  /\bst\.[A-Za-z0-9-]{8,}\.[A-Za-z0-9]{8,}\.[A-Za-z0-9]{8,}/,
  // Supabase, Sentry
  /\bsbp_[0-9a-f]{20,}/,
  /\bsb_secret_\w+/,
  /\bsntry[su]_[A-Za-z0-9+/=_-]{20,}/,
  // A private key, to its end when the end is there
  /-----BEGIN [A-Z ]*PRIVATE KEY(?:-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----|-----)?/,
  // A signed web token
  /\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]{8,})?/,
];

/**
 * `Bearer <value>`, in any case. A text is refused for a value of 20 characters
 * or more, so that "bearer authentication" can be written; the log blanks one
 * of 8 or more, since it loses nothing by it.
 */
const BEARER = /\bbearer\s+[\w.~+/=-]{20,}/i;
const BEARER_SHORT = /\bbearer\s+[\w.~+/=-]{8,}/gi;
/** A password in an address: `scheme://user:password@`. */
const URL_PASSWORD = /\b([a-z][a-z0-9+]*:\/\/[^\s/:@]+:)[^\s/@]+(@)/;
/** A value given to a name that says it is a secret. The value has a digit in it, so "TOKEN=<from Infisical>" passes. */
const GIVEN = /\b([a-z0-9_]*(?:key|token|secret|password|passwd)["']?\s*[=:]\s*["']?)(?=[a-z0-9_\-./+]*\d)[a-z0-9_\-./+]{12,}/i;
/**
 * A word of exactly 43 url-safe characters: the shape of the console's own
 * tokens and cookies (32 random bytes).
 */
const BARE_TOKEN = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/;
/** Such a word with capitals, small letters and digits in it, which a word a person wrote rarely has. */
const mixed = (word: string) => /[a-z]/.test(word) && /[A-Z]/.test(word) && /[0-9]/.test(word);

const all = (shape: RegExp) => new RegExp(shape.source, shape.flags.includes("g") ? shape.flags : `${shape.flags}g`);

/** True when a text holds something shaped like a secret. For what is refused before it is stored. */
export function holdsSecret(text: string): boolean {
  if (KEY_SHAPES.some((shape) => shape.test(text)) || BEARER.test(text) || URL_PASSWORD.test(text) || GIVEN.test(text)) return true;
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
  return left.replace(BEARER_SHORT, `Bearer ${put}`).replace(URL_PASSWORD_ALL, `$1${put}$2`).replace(GIVEN_ALL, `$1${put}`).replace(BARE_TOKEN_ALL, put);
}
