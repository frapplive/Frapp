"use client";

import { useParams } from "next/navigation";
import { CodeScreen } from "@/frapp/council/check-in/code-screen";

/** The link on a council's slide (#8909): the code to scan, on the big screen. */
export default function Page() {
  const { key } = useParams<{ key: string }>();
  return <CodeScreen screenKey={key ?? ""} />;
}
