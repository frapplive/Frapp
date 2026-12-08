import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useSearchParams } from "react-router";

import { Chip } from "../kit/chip.js";
import { Icon } from "../kit/icon.js";
import { Menu } from "../kit/menu.js";
import { Row } from "../kit/row.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { findHref, issuesRead, type IssueRowData, type IssuesData, type IssueSectionData } from "../routes.js";

/** One issue: a link across the whole row, to its page. A column narrow screens drop carries its own class. */
function IssueRow({ row }: { row: IssueRowData }) {
  return (
    <Link to={row.href} className="ivr">
      <StatusMark symbol={row.symbol} word={row.word} />
      <span className="mono mu">#{row.number}</span>
      <span className="ivt">
        <span className="tt el">{row.title}</span>
        {row.chips.map((chip) => (
          <span key={chip.words} className={`chip${chip.bad ? " bad" : ""}`}>
            {chip.words}
          </span>
        ))}
      </span>
      <span className={`el x-epic${row.epic.none ? " fa" : " mu"}`}>{row.epic.words}</span>
      <span className={`el x-on${row.on.none ? " fa" : ""}`}>{row.on.words}</span>
      <span className={`x-pr${row.pull.none ? " fa" : " mono"}`}>{row.pull.words}</span>
      <span className="el x-ask">{row.askedBy}</span>
      <span className="fa x-when">{row.changed}</span>
    </Link>
  );
}

/** One section: its word and count, "Show all" when it is cut short, then its rows, or its heading alone when it is held back. */
function IssueSection({ section }: { section: IssueSectionData }) {
  return (
    <section className="st" aria-label={section.word}>
      <h2 className="sec">
        {section.word} <span className="n">{section.total}</span>
        {section.more ? (
          section.more.href ? (
            <Link to={section.more.href} className="tail">
              {section.more.words}
            </Link>
          ) : (
            <span className="fa sm tail">{section.more.words}</span>
          )
        ) : null}
      </h2>
      {section.headOnly ? null : (
        <div className="grp">{section.rows.length ? section.rows.map((row) => <IssueRow key={row.number} row={row} />) : <Row title={section.empty} />}</div>
      )}
    </section>
  );
}

/** The filter menu: every choice a chip whose address adds it, or takes it off when it is in force. */
function FilterPanel({ data, id }: { data: IssuesData; id: string }) {
  return (
    <div className="ivf" id={id} role="group" aria-label={data.words.filterGroup}>
      {data.menu.map((group) => (
        <div className="fg" key={group.title}>
          <div className="lb">{group.title}</div>
          <div className="chips">
            {group.choices.map((choice) => (
              <Chip key={choice.href} to={choice.href} on={choice.on}>
                {choice.label}
              </Chip>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The buttons All issues adds to the Roadmap's top row: New issue (greyed, with its reason, when the console cannot file), Search issues and Filter. */
export function IssuesButtons({ filtering, onFilter, panel }: { filtering: boolean; onFilter: () => void; panel: string }) {
  const [search] = useSearchParams();
  const { data } = useQuery(queryOf<IssuesData>(issuesRead(search)));
  if (!data) return null;
  return (
    <span className="ivb">
      {data.file.can ? (
        <Link to={data.file.href} className="btn gh">
          {data.words.newIssue}
        </Link>
      ) : (
        <span className="btn gh off" aria-disabled="true" title={data.file.why}>
          {data.words.newIssue}
        </span>
      )}
      <Link to={findHref("", "issues")} className="ib" aria-label={data.words.search} title={data.words.search}>
        <Icon name="find" />
      </Link>
      {data.copied ? (
        <button type="button" className={`btn gh${filtering ? " on" : ""}`} aria-expanded={filtering} aria-controls={panel} onClick={onFilter}>
          {data.words.filter}
        </button>
      ) : null}
      {/* Filing on GitHub, for when the console cannot, and the whole tracker there: the old list's "..." menu. */}
      <Menu
        label={data.words.more}
        items={data.github.map((one) => ({ label: one.label, onPress: () => void window.open(one.href, "_blank", "noopener,noreferrer") }))}
      />
    </span>
  );
}

/** Whether the filter menu is open, and the id its button names: shared by the top row's button and the panel under it. */
export function useFilterPanel() {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { open, toggle: () => setOpen((was) => !was), id };
}

/**
 * All issues (#7181): the Roadmap's fourth tab, the list that was Issues' own page. By hand and Triage as views with
 * their numbers, the filters in force as chips that take themselves off, then In review, In progress, Backlog, Triage
 * and Parked with their counts and "Show all". Every row opens the issue's page. Every word comes from the server.
 */
export function IssuesTab({ filterOpen, filterId }: { filterOpen: boolean; filterId: string }) {
  const [search] = useSearchParams();
  const { data, isError } = useQuery(queryOf<IssuesData>(issuesRead(search)));
  if (isError) {
    return (
      <p className="note" role="alert">
        The console did not answer. Open the page again.
      </p>
    );
  }
  if (!data) return null;
  if (!data.copied) {
    return (
      <p className="note">
        {data.notCopied} <Link to="/health">Open Health</Link>
      </p>
    );
  }
  return (
    <>
      {filterOpen ? <FilterPanel data={data} id={filterId} /> : null}
      <nav className="ivv" aria-label="Issue views">
        {data.views.map((view) => (
          <Chip key={view.key} to={view.href} on={view.on}>
            {view.word} <span className="n">{view.count}</span>
          </Chip>
        ))}
        <span className="fx" />
        <span className="fa sm">{data.copiedAt}</span>
      </nav>
      {data.chips.length || data.allSections ? (
        <div className="ivc">
          {data.chips.map((chip) => (
            <Link key={chip.href} to={chip.href} className="chip on" aria-label={`${data.words.remove} ${chip.label}`}>
              {chip.label}
              <span aria-hidden="true">×</span>
            </Link>
          ))}
          <span className="fx" />
          {data.clear ? <Link to={data.clear}>{data.words.clear}</Link> : null}
          {data.allSections ? <Link to={data.allSections}>{data.words.allSections}</Link> : null}
        </div>
      ) : null}
      <div className="ivl">
        <div className="ivr ivh" aria-hidden="true">
          <span />
          <span />
          <span>{data.columns.issue}</span>
          <span className="x-epic">{data.columns.epic}</span>
          <span className="x-on">{data.columns.on}</span>
          <span className="x-pr">{data.columns.pull}</span>
          <span className="x-ask">{data.columns.asked}</span>
          <span className="x-when">{data.columns.changed}</span>
        </div>
        {data.byHand ? <IssueSection section={data.byHand} /> : null}
        {data.sections.map((section) => (
          <IssueSection key={section.key} section={section} />
        ))}
      </div>
    </>
  );
}
