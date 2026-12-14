import type { Metadata } from "next";
import { WorkoutDetailView } from "@/components/detail/workouts/workout-detail-view";

export const metadata: Metadata = { title: "Tréning" };

export default async function WorkoutPage({ params }: PageProps<"/treningy/[id]">) {
  const { id } = await params;
  return <WorkoutDetailView id={decodeURIComponent(id)} />;
}
