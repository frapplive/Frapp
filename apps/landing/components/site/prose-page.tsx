import { SiteShell } from "./site-shell";

/**
 * A page that is mostly words: the legal pages, Support and What's new. Same
 * nav and footer as the rest of the site, a single readable column, and no
 * closing band (a policy is not the place to ask for a sign-up).
 */
export function ProsePage({
  title,
  lead,
  children,
}: {
  title: string;
  /** One line under the title, such as when a policy was last updated. */
  lead?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <SiteShell ending="footer">
      <article className="wrap prose">
        <h1 className="d">{title}</h1>
        {lead ? <p className="prose-lead">{lead}</p> : null}
        <div className="prose-body">{children}</div>
      </article>
    </SiteShell>
  );
}
