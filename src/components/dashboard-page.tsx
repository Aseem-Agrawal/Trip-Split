"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownUp, ArrowRight, CalendarDays, Compass, LogOut, MapPin, Plus, Search, Trash2, Users, X } from "lucide-react";
import { AlertMessage, Brand, formatDate } from "@/components/ui";
import AiRouteDirectionPanel from "@/components/AiRouteDirectionPanel";
import { EmptyStateIllustration } from "@/components/RetroIllustrations";
import { playStationChime, playTypewriterClack, prepareRetroSfx } from "@/lib/retroSfx";
import { routeStopNotes, stayDurationHours, type RouteDirectionPlan } from "@/lib/routeDirection";
import { getSupabaseBrowserClient, getSupabaseSetupMessage } from "@/lib/supabase";
import { isPostgrestMissingColumn, stripUndefined, withoutStopCoordinates } from "@/lib/supabasePayload";

type Trip = {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  currency: string;
  join_code: string;
  status: "active" | "closed";
  isAdmin: boolean;
};

type Dialog = "create" | "join" | null;
type JoinOptions = {
  trip_id: string;
  start_date: string;
  stops: {
    id: string;
    name: string;
    order_index: number;
    arrival_time: string | null;
    departure_time: string | null;
  }[];
};

function createJoinCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function normalizeJoinCode(value: string) {
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed, "https://tripsplit.invalid");
    return (
      url.searchParams.get("join") ??
      url.searchParams.get("join_code") ??
      url.searchParams.get("code") ??
      trimmed
    ).trim().toUpperCase();
  } catch {
    return trimmed.toUpperCase();
  }
}

function parseJoinOptions(value: unknown): JoinOptions | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.trip_id !== "string" || typeof record.start_date !== "string" || !Array.isArray(record.stops)) {
    return null;
  }
  const stops = record.stops.filter((stop): stop is JoinOptions["stops"][number] => {
    if (!stop || typeof stop !== "object") return false;
    const item = stop as Record<string, unknown>;
    return typeof item.id === "string" &&
      typeof item.name === "string" &&
      typeof item.order_index === "number" &&
      (typeof item.arrival_time === "string" || item.arrival_time === null) &&
      (typeof item.departure_time === "string" || item.departure_time === null);
  });
  return { trip_id: record.trip_id, start_date: record.start_date, stops };
}

