import type { Metadata } from "next";
import { LeaguePage } from "@/components/league/league-page";

export const metadata: Metadata = { title: "Liga" };

export default function Page() {
  return <LeaguePage />;
}
