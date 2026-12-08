import { Suspense } from "react";
import TripPage from "@/components/trip-page";

export default function Page({ params }: PageProps<"/trip/[id]">) {
  return (
    <Suspense
      fallback={
        <main className="app-page">
          <div className="trip-shell">
            <div className="empty-panel loading-panel"><span className="loader" /> Loading trip…</div>
          </div>
        </main>
      }
    >
      {params.then(({ id }) => <TripPage tripId={id} />)}
    </Suspense>
  );
}