export default function DashboardPage() {
  const router = useRouter();
  const client = getSupabaseBrowserClient();
  const [userEmail, setUserEmail] = useState("");
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(() => Boolean(client));
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => client ? "" : getSupabaseSetupMessage());
  const [search, setSearch] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinOptions, setJoinOptions] = useState<JoinOptions | null>(null);
  const [joinStopId, setJoinStopId] = useState("");
  const [lookingUpJoin, setLookingUpJoin] = useState(false);
  const [createRoutePlan, setCreateRoutePlan] = useState<RouteDirectionPlan | null>(null);
  const [deletingTripId, setDeletingTripId] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    if (!client) return;
    let currentUserId = "";
    try {
      const { data: userData, error: userError } = await client.auth.getUser();
      currentUserId = userData.user?.id ?? "";
      if (userError || !currentUserId) {
        setTrips([]);
        return;
      }
      const [tripsResult, membershipsResult] = await Promise.all([
        client
          .from("trips")
          .select("id,name,origin,destination,start_date,end_date,currency,join_code,status")
          .order("start_date", { ascending: true }),
        client
          .from("trip_members")
          .select("trip_id,role,left_at")
          .eq("user_id", currentUserId),
      ]);
      if (tripsResult.error || membershipsResult.error) {
        const message = tripsResult.error?.message ?? membershipsResult.error?.message ?? "Could not load trips.";
        const cachedRaw = window.localStorage.getItem(`tripsplit:offline-trips:${currentUserId}`);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as Trip[];
          if (Array.isArray(cached)) {
            setTrips(cached);
            setError(`Showing cached trips (${message}).`);
            return;
          }
        }
        setTrips([]);
        setError(message);
        return;
      }
      const activeMemberIds = new Set(
        (membershipsResult.data ?? [])
          .filter((member) => !member.left_at || Date.parse(member.left_at) > Date.now())
          .map((member) => member.trip_id),
      );
      const adminTripIds = new Set(
        (membershipsResult.data ?? [])
          .filter((member) =>
            member.role === "admin" &&
            (!member.left_at || Date.parse(member.left_at) > Date.now()),
          )
          .map((member) => member.trip_id),
      );
      const rows = (tripsResult.data ?? []) as Omit<Trip, "isAdmin">[];
      const scopedRows = rows
        .filter((row) => activeMemberIds.has(row.id))
        .map((row) => ({ ...row, isAdmin: adminTripIds.has(row.id) }));
      setTrips(scopedRows);
      setError("");
      try {
        window.localStorage.setItem(`tripsplit:offline-trips:${currentUserId}`, JSON.stringify(scopedRows));
      } catch {
        // Ignore storage quota errors.
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not load trips.";
      if (currentUserId) {
        try {
          const cachedRaw = window.localStorage.getItem(`tripsplit:offline-trips:${currentUserId}`);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as Trip[];
            if (Array.isArray(cached)) {
              setTrips(cached);
              setError(`Showing cached trips (${message}).`);
              return;
            }
          }
        } catch {
          // Ignore malformed cache.
        }
      }
      setTrips([]);
      setError(message);
    }
  }, [client]);

  useEffect(() => {
    if (!client) return;
    const supabase = client;
    let active = true;
    async function initialize() {
      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (!active) return;
        if (authError || !data.user) {
          const inviteCode = new URLSearchParams(window.location.search).get("join");
          router.replace(inviteCode ? `/?join=${encodeURIComponent(inviteCode)}` : "/");
          return;
        }
        setUserEmail(data.user.email ?? "");
        await loadTrips();
      } catch (caught) {
        if (active) {
          setError(caught instanceof Error ? caught.message : "Could not connect to the database.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session?.user) {
        setUserEmail("");
        setTrips([]);
        setDialog(null);
        setError("");
        router.replace("/");
        return;
      }
      setUserEmail(session.user.email ?? "");
      setDialog(null);
      setError("");
      void loadTrips();
    });

    const channel = supabase
      .channel("dashboard-trips")
      .on("postgres_changes", { event: "*", schema: "public", table: "trips" }, () => void loadTrips())
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_members" }, () => void loadTrips())
      .subscribe();

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [client, loadTrips, router]);

  useEffect(() => {
    if (!client) return;
    const inviteCode = new URLSearchParams(window.location.search).get("join");
    if (!inviteCode) return;
    let active = true;
    void client.rpc("get_trip_join_options", {
      p_join_code: normalizeJoinCode(inviteCode),
    }).then(({ data, error: lookupError }) => {
      if (!active) return;
      setJoinCode(inviteCode);
      setJoinOptions(null);
      setJoinStopId("");
      setDialog("join");
      setLookingUpJoin(false);
      if (lookupError) {
        setError(lookupError.message);
        return;
      }
      const options = parseJoinOptions(data);
      if (!options) {
        setError("Trip invite details could not be read. Check the link and try again.");
        return;
      }
      setJoinOptions(options);
    });
    return () => {
      active = false;
    };
  }, [client]);

  async function createTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    prepareRetroSfx();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const origin = String(form.get("origin")).trim();
    const destination = String(form.get("destination")).trim();
    const routePlan = createRoutePlan &&
      createRoutePlan.stops[0]?.name.toLocaleLowerCase("en") === origin.toLocaleLowerCase("en") &&
      createRoutePlan.stops.at(-1)?.name.toLocaleLowerCase("en") === destination.toLocaleLowerCase("en")
      ? createRoutePlan
      : null;
    try {
      const { data: userData, error: userError } = await client.auth.getUser();
      if (userError || !userData.user) {
        setError(userError?.message ?? "Please sign in again before creating a trip.");
        return;
      }
      const tripFields = {
        name: String(form.get("name")).trim(),
        origin,
        destination,
        start_date: String(form.get("start_date")),
        end_date: String(form.get("end_date")),
        currency: String(form.get("currency")),
        join_code: createJoinCode(),
        created_by: userData.user.id,
        ...(routePlan ? {
          origin_travel_mode: routePlan.stops[0].travelModeToNext,
          origin_lat: routePlan.stops[0].lat,
          origin_lng: routePlan.stops[0].lng,
          origin_notes: routeStopNotes(routePlan.stops[0]),
          origin_duration_hours: stayDurationHours(routePlan.stops[0].stayDuration),
          destination_lat: routePlan.stops.at(-1)!.lat,
          destination_lng: routePlan.stops.at(-1)!.lng,
          destination_notes: routeStopNotes(routePlan.stops.at(-1)!),
          destination_duration_hours: stayDurationHours(routePlan.stops.at(-1)!.stayDuration),
        } : {}),
      };
      const coreTripFields = {
        name: tripFields.name,
        origin: tripFields.origin,
        destination: tripFields.destination,
        start_date: tripFields.start_date,
        end_date: tripFields.end_date,
        currency: tripFields.currency,
        join_code: tripFields.join_code,
        created_by: tripFields.created_by,
      };
      let createResult = await client
        .from("trips")
        .insert(stripUndefined(tripFields))
        .select("id")
        .single();
      if (createResult.error && routePlan && isPostgrestMissingColumn(createResult.error)) {
        createResult = await client
          .from("trips")
          .insert(stripUndefined(coreTripFields))
          .select("id")
          .single();
      }
      const { data, error: createError } = createResult;
      if (createError) {
        setError(createError.message);
        return;
      }
      if (routePlan) {
        const intermediateStops = routePlan.stops.slice(1, -1).map((stop, index) => ({
          trip_id: data.id,
          name: stop.name,
          order_index: (index + 1) * 10,
          arrival_time: null,
          departure_time: null,
          duration_hours: stayDurationHours(stop.stayDuration),
          notes: routeStopNotes(stop),
          lat: stop.lat,
          lng: stop.lng,
          travel_mode_to_next: stop.travelModeToNext,
        }));
        if (intermediateStops.length > 0) {
          let { error: stopsError } = await client
            .from("stops")
            .insert(intermediateStops.map((stop) => stripUndefined(stop)));
          if (stopsError && isPostgrestMissingColumn(stopsError) &&
            intermediateStops.some((stop) => stop.lat !== undefined || stop.lng !== undefined)) {
            ({ error: stopsError } = await client
              .from("stops")
              .insert(intermediateStops.map((stop) => stripUndefined(withoutStopCoordinates(stop)))));
          }
          if (stopsError) {
            const { error: rollbackError } = await client.from("trips").delete().eq("id", data.id);
            setError(rollbackError
              ? `Trip route could not be saved: ${stopsError.message}. The trip also could not be rolled back: ${rollbackError.message}`
              : `Trip route could not be saved: ${stopsError.message}`);
            return;
          }
        }
      }
      playStationChime();
      router.push(`/trip/${data.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create trip right now.");
    } finally {
      setBusy(false);
    }
  }

  async function joinTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const { data: userData, error: userError } = await client.auth.getUser();
      if (userError || !userData.user) {
        setError(userError?.message ?? "Please sign in again before joining a trip.");
        return;
      }
      const nameFromEmail = userData.user.email?.split("@")[0] ?? "Trip member";
      const { data, error: joinError } = await client.rpc("join_trip_by_code", {
        p_join_code: normalizeJoinCode(joinCode),
        p_display_name: String(form.get("display_name")).trim() || nameFromEmail,
        p_joined_stop_id: joinStopId || null,
      });
      if (joinError) {
        setError(joinError.message);
        return;
      }
      router.push(`/trip/${data}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not join trip right now.");
    } finally {
      setBusy(false);
    }
  }

  async function lookupJoinOptions() {
    if (!client || joinCode.trim().length < 4) return;
    setJoinOptions(null);
    setJoinStopId("");
    setLookingUpJoin(true);
    setError("");
    try {
      const { data, error: lookupError } = await client.rpc("get_trip_join_options", {
        p_join_code: normalizeJoinCode(joinCode),
      });
      if (lookupError) {
        setError(lookupError.message);
        return;
      }
      const options = parseJoinOptions(data);
      if (!options) {
        setError("Trip invite details could not be read. Check the code and try again.");
        return;
      }
      setJoinOptions(options);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not look up trip invite right now.");
    } finally {
      setLookingUpJoin(false);
    }
  }

  function openJoinDialog() {
    setError("");
    setJoinCode("");
    setJoinOptions(null);
    setJoinStopId("");
    setDialog("join");
  }

  async function deleteTrip(trip: Trip) {
    if (!client || deletingTripId) return;
    if (!window.confirm(`Delete "${trip.name}"? This permanently removes the route, stops, members, and all expenses.`)) {
      return;
    }
    prepareRetroSfx();
    setDeletingTripId(trip.id);
    setError("");
    try {
      const { data: deletedRows, error: deleteError } = await client
        .from("trips")
        .delete()
        .eq("id", trip.id)
        .select("id");
      if (deleteError) {
        setError(deleteError.message);
        return;
      }
      if (!deletedRows || deletedRows.length === 0) {
        setError("This trip could not be deleted. Re-run supabase/schema.sql or check your admin permissions.");
        return;
      }
      playTypewriterClack();
      setTrips((current) => current.filter((item) => item.id !== trip.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete trip right now.");
    } finally {
      setDeletingTripId(null);
    }
  }

  async function signOut() {
    if (!client) return;
    try {
      const { error: signOutError } = await client.auth.signOut();
      if (signOutError) {
        setError(signOutError.message);
        return;
      }
      try {
        for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
          const key = window.localStorage.key(index);
          if (key?.startsWith("tripsplit:offline-trip:") || key?.startsWith("tripsplit:offline-trips:")) {
            window.localStorage.removeItem(key);
          }
        }
      } catch {
        // Ignore storage access errors on sign-out.
      }
      setUserEmail("");
      setTrips([]);
      setDialog(null);
      setError("");
      setSearch("");
      setJoinCode("");
      setJoinOptions(null);
      setJoinStopId("");
      setCreateRoutePlan(null);
      setDeletingTripId(null);
      router.replace("/");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not sign out right now.");
    }
  }

  const visibleTrips = trips.filter((trip) =>
    `${trip.name} ${trip.origin} ${trip.destination}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <main className="app-page">
      <header className="topbar app-topbar">
        <Brand />
        <div className="topbar-actions">
          <span className="user-email">{userEmail}</span>
          <button aria-label="Sign out" className="icon-button" onClick={signOut}><LogOut size={17} /></button>
        </div>
      </header>
      <section className="dashboard-wrap">
        <div className="dashboard-heading">
          <div>
            <div className="eyebrow"><span className="eyebrow-dot" /> YOUR TRAVEL SPACE</div>
            <h1>Good to see you<span className="heading-period">.</span></h1>
            <p className="muted">Every trip starts somewhere. Pick up where you left off.</p>
          </div>
          <div className="dashboard-actions">
            <button className="button button-secondary" onClick={openJoinDialog}>
              <ArrowDownUp size={16} /> Join with code
            </button>
            <button className="button button-primary" onClick={() => { setError(""); setCreateRoutePlan(null); setDialog("create"); }}>
              <Plus size={17} /> Create a trip
            </button>
          </div>
        </div>
        {error && !dialog && <AlertMessage>{error}</AlertMessage>}
        <div className="trip-list-heading">
          <div><h2>Your trips</h2><span className="count-pill">{trips.length}</span></div>
          {trips.length > 0 && <label className="search-field"><Search size={16} /><input aria-label="Search trips" onChange={(event) => setSearch(event.target.value)} placeholder="Find a trip..." value={search} /></label>}
        </div>
        {loading ? (
          <div className="empty-panel loading-panel"><span className="loader" /> Loading your trips…</div>
        ) : visibleTrips.length > 0 ? (
          <div className="trip-grid">
            {visibleTrips.map((trip, index) => (
              <article className={`trip-card trip-card-${index % 3}`} key={trip.id}>
                <span aria-hidden="true" className="trip-ticket-notch ticket-notch-left" />
                <span aria-hidden="true" className="trip-ticket-notch ticket-notch-right" />
                <div className="trip-card-top">
                  <span className="trip-card-icon"><Compass size={18} /></span>
                  <div className="trip-card-top-actions">
                    <span className={`status-tag ${trip.status}`}>{trip.status}</span>
                    {trip.isAdmin && (
                      <button
                        aria-label={`Delete ${trip.name}`}
                        className="trip-card-delete"
                        disabled={deletingTripId === trip.id}
                        onClick={() => void deleteTrip(trip)}
                        title="Delete trip"
                        type="button"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <button className="trip-card-open" onClick={() => router.push(`/trip/${trip.id}`)} type="button">
                  <h3>{trip.name}</h3>
                  <div className="trip-card-route"><MapPin size={14} /> {trip.origin} <span className="route-divider">→</span> {trip.destination}</div>
                  <div className="trip-card-code"><span>TICKET NO. / PNR</span><strong>{trip.join_code}</strong></div>
                  <div className="trip-card-bottom">
                    <span><CalendarDays size={14} /> {formatDate(trip.start_date, { day: "numeric", month: "short" })} – {formatDate(trip.end_date, { day: "numeric", month: "short" })}</span>
                    <ArrowRight size={16} />
                  </div>
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <EmptyStateIllustration className="retro-empty-illustration" variant="trip" />
            <h3>{search ? "No trips match that search." : "Your next story starts here."}</h3>
            <p>{search ? "Try another name or destination." : "Start a trip with your crew, or join one with an invite code."}</p>
            {!search && <div className="empty-actions">
              <button className="button button-primary" onClick={() => { setCreateRoutePlan(null); setDialog("create"); }}><Plus size={16} /> Create your first trip</button>
              <button className="text-link" onClick={openJoinDialog}>I have a code <ArrowRight size={15} /></button>
            </div>}
          </div>
        )}
      </section>

      {dialog && (
        <div className="modal-backdrop" onMouseDown={() => setDialog(null)}>
          <section aria-labelledby="modal-title" aria-modal="true" className="modal-card" onMouseDown={(event) => event.stopPropagation()} role="dialog">
            <button aria-label="Close dialog" className="icon-button modal-close" onClick={() => setDialog(null)}><X size={18} /></button>
            {dialog === "create" ? (
              <>
                <span className="modal-icon"><Compass size={19} /></span>
                <h2 id="modal-title">Start a new trip</h2>
                <p className="muted">A shared space for the whole adventure. You’ll be the trip admin.</p>
                <form className="stack-form modal-form" onSubmit={createTrip}>
                  <label>Trip name<input autoFocus maxLength={80} name="name" placeholder="e.g. Rajasthan road trip" required /></label>
                  <AiRouteDirectionPanel onPlanChange={setCreateRoutePlan} onApply={setCreateRoutePlan} />
                  <div className="form-two-col">
                    <label>Start date<input name="start_date" required type="date" /></label>
                    <label>End date<input name="end_date" required type="date" /></label>
                  </div>
                  <label>Currency<select defaultValue="INR" name="currency"><option value="INR">INR — Indian Rupee</option><option value="USD">USD — US Dollar</option><option value="EUR">EUR — Euro</option><option value="GBP">GBP — Pound Sterling</option></select></label>
                  {error && <AlertMessage>{error}</AlertMessage>}
                  <button className="button button-primary button-wide" disabled={busy} type="submit">{busy ? "Creating…" : "Create trip"} <ArrowRight size={16} /></button>
                </form>
              </>
            ) : (
              <>
                <span className="modal-icon"><Users size={19} /></span>
                <h2 id="modal-title">Join your people</h2>
                <p className="muted">Enter the invite code your trip admin shared with you.</p>
                <form className="stack-form modal-form" onSubmit={joinTrip}>
                  <label>Invite code<input autoCapitalize="characters" autoFocus maxLength={16} name="join_code" onBlur={() => void lookupJoinOptions()} onChange={(event) => { setJoinCode(event.target.value); setJoinOptions(null); setJoinStopId(""); }} placeholder="e.g. RAJASTHAN8" required value={joinCode} /></label>
                  <label>Your name<input maxLength={80} name="display_name" placeholder="What should we call you?" /></label>
                  {joinOptions && (
                    <label>Where will you join?
                      <select onChange={(event) => setJoinStopId(event.target.value)} value={joinStopId}>
                        <option value="">Join from Trip Start · {joinOptions.start_date}</option>
                        {joinOptions.stops.map((stop) => (
                          <option disabled={!stop.arrival_time && !stop.departure_time} key={stop.id} value={stop.id}>
                            Join mid-trip · {stop.name}{stop.arrival_time || stop.departure_time
                              ? ` · ${formatDate(stop.arrival_time ?? stop.departure_time!, { day: "numeric", month: "short", year: "numeric" })}`
                              : " · add a stop date first"}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {lookingUpJoin && <p className="muted">Checking invite route…</p>}
                  {joinOptions && joinStopId && <p className="join-route-note">Your entry date will match this stop’s arrival time (or departure time when arrival is unset).</p>}
                  {error && <AlertMessage>{error}</AlertMessage>}
                  <button className="button button-primary button-wide" disabled={busy || lookingUpJoin || !joinOptions} type="submit">{busy ? "Joining…" : "Join trip"} <ArrowRight size={16} /></button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
      <footer className="app-footer"><span>Plan together, wherever you’re going.</span><span>TripSplit <span className="footer-dot">·</span> 2026</span></footer>
    </main>
  );
}
