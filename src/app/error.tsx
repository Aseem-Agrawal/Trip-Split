"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Compass, RotateCcw } from "lucide-react";
import { Brand } from "@/components/ui";
import SplitFlapText from "@/components/SplitFlapText";
import { playMechanicalClick } from "@/lib/retroSfx";

function readDigest(error: unknown) {
  if (typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string") {
    return error.digest;
  }
  return null;
}

export default function AppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("TripSplit route error:", error);
  }, [error]);

  const digest = readDigest(error);

  return (
    <main className="landing-page poster-page error-page-shell">
      <header className="poster-navbar">
        <Brand className="poster-brand" />
        <nav aria-label="Main navigation" className="poster-nav-actions">
          <Link className="poster-nav-link" href="/demo">DEMO TRIP</Link>
          <Link className="poster-nav-dashboard" href="/">HOME</Link>
        </nav>
      </header>

      <section aria-labelledby="route-error-title" className="error-ticket-wrap">
        <article className="error-ticket-card error-ticket-card-alert">
          <span aria-hidden="true" className="trip-ticket-notch ticket-notch-left" />
          <span aria-hidden="true" className="trip-ticket-notch ticket-notch-right" />

          <div className="error-ticket-header">
            <span className="error-ticket-kicker">
              <AlertTriangle aria-hidden="true" size={14} /> SIGNAL INTERRUPTED // 500
            </span>
            <span className="error-ticket-stamp">DELAYED</span>
          </div>

          <div className="error-ticket-flap">
            <SplitFlapText tone="gold" value="SIGNAL LOST" />
          </div>

          <h1 id="route-error-title">Something went off the rails.</h1>
          <p className="error-ticket-copy">
            We hit an unexpected bump loading this view. Your trip data is safe — try reloading this section or head back to the main board.
          </p>
          {digest && (
            <p className="error-ticket-digest">REFERENCE CODE: {digest}</p>
          )}

          <div className="error-ticket-actions">
            <button
              className="poster-button poster-button-primary"
              onClick={() => {
                playMechanicalClick();
                retry();
              }}
              type="button"
            >
              <RotateCcw aria-hidden="true" size={15} /> TRY AGAIN
            </button>
            <Link className="poster-button poster-button-secondary" href="/">
              <ArrowLeft aria-hidden="true" size={15} /> RETURN HOME
            </Link>
            <Link className="poster-button poster-button-secondary" href="/demo">
              <Compass aria-hidden="true" size={15} /> DEMO TRIP
            </Link>
          </div>
        </article>
      </section>
    </main>
  );
}
