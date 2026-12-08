/** Said when a read failed: the page keeps what it had, and says so. */
export const Failed = ({ failed }: { failed: boolean }) =>
  failed ? (
    <p className="note bad" role="alert">
      The console did not answer. This page catches up by itself when it does.
    </p>
  ) : null;
