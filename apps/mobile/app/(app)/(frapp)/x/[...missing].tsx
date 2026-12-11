import { NotFoundScreen } from "@/frapp/shell/not-found-screen";

/**
 * Any address under `/x` with no screen of its own (3H, #7693). A catch-all
 * ranks below every named route, so it never stands in for a real screen.
 */
export default function NewFrappNotFound() {
  return <NotFoundScreen />;
}
