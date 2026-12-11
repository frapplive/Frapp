/**
 * Where a page's content will be while its read is on its way (#7665): a few quiet rows in the shape of a page's
 * groups, so the pane is never blank and never a spinner. Said to a screen reader as loading, once.
 */
export function Skeleton() {
  return (
    <div className="skel" role="status" aria-label="Loading">
      <i className="skh" />
      <div className="skg">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="skg">
        <i />
        <i />
      </div>
    </div>
  );
}
