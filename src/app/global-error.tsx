"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("TripSplit global error:", error);
  }, [error]);

  const digest =
    typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          background: "#14151B",
          color: "#F4EFE6",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <title>TripSplit — Signal Lost</title>
        <main
          style={{
            position: "relative",
            width: "min(560px, 100%)",
            padding: "28px 24px 24px",
            border: "1.5px solid #2D324D",
            borderTop: "4px solid #E7363C",
            borderRadius: "3px",
            background: "#181A22",
            boxShadow: "6px 6px 0 #090A0F",
          }}
        >
          <p
            style={{
              margin: "0 0 12px",
              color: "#FCAB20",
              fontFamily: "monospace",
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.08em",
            }}
          >
            TRIPSPLIT // SYSTEM RECOVERY
          </p>
          <h1 style={{ margin: "0 0 10px", fontSize: "26px", lineHeight: 1.2 }}>
            Something went off the rails.
          </h1>
          <p style={{ margin: "0 0 18px", color: "#A3A09A", fontSize: "14px", lineHeight: 1.6 }}>
            An unexpected application error occurred. You can retry loading the page or return to the TripSplit home station.
          </p>
          {digest && (
            <p
              style={{
                margin: "0 0 18px",
                color: "#A3A09A",
                fontFamily: "monospace",
                fontSize: "11px",
              }}
            >
              REFERENCE: {digest}
            </p>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              onClick={() => retry()}
              style={{
                minHeight: "42px",
                padding: "0 16px",
                border: "1.5px solid #090A0F",
                borderRadius: "2px",
                background: "#F56438",
                boxShadow: "3px 3px 0 #090A0F",
                color: "#14151B",
                cursor: "pointer",
                fontFamily: "monospace",
                fontSize: "12px",
                fontWeight: 700,
              }}
              type="button"
            >
              TRY AGAIN
            </button>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                minHeight: "42px",
                alignItems: "center",
                padding: "0 16px",
                border: "1.5px solid #FCAB20",
                borderRadius: "2px",
                background: "#14151B",
                boxShadow: "3px 3px 0 #090A0F",
                color: "#FCAB20",
                fontFamily: "monospace",
                fontSize: "12px",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              RETURN HOME
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
