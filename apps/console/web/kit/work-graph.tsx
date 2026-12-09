import type { WorkGraph as Graph } from "../routes.js";
import { Link } from "../link.js";
import { WorkIcon } from "./track.js";
import { useWidth } from "./use-width.js";

/** A node's height and the room between nodes, in real pixels. */
export const NODE_HEIGHT = 44;
const ROW_GAP = 14;
const COLUMN_GAP = 56;
/** A node is never narrower than this: past it the graph scrolls sideways inside its own box. */
export const NODE_MIN = 168;
const NODE_MAX = 260;

/** Each node's column: the longest path of waits that leads to it, so everything a node waits on is to its left. A loop is cut where it closes. */
export function layersOf(graph: Graph): Map<string, number> {
  const into = new Map<string, string[]>();
  for (const edge of graph.edges) into.set(edge.to, [...(into.get(edge.to) ?? []), edge.from]);
  const layer = new Map<string, number>();
  const visiting = new Set<string>();
  const of = (key: string): number => {
    const known = layer.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) return 0;
    visiting.add(key);
    const from = into.get(key) ?? [];
    const at = from.length ? Math.max(...from.map((one) => of(one) + 1)) : 0;
    visiting.delete(key);
    layer.set(key, at);
    return at;
  };
  for (const node of graph.nodes) of(node.key);
  return layer;
}

/** Where each node is drawn, in pixels, for a box `width` wide: columns by layer, rows in the order the server gave. */
export function placed(graph: Graph, width: number) {
  const layer = layersOf(graph);
  const columns = Math.max(1, ...graph.nodes.map((node) => (layer.get(node.key) ?? 0) + 1));
  const node = Math.max(NODE_MIN, Math.min(NODE_MAX, Math.floor((width - COLUMN_GAP * (columns - 1)) / columns)));
  const rows = new Map<number, number>();
  const at = new Map<string, { x: number; y: number }>();
  for (const one of graph.nodes) {
    const column = layer.get(one.key) ?? 0;
    const row = rows.get(column) ?? 0;
    rows.set(column, row + 1);
    at.set(one.key, { x: column * (node + COLUMN_GAP), y: row * (NODE_HEIGHT + ROW_GAP) });
  }
  const tallest = Math.max(1, ...rows.values());
  return { at, node, width: columns * node + (columns - 1) * COLUMN_GAP, height: tallest * NODE_HEIGHT + (tallest - 1) * ROW_GAP };
}

/**
 * The open work and what it waits on, left to right (#7420). It is drawn at its real pixel size from the width of its
 * box (`useWidth`, never a scaled viewBox: lesson 96), so its words are the page's size on any screen; when it is wider
 * than its box it scrolls sideways inside it, and the page never does. An edge is solid once its source merged, dashed
 * while that is still open. Each node opens its row's page.
 */
export function WorkGraphView({ graph, hrefOf }: { graph: Graph; hrefOf: (key: string) => string | null }) {
  const [box, width] = useWidth<HTMLDivElement>();
  if (!graph.nodes.length) return null;
  const drawn = placed(graph, width);
  return (
    <div className="wg" ref={box}>
      {/* Sized by its attributes, never a style: the console's content security policy drops inline styles. */}
      <svg className="wge" width={drawn.width} height={drawn.height}>
        <g aria-hidden="true">
          {graph.edges.map((edge) => {
            const from = drawn.at.get(edge.from);
            const to = drawn.at.get(edge.to);
            if (!from || !to) return null;
            const x1 = from.x + drawn.node;
            const y1 = from.y + NODE_HEIGHT / 2;
            const x2 = to.x;
            const y2 = to.y + NODE_HEIGHT / 2;
            const bend = Math.max(16, (x2 - x1) / 2);
            return <path key={`${edge.from}>${edge.to}`} className={edge.solid ? "solid" : "open"} d={`M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`} />;
          })}
        </g>
        <g role="list" aria-label="Work and what it waits on">
          {graph.nodes.map((node) => {
            const at = drawn.at.get(node.key);
            if (!at) return null;
            const waits = graph.edges.filter((edge) => edge.to === node.key).map((edge) => graph.nodes.find((one) => one.key === edge.from));
            const said = waits.length ? `${node.title}, waits on ${waits.map((one) => (one?.number !== null && one ? `#${one.number}` : "a start")).join(", ")}` : node.title;
            const href = hrefOf(node.key);
            const inner = (
              <>
                <WorkIcon symbol={node.symbol} word={node.word} />
                {node.number !== null ? <span className="mono mu">#{node.number}</span> : null}
                <span className="el">{node.title}</span>
              </>
            );
            return (
              // Each node is HTML inside the drawing, placed by the drawing's own attributes.
              <foreignObject key={node.key} role="listitem" x={at.x} y={at.y} width={drawn.node} height={NODE_HEIGHT}>
                {href ? (
                  <Link to={href} className="wgl" aria-label={said} title={said}>
                    {inner}
                  </Link>
                ) : (
                  <span className="wgl" aria-label={said} title={said}>
                    {inner}
                  </span>
                )}
              </foreignObject>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
