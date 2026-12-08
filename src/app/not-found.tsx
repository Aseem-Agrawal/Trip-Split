import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Compass, MapPinOff } from "lucide-react";
import { Brand } from "@/components/ui";
import SplitFlapText from "@/components/SplitFlapText";

export const metadata: Metadata = {
  title: "404 — Off the Map | TripSplit",
  description: "That stop isn’t on our itinerary.",
};

export default function NotFound() {
  return (
    <main className="landing-page poster-page error-page-shell">
      <header className="poster-navbar">
        <Brand className="poster-brand" />
        <nav aria-label="Main navigation" className="poster-nav-actions">
          <Link className="poster-nav-link" href="/demo">DEMO TRIP</Link>
          <Link className="poster-nav-dashboard" href="/">HOME</Link>
        </nav>
      </header>

      <section aria-labelledby="not-found-title" className="error-ticket-wrap">
        <article className="error-ticket-card">
          <span aria-hidden="true" className="trip-ticket-notch ticket-notch-left" />
          <span aria-hidden="true" className="trip-ticket-notch ticket-notch-right" />

          <div className="error-ticket-header">
            <span className="error-ticket-kicker">
              <MapPinOff aria-hidden="true" size={14} /> STATION NOT FOUND // 404
            </span>
            <span className="error-ticket-stamp">VOID TICKET</span>
          </div>

          <div className="error-ticket-flap">
            <SplitFlapText tone="gold" value="OFF THE MAP" />
          </div>

          <h1 id="not-found-title">This stop isn&apos;t on our timetable.</h1>
          <p className="error-ticket-copy">
            The route or page you requested doesn&apos;t exist, may have been deleted, or the link has a typo.
          </p>

          <div className="error-ticket-actions">
            <Link className="poster-button poster-button-primary" href="/">
              <ArrowLeft aria-hidden="true" size={15} /> RETURN HOME
            </Link>
            <Link className="poster-button poster-button-secondary" href="/demo">
              <Compass aria-hidden="true" size={15} /> EXPLORE DEMO TRIP
            </Link>
          </div>
        </article>
      </section>
    </main>
  );
}
