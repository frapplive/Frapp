// A migration's executable SQL: comments gone, whitespace collapsed (#2751).
//
// Two callers: scripts/check-migration-safety.mjs, which hashes it to tell an
// edit to an applied migration from a comment fix, and
// classify-migration-risk.mjs, which reads it for statements that remove data
// (#7639). It lives here, under scripts/ci, because the deploy job runs
// classify-migration-risk.mjs from its trusted copy of scripts/ci, which holds
// nothing outside this directory.

/** A dollar-quote tag, `$$` or `$name$`, matched at `lastIndex`. */
const DOLLAR_TAG = /\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/y;
/** Characters an unquoted identifier or number continues with (`$` included, as Postgres allows). */
const WORD_CHAR = /[A-Za-z0-9_$]/;

/**
 * `text` with SQL comments removed and whitespace outside literals collapsed
 * to single spaces.
 *
 * Kept exactly as written: string literals (`'…'` with `''` escapes, and
 * `E'…'` with backslash escapes), quoted identifiers (`"…"`), and any
 * dollar-quoted string that is data (`comment … is $$…$$`, a `format($p$…$p$)`
 * template). A dollar-quoted body that follows `as` or `do` is code, a
 * function or `do` block, so it is normalized the same way: a `--` comment in
 * a function body is still a comment. Its extent is fixed by the closing tag
 * alone, as Postgres's lexer fixes it, before anything inside is read. Block
 * comments nest, as in Postgres.
 */
export function executableSql(text) {
  let out = "";
  let space = false;
  let word = "";
  let wordEnd = -1;
  const emit = (s) => {
    if (space && out) out += " ";
    space = false;
    out += s;
  };
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    if (/\s/.test(c)) {
      space = true;
      i += 1;
    } else if (c === "-" && next === "-") {
      while (i < n && text[i] !== "\n") i += 1;
      space = true;
    } else if (c === "/" && next === "*") {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (text[i] === "/" && text[i + 1] === "*") {
          depth += 1;
          i += 2;
        } else if (text[i] === "*" && text[i + 1] === "/") {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      space = true;
    } else if (c === "'" || c === '"') {
      const backslashes = c === "'" && word === "e" && wordEnd === i;
      let j = i + 1;
      while (j < n) {
        if (backslashes && text[j] === "\\") j += 2;
        else if (text[j] === c && text[j + 1] === c) j += 2;
        else if (text[j] === c) break;
        else j += 1;
      }
      emit(text.slice(i, j + 1));
      i = j + 1;
      word = "";
    } else if (/[A-Za-z0-9_]/.test(c)) {
      let j = i + 1;
      while (j < n && WORD_CHAR.test(text[j])) j += 1;
      emit(text.slice(i, j));
      word = text.slice(i, j).toLowerCase();
      wordEnd = j;
      i = j;
    } else {
      DOLLAR_TAG.lastIndex = i;
      const tag = c === "$" ? DOLLAR_TAG.exec(text)?.[0] : undefined;
      const close = tag ? text.indexOf(tag, i + tag.length) : -1;
      if (tag && close !== -1) {
        const body = text.slice(i + tag.length, close);
        emit(word === "as" || word === "do" ? `${tag}${executableSql(body)}${tag}` : text.slice(i, close + tag.length));
        i = close + tag.length;
      } else if (tag) {
        // Unterminated: Postgres would reject the file. Keep the rest as written.
        emit(text.slice(i));
        i = n;
      } else {
        emit(c);
        i += 1;
      }
      word = "";
    }
  }
  return out;
}

/**
 * `text`'s top-level statements, comments gone and whitespace collapsed as
 * `executableSql` leaves them, split on the semicolons Postgres would split on:
 * never one inside a string literal (`''` and, in `E'…'`, backslash escapes),
 * a quoted identifier, or a dollar-quoted body (`$$`, `$tag$`, `$tag1$`).
 * Empty statements are dropped. The lexer is the one `executableSql` uses, so
 * the two never disagree about where a literal ends (#7639).
 */
export function sqlStatements(text) {
  const sql = executableSql(text);
  const statements = [];
  let start = 0;
  let word = "";
  let wordEnd = -1;
  let i = 0;
  const n = sql.length;
  const cut = (end) => {
    const statement = sql.slice(start, end).trim();
    if (statement) statements.push(statement);
  };
  while (i < n) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      const backslashes = c === "'" && word === "e" && wordEnd === i;
      let j = i + 1;
      while (j < n) {
        if (backslashes && sql[j] === "\\") j += 2;
        else if (sql[j] === c && sql[j + 1] === c) j += 2;
        else if (sql[j] === c) break;
        else j += 1;
      }
      i = j + 1;
      word = "";
    } else if (/[A-Za-z0-9_]/.test(c)) {
      let j = i + 1;
      while (j < n && WORD_CHAR.test(sql[j])) j += 1;
      word = sql.slice(i, j).toLowerCase();
      wordEnd = j;
      i = j;
    } else if (c === "$") {
      DOLLAR_TAG.lastIndex = i;
      const tag = DOLLAR_TAG.exec(sql)?.[0];
      const close = tag ? sql.indexOf(tag, i + tag.length) : -1;
      i = tag && close !== -1 ? close + tag.length : i + 1;
      word = "";
    } else {
      if (c === ";") {
        cut(i);
        start = i + 1;
      }
      i += 1;
      word = "";
    }
  }
  cut(n);
  return statements;
}

/** A dollar-quote tag at the start of `text` (`$$`, `$tag$`, `$tag1$`), or null. */
export function dollarTagAt(text, at = 0) {
  DOLLAR_TAG.lastIndex = at;
  return DOLLAR_TAG.exec(text)?.[0] ?? null;
}
