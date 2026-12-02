/**
 * Frapp's colour wash: the field of colour at the top of the window, behind
 * the glass chrome, fading out downwards. Only this primitive draws it, and
 * only the Window mounts it. Decoration, so it is hidden from a screen reader
 * and never takes a click.
 *
 * The boards place three blurred blobs over a base gradient at fixed pixels
 * in a 1440 window; here each is a share of the window's width, so the wash
 * keeps its shape as the window grows.
 */
export function Wash() {
  return (
    <div
      aria-hidden="true"
      className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-0 fr:z-wash fr:h-wash fr:overflow-hidden fr:bg-wash fr:mask-b-from-10% fr:mask-b-to-100%"
    >
      <i className="fr:absolute fr:-top-4/5 fr:-left-1/6 fr:aspect-square fr:w-1/2 fr:rounded-full fr:bg-wash-1 fr:opacity-wash-1 fr:blur-wash" />
      <i className="fr:absolute fr:-top-3/4 fr:left-1/3 fr:aspect-square fr:w-1/3 fr:rounded-full fr:bg-wash-2 fr:opacity-wash-2 fr:blur-wash" />
      <i className="fr:absolute fr:-top-2/3 fr:-right-1/6 fr:aspect-square fr:w-2/5 fr:rounded-full fr:bg-wash-3 fr:opacity-wash-3 fr:blur-wash" />
    </div>
  );
}
