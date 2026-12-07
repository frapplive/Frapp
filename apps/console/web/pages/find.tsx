import { useQuery } from "@tanstack/react-query";
import { useEffect, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { Chip } from "../kit/chip.js";
import { Icon } from "../kit/icon.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { queryOf } from "../query.js";
import { findHref, findKind, findRead, type FindData, type FindKind } from "../routes.js";

const KINDS: readonly { kind: FindKind; label: string }[] = [
  { kind: "all", label: "All" },
  { kind: "issues", label: "Issues" },
  { kind: "pulls", label: "Pull requests" },
];

/**
 * Find: issues and pull requests by a word of their title or by number, read
 * from the console's own copy of GitHub (`/find.json`). The question and the
 * kind are the address, so Back returns to the search before. A row's state
 * word and symbol come from the server.
 */
export function FindPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const text = (search.get("q") ?? "").trim();
  const kind = findKind(search.get("kind"));
  // The table's own read for this address (routes.ts), so the page, its loader and a link's load-ahead share one cache entry.
  const { data, isError } = useQuery(queryOf<FindData>(findRead(search)));
  useEffect(() => {
    document.title = `${text ? `${text} · ` : ""}Find · Frapp Console`;
  }, [text]);

  const ask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void navigate(findHref(String(new FormData(event.currentTarget).get("q") ?? ""), kind));
  };
  const results = data?.results ?? [];

  return (
    <>
      <PageHeader title="Find" />
      <div className="col">
        {/* Keyed by the question: Back to an earlier search shows that search in the box. */}
        <form key={text} className="fld big" role="search" onSubmit={ask}>
          <Icon name="find" />
          <input name="q" type="search" defaultValue={text} placeholder="Find an issue or a pull request" aria-label="Find" autoComplete="off" autoFocus />
        </form>
        {text ? (
          <div className="chips" role="group" aria-label="Show">
            {KINDS.map((one) => (
              <Chip key={one.kind} to={findHref(text, one.kind)} on={one.kind === kind}>
                {one.label}
              </Chip>
            ))}
          </div>
        ) : null}
        <Section title="Found">
          {results.map((result) => (
            <Row
              key={result.href}
              to={result.href}
              mark={<StatusMark symbol={result.symbol} word={result.word} />}
              title={result.title}
              detail={
                <>
                  <span className="mono">#{result.number}</span> · {result.word} · {result.pull ? "Pull request" : "Issue"}
                </>
              }
            />
          ))}
        </Section>
        {isError ? (
          <p className="note" role="alert">
            The console did not answer. Search again.
          </p>
        ) : text && data && results.length === 0 ? (
          <p className="note" role="status">
            Nothing matches “{text}”.
          </p>
        ) : null}
      </div>
    </>
  );
}
