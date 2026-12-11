import { FrappLoading } from "@/frapp/shell/system-pages";

/**
 * A new-tree page on its way, while its code and its server work load
 * (3H, #7693; board P3HLoading): the shell stays, the page's header is
 * drawn at once and its body is the still shape of rows.
 */
export default function NewFrappLoading() {
  return <FrappLoading />;
}
