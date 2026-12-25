import { SiteShell } from "./site-shell";

/**
 * A page that is mostly words: the legal pages, Support and What's new. Same
 * nav and footer as the rest of the site, and a single readable column. It
 * ends on the footer alone unless it says otherwise, because a policy is not
 * the place to ask for a sign-up.
 */
export function ProsePage({
  title,
  lead,
  children,
  ending = "footer",
}: {
  title: string;
  /** One line under the title, such as when a policy was last updated. */
  lead?: React.ReactNode;
  children: React.ReactNode;
  ending?: "closing" | "footer";
}) {
  return (
    <SiteShell ending={ending}>
      <article className="wrap prose">
        <h1 className="d">{title}</h1>
        {lead ? <p className="prose-lead">{lead}</p> : null}
        <div className="prose-body">{children}</div>
      </article>
    </SiteShell>
  );
}
