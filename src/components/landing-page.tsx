"use client";

import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Clock3, Compass, MapPin, Scale } from "lucide-react";
import { AlertMessage, Brand } from "@/components/ui";
import { TravelModeIcon } from "@/components/RetroIllustrations";
import SplitFlapText from "@/components/SplitFlapText";
import { getSupabaseBrowserClient, getSupabaseSetupMessage } from "@/lib/supabase";
import { playMechanicalClick, playSplitFlapCascade, playStationChime, playTypewriterClack } from "@/lib/retroSfx";
import type { TravelMode } from "@/lib/trip-types";

const featuredRoutes: { origin: string; destination: string; mode: TravelMode; label: string }[] = [
  { origin: "DELHI", destination: "UDAIPUR", mode: "train", label: "RAIL" },
  { origin: "MUMBAI", destination: "GOA", mode: "car", label: "ROAD" },
  { origin: "MANALI", destination: "LEH", mode: "bike", label: "TWO-WHEELER" },
];

export default function LandingPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; kind: "error" | "success" | "info" } | null>(null);
  const [activeRoute, setActiveRoute] = useState(0);
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setActiveRoute((current) => (current + 1) % featuredRoutes.length);
    }, 3500);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) return;
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) setIsSignedIn(Boolean(data.session));
    });
    const { data: subscription } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setIsSignedIn(Boolean(session));
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  function scrollToSignIn() {
    playMechanicalClick();
    const panel = document.getElementById("account-access");
    panel?.scrollIntoView({ behavior: "smooth", block: "start" });
    const emailInput = panel?.querySelector<HTMLInputElement>('input[name="email"]');
    emailInput?.focus({ preventScroll: true });
  }

  async function handleStartTripClick(event: MouseEvent<HTMLAnchorElement>) {
    if (isSignedIn) {
      playStationChime();
      return;
    }
    event.preventDefault();
    const client = getSupabaseBrowserClient();
    if (client) {
      try {
        const { data } = await client.auth.getSession();
        if (data.session) {
          setIsSignedIn(true);
          playStationChime();
          router.push("/dashboard");
          return;
        }
      } catch {
        // Fall through to sign-in panel if session check fails offline.
      }
    }
    scrollToSignIn();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const client = getSupabaseBrowserClient();
    if (!client) {
      setMessage({ text: getSupabaseSetupMessage(), kind: "error" });
      return;
    }

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    playTypewriterClack();
    setBusy(true);
    try {
      const result =
        mode === "signin"
          ? await client.auth.signInWithPassword({ email, password })
          : await client.auth.signUp({ email, password });

      if (result.error) {
        setMessage({ text: result.error.message, kind: "error" });
        return;
      }
      if (mode === "signup" && !result.data.session) {
        setMessage({
          text: "Check your inbox to confirm your email, then come back to sign in.",
          kind: "success",
        });
        return;
      }
      const inviteCode = new URLSearchParams(window.location.search).get("join");
      router.push(
        inviteCode
          ? `/dashboard?join=${encodeURIComponent(inviteCode)}`
          : "/dashboard",
      );
    } catch (caught) {
      setMessage({
        text: caught instanceof Error ? caught.message : "Could not reach authentication service. Try again.",
        kind: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  const route = featuredRoutes[activeRoute];

  return (
    <main className="landing-page poster-page">
      <header className="poster-navbar">
        <Brand className="poster-brand" />
        <nav aria-label="Main navigation" className="poster-nav-actions">
          <Link className="poster-nav-link" href="#account-access">SIGN IN</Link>
          <Link
            className="poster-nav-dashboard"
            href={isSignedIn ? "/dashboard" : "#account-access"}
            onClick={(event) => void handleStartTripClick(event)}
          >
            DASHBOARD
          </Link>
        </nav>
      </header>

      <section aria-labelledby="poster-headline" className="poster-hero">
        <div className="poster-hero-copy">
          <div className="poster-eyebrow"><MapPin aria-hidden="true" size={13} /> MULTI-STOP ROUTE &amp; EXPENSE LEDGER</div>
          <h1 id="poster-headline">TAKE THE<br /><span>SCENIC ROUTE.</span></h1>
          <p className="poster-subtitle">
            Plan the journey together, then settle every mile without the money guesswork.
          </p>

          <section aria-label="Rotating departure board" aria-live="polite" className="poster-departure-board">
            <div className="poster-departure-heading">
              <span>NOW BOARDING</span>
              <button
                aria-label="Next departure route"
                className="poster-departure-cycle"
                onClick={() => {
                  playSplitFlapCascade(6);
                  setActiveRoute((current) => (current + 1) % featuredRoutes.length);
                }}
                type="button"
              >
                ROUTE {String(activeRoute + 1).padStart(2, "0")} / 03 ↻
              </button>
            </div>
            <div className="poster-departure-display" key={`${route.origin}-${route.destination}`}>
              <SplitFlapText
                className="poster-route-flap"
                tone="gold"
                value={`${route.origin} → ${route.destination}`}
              />
            </div>
            <div className="poster-departure-mode">
              <TravelModeIcon className="poster-mode-icon" mode={route.mode} />
              <span>{route.label} EXPEDITION</span>
            </div>
          </section>

          <div className="poster-hero-actions">
            <Link className="poster-button poster-button-primary" href="/demo" onClick={playStationChime}>
              EXPLORE DEMO TRIP (RAJASTHAN) <ArrowRight aria-hidden="true" size={16} />
            </Link>
            <Link
              className="poster-button poster-button-secondary"
              href={isSignedIn ? "/dashboard" : "#account-access"}
              onClick={(event) => void handleStartTripClick(event)}
            >
              START YOUR OWN TRIP <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </div>

        <aside aria-label="Rajasthan demo trip illustrated poster" className="poster-art-card">
          <div className="poster-art-frame">
            <Image
              alt="Illustrated TripSplit Rajasthan expedition poster"
              className="poster-hero-art"
              height={1200}
              unoptimized
              preload
              sizes="(max-width: 760px) calc(100vw - 36px), 480px"
              src="/brand/hero-poster.png?v=3"
              width={896}
            />
          </div>
          <div className="poster-art-ticket-footer">
            RAJASTHAN DEMO · 4 TRAVELLERS · SETTLED IN 2 TRANSFERS
          </div>
        </aside>
      </section>

      <section aria-label="TripSplit features" className="poster-features">
        <div className="poster-features-heading">
          <span>TOOLS FOR THE WHOLE CREW</span>
          <span>THREE GOOD REASONS TO GO</span>
        </div>
        <div className="poster-features-grid">
          <article className="poster-feature-card">
            <div className="poster-feature-top"><Compass aria-hidden="true" size={18} /><span>FIELD NOTE 01</span></div>
            <h2>Illustrated Expedition Atlas</h2>
            <p>Insert stops mid-trip, choose travel modes, and animate the journey across a vintage cartographic map.</p>
          </article>
          <article className="poster-feature-card">
            <div className="poster-feature-top"><Scale aria-hidden="true" size={18} /><span>FIELD NOTE 02</span></div>
            <h2>Zero-Drift Debt Engine</h2>
            <p>Exact paise math, fair late-joiner and early-leaver splits, plus a live before-and-after debt graph.</p>
          </article>
          <article className="poster-feature-card">
            <div className="poster-feature-top"><Clock3 aria-hidden="true" size={18} /><span>FIELD NOTE 03</span></div>
            <h2>Time-Machine &amp; Souvenir Ledger</h2>
            <p>Scrub day-by-day balances, share WhatsApp or UPI splits, and download a PNG trip receipt.</p>
          </article>
        </div>
      </section>

      <section aria-labelledby="account-access-heading" className="poster-account-section" id="account-access">
        <div className="poster-account-copy">
          <span className="poster-account-kicker">YOUR NEXT DEPARTURE</span>
          <h2 id="account-access-heading">A good trip starts<br />with everyone on board.</h2>
          <p>Sign in to continue planning, or make an account for your crew’s next expedition.</p>
          <div className="poster-account-points">
            <span><Check aria-hidden="true" size={14} /> Shared plans, one live itinerary</span>
            <span><Check aria-hidden="true" size={14} /> Every rupee accounted for</span>
          </div>
        </div>

        <div className="poster-auth-card">
          <div className="poster-auth-badge">
            <Image
              alt="TripSplit"
              className="poster-auth-badge-image"
              height={424}
              src="/brand/logo-badge.png?v=3"
              unoptimized
              width={632}
            />
          </div>
          <div className="poster-auth-heading">
            <div><span>EXPEDITION LEDGER</span><strong>{mode === "signin" ? "Welcome back" : "Join the crew"}</strong></div>
          </div>
          <div className="auth-switch poster-auth-switch">
            <button className={mode === "signin" ? "selected" : ""} onClick={() => { if (mode !== "signin") playMechanicalClick(); setMode("signin"); }} type="button">Sign in</button>
            <button className={mode === "signup" ? "selected" : ""} onClick={() => { if (mode !== "signup") playMechanicalClick(); setMode("signup"); }} type="button">Create account</button>
          </div>
          <form className="stack-form poster-stack-form" onSubmit={handleSubmit}>
            <label>Email address<input autoComplete="email" name="email" placeholder="you@example.com" required type="email" /></label>
            <label>Password<input autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={6} name="password" placeholder="At least 6 characters" required type="password" /></label>
            {message && <AlertMessage kind={message.kind}>{message.text}</AlertMessage>}
            <button className="poster-button poster-button-primary poster-auth-submit" disabled={busy} type="submit">
              {busy ? "ONE MOMENT…" : mode === "signin" ? "SIGN IN" : "CREATE ACCOUNT"}
              <ArrowRight aria-hidden="true" size={16} />
            </button>
          </form>
        </div>
      </section>

      <footer className="poster-footer">
        <span className="poster-colophon">TRIPSPLIT // BUILT FOR GROUP EXPEDITIONS</span>
        <nav aria-label="Footer navigation">
          <Link href="/demo" onClick={playStationChime}>DEMO TRIP</Link>
          <Link
            href={isSignedIn ? "/dashboard" : "#account-access"}
            onClick={(event) => void handleStartTripClick(event)}
          >
            DASHBOARD
          </Link>
        </nav>
      </footer>
    </main>
  );
}
