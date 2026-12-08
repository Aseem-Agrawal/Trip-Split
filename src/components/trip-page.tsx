"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, Check, CircleDollarSign, Clipboard, MapPin, Navigation, Route, Scale, Users } from "lucide-react";
import { AlertMessage, Brand, formatDate, formatMoney } from "@/components/ui";
import SplitFlapText from "@/components/SplitFlapText";
import TimeMachineBar, { getTripDayEnd } from "@/components/TimeMachineBar";
import ExpenseTracker from "@/components/expense-tracker";
import RoutePlanner from "@/components/route-planner";
import SettlementAnalytics from "@/components/settlement-analytics";
import TripMembers from "@/components/trip-members";
import { getSupabaseBrowserClient, getSupabaseSetupMessage } from "@/lib/supabase";
import { playMechanicalClick, playRubberStamp, prepareRetroSfx } from "@/lib/retroSfx";
import { stripUndefined } from "@/lib/supabasePayload";
import { useCurrentTime } from "@/lib/use-current-time";
import { createEmptyConciergeCache, type ConciergeCache } from "@/lib/travelGuide";
import type { ExpenseSplit, TripExpense, TripMember, TripStop, TravelMode } from "@/lib/trip-types";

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
  origin_travel_mode: TravelMode | null;
  origin_lat: number | null;
  origin_lng: number | null;
  origin_notes: string | null;
  origin_duration_hours: number | null;
  destination_lat: number | null;
  destination_lng: number | null;
  destination_notes: string | null;
  destination_duration_hours: number | null;
};
type Tab = "Route" | "Expenses" | "Members" | "Settlement";

const tabs: { name: Tab; icon: typeof Route }[] = [
  { name: "Route", icon: Route },
  { name: "Expenses", icon: CircleDollarSign },
  { name: "Members", icon: Users },
  { name: "Settlement", icon: Scale },
];

const offlineSnapshotPrefix = "tripsplit:offline-trip:";

type TripSnapshot = {
  trip: Trip;
  members: TripMember[];
  stops: TripStop[];
  expenses: TripExpense[];
  splits: ExpenseSplit[];
};

function readTripSnapshot(userId: string, tripId: string): TripSnapshot | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    const raw = window.localStorage.getItem(`${offlineSnapshotPrefix}${userId}:${tripId}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Partial<TripSnapshot>;
    if (!record.trip || !Array.isArray(record.members) || !Array.isArray(record.stops) ||
      !Array.isArray(record.expenses) || !Array.isArray(record.splits)) {
      return null;
    }
    return record as TripSnapshot;
  } catch {
    return null;
  }
}

function saveTripSnapshot(userId: string, tripId: string, snapshot: TripSnapshot) {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(`${offlineSnapshotPrefix}${userId}:${tripId}`, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors.
  }
}

export default function TripPage({ tripId }: { tripId: string }) {
  const router = useRouter();
  const client = getSupabaseBrowserClient();
  const currentTime = useCurrentTime();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [stops, setStops] = useState<TripStop[]>([]);
  const [expenses, setExpenses] = useState<TripExpense[]>([]);
  const [splits, setSplits] = useState<ExpenseSplit[]>([]);
  const [userId, setUserId] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("Route");
  const [previewSelection, setPreviewSelection] = useState<{ tripId: string; day: number | null }>({
    tripId,
    day: null,
  });
  const [loading, setLoading] = useState(() => Boolean(client));
  const [offlineMode, setOfflineMode] = useState(false);
  const [error, setError] = useState(() => client ? "" : getSupabaseSetupMessage());
  const [copied, setCopied] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [conciergeCache, setConciergeCache] = useState<ConciergeCache>(createEmptyConciergeCache);

  const selectedDay = previewSelection.tripId === tripId ? previewSelection.day : null;
  const setSelectedDay = (day: number | null) => setPreviewSelection({ tripId, day });

  const loadTrip = useCallback(async (activeUserId?: string) => {
    if (!client) return;
    const resolvedUserId = activeUserId ?? (userId || (await client.auth.getUser()).data.user?.id || "");
    if (!resolvedUserId) {
      setTrip(null);
      setMembers([]);
      setStops([]);
      setExpenses([]);
      setSplits([]);
      setError("Please sign in to view this trip.");
      return;
    }

    const applyOfflineFallback = (reason: string) => {
      const snapshot = readTripSnapshot(resolvedUserId, tripId);
      if (snapshot) {
        setTrip(snapshot.trip);
        setMembers(snapshot.members);
        setStops(snapshot.stops);
        setExpenses(snapshot.expenses);
        setSplits(snapshot.splits);
        setOfflineMode(true);
        setError(`Offline snapshot active (${reason}). Edits are paused until the connection recovers.`);
        return true;
      }
      return false;
    };

    try {
      const [tripResult, membersResult, stopsResult, expensesResult] = await Promise.all([
        client.from("trips").select("*").eq("id", tripId).single(),
        client.from("trip_members").select("*").eq("trip_id", tripId).order("joined_at"),
        client.from("stops").select("*").eq("trip_id", tripId).order("order_index"),
        client.from("expenses").select("*").eq("trip_id", tripId).order("expense_date", { ascending: false }),
      ]);
      const firstError = tripResult.error ?? membersResult.error ?? stopsResult.error ?? expensesResult.error;
      if (firstError) {
        if (firstError.code === "PGRST116") {
          setTrip(null);
          setMembers([]);
          setStops([]);
          setExpenses([]);
          setSplits([]);
          setOfflineMode(false);
          setError("This trip may have been removed or you may not be a member.");
          return;
        }
        if (!applyOfflineFallback(firstError.message)) {
          setError(firstError.message);
        }
        return;
      }
      const memberRows = (membersResult.data ?? []) as TripMember[];
      const isActiveMember = memberRows.some(
        (member) => member.user_id === resolvedUserId && (!member.left_at || Date.parse(member.left_at) > Date.now()),
      );
      if (!isActiveMember) {
        setTrip(null);
        setMembers([]);
        setStops([]);
        setExpenses([]);
        setSplits([]);
        setOfflineMode(false);
        setError("You are not a member of this trip. Join with an invite code to view it.");
        return;
      }
      const expenseRows = (expensesResult.data ?? []) as TripExpense[];
      const splitResult = expenseRows.length
        ? await client.from("expense_splits").select("*").in("expense_id", expenseRows.map((expense) => expense.id))
        : { data: [], error: null };
      if (splitResult.error) {
        if (!applyOfflineFallback(splitResult.error.message)) {
          setError(splitResult.error.message);
        }
        return;
      }
      const nextTrip = tripResult.data as Trip;
      const nextStops = (stopsResult.data ?? []) as TripStop[];
      const nextSplits = (splitResult.data ?? []) as ExpenseSplit[];
      setTrip(nextTrip);
      setMembers(memberRows);
      setStops(nextStops);
      setExpenses(expenseRows);
      setSplits(nextSplits);
      setOfflineMode(false);
      setError("");
      saveTripSnapshot(resolvedUserId, tripId, {
        trip: nextTrip,
        members: memberRows,
        stops: nextStops,
        expenses: expenseRows,
        splits: nextSplits,
      });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Database request failed.";
      if (!applyOfflineFallback(message)) {
        setError(message);
      }
    }
  }, [client, tripId, userId]);

  useEffect(() => {
    if (!client) return;
    const supabase = client;
    let active = true;
    async function initialize() {
      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (!active) return;
        if (authError || !data.user) {
          router.replace("/");
          return;
        }
        setUserId(data.user.id);
        await loadTrip(data.user.id);
      } catch (caught) {
        if (active) {
          setError(caught instanceof Error ? caught.message : "Could not reach the trip service.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    const channel = supabase
      .channel(`trip-${tripId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "trips", filter: `id=eq.${tripId}` }, () => void loadTrip())
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_members", filter: `trip_id=eq.${tripId}` }, () => void loadTrip())
      .on("postgres_changes", { event: "*", schema: "public", table: "stops", filter: `trip_id=eq.${tripId}` }, () => void loadTrip())
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses", filter: `trip_id=eq.${tripId}` }, () => void loadTrip())
      .on("postgres_changes", { event: "*", schema: "public", table: "expense_splits" }, () => void loadTrip())
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [client, loadTrip, router, tripId]);

  const tripStartDate = trip?.start_date;
  const previewEndTime = useMemo(
    () => selectedDay !== null && tripStartDate
      ? getTripDayEnd(tripStartDate, selectedDay).getTime()
      : null,
    [selectedDay, tripStartDate],
  );
  const visibleMembers = useMemo(() => {
    if (previewEndTime === null) return members;
    return members
      .filter((member) => Date.parse(member.joined_at) <= previewEndTime)
      .map((member) => member.left_at && Date.parse(member.left_at) > previewEndTime
        ? { ...member, left_at: null, left_stop_id: null }
        : member);
  }, [members, previewEndTime]);
  const visibleExpenses = useMemo(
    () => previewEndTime === null
      ? expenses
      : expenses.filter((expense) => Date.parse(expense.expense_date) <= previewEndTime),
    [expenses, previewEndTime],
  );
  const visibleExpenseIds = useMemo(
    () => new Set(visibleExpenses.map((expense) => expense.id)),
    [visibleExpenses],
  );
  const visibleSplits = useMemo(
    () => previewEndTime === null
      ? splits
      : splits.filter((split) => visibleExpenseIds.has(split.expense_id)),
    [previewEndTime, splits, visibleExpenseIds],
  );
  const membershipAsOf = previewEndTime ?? currentTime;
  const activeMembers = visibleMembers.filter((member) =>
    !member.left_at || Date.parse(member.left_at) > membershipAsOf,
  );
  const currentMember = members.find((member) =>
    member.user_id === userId && (!member.left_at || Date.parse(member.left_at) > currentTime),
  );
  const isAdmin = currentMember?.role === "admin";
  const totalSpent = visibleExpenses.reduce((total, expense) => total + expense.amount_paise, 0);
  async function setMemberRouteBounds(
    member: TripMember,
    bounds: { joinedStopId: string | null; joinedAt: string; leftStopId: string | null; leftAt: string | null },
  ) {
    if (!client || !isAdmin || selectedDay !== null) throw new Error("Only an admin can change member route dates.");
    setError("");
    const { error: updateError } = await client.rpc("set_trip_member_route", {
      p_member_id: member.id,
      p_joined_stop_id: bounds.joinedStopId,
      p_joined_at: bounds.joinedAt,
      p_left_stop_id: bounds.leftStopId,
      p_left_at: bounds.leftAt,
    });
    if (updateError) throw new Error(updateError.message);
    await loadTrip();
  }

  async function leaveTripFromRoute(exitStopId: string, exitAt: string) {
    if (!client || !currentMember || isAdmin || selectedDay !== null) {
      throw new Error("Only an active non-admin member can leave from the route.");
    }
    setError("");
    const { error: leaveError } = await client.rpc("leave_trip_from_route", {
      p_exit_stop_id: exitStopId,
      p_exit_at: exitAt,
    });
    if (leaveError) throw new Error(leaveError.message);
    router.replace("/dashboard");
  }

  async function copyJoinCode() {
    if (!trip) return;
    await navigator.clipboard.writeText(trip.join_code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function copyInviteLink() {
    if (!trip) return;
    const inviteLink = new URL("/dashboard", window.location.origin);
    inviteLink.searchParams.set("join", trip.join_code);
    await navigator.clipboard.writeText(inviteLink.toString());
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function changeTripStatus() {
    if (!client || !trip || !isAdmin || statusBusy || selectedDay !== null) return;
    prepareRetroSfx();
    const nextStatus = trip.status === "closed" ? "active" : "closed";
    const confirmation = nextStatus === "closed"
      ? "Close this trip and finalize the current settlement? Route and expense edits will be locked."
      : "Reopen this trip? Members will be able to edit the route and expenses again.";
    if (!window.confirm(confirmation)) return;

    setStatusBusy(true);
    setError("");
    const { error: statusError } = await client
      .from("trips")
      .update(stripUndefined({ status: nextStatus }))
      .eq("id", tripId)
      .select("id")
      .single();
    setStatusBusy(false);
    if (statusError) {
      setError(statusError.message);
      return;
    }
    if (nextStatus === "closed") {
      playRubberStamp();
      setActiveTab("Settlement");
    }
    await loadTrip();
  }

  return (
    <main className="app-page trip-page">
      <header className="topbar app-topbar">
        <Brand />
        <div className="topbar-actions">
          <button className="back-link" onClick={() => router.push("/dashboard")}><ArrowLeft size={16} /> All trips</button>
        </div>
      </header>
      <div className="trip-shell">
        {loading ? <div className="empty-panel loading-panel"><span className="loader" /> Loading trip…</div> : !trip || !userId || !members.some((member) => member.user_id === userId && (!member.left_at || Date.parse(member.left_at) > currentTime)) ? (
          <div className="empty-panel"><h2>Trip not available</h2><p>{error || "This trip may have been removed or you may not be a member."}</p><button className="button button-secondary" onClick={() => router.push("/dashboard")}>Back to trips</button></div>
        ) : (
          <>
            <div className="trip-overview">
              <span aria-hidden="true" className="trip-ticket-notch ticket-notch-left" />
              <span aria-hidden="true" className="trip-ticket-notch ticket-notch-right" />
              <div className="trip-overview-top">
                <div className="trip-breadcrumb"><button onClick={() => router.push("/dashboard")}>Your trips</button><span>/</span><span>{trip.name}</span></div>
                <div className="trip-header-actions">
                  {isAdmin && <button className={`trip-status-button ${trip.status === "closed" ? "reopen" : "close"}`} disabled={statusBusy || selectedDay !== null || offlineMode} onClick={() => void changeTripStatus()}>{trip.status === "closed" ? "Reopen Trip" : statusBusy ? "Closing…" : "Close Trip & Finalize Settlement"}</button>}
                  <button className="invite-code" onClick={() => void copyJoinCode()}><span className="invite-code-icon">{copied ? <Check size={14} /> : <Clipboard size={14} />}</span><span className="invite-code-label">TICKET NO. / PNR</span><strong>{copied ? "COPIED" : trip.join_code}</strong></button>
                </div>
              </div>
              <div className="trip-title-line">
                <div className="trip-title-copy">
                  <span className="eyebrow"><span className="eyebrow-dot" /> TRIP STATUS</span>
                  <SplitFlapText className="trip-status-flap" value={trip.status === "closed" ? "ARRIVED / CLOSED" : "BOARDING"} />
                  <h1>{trip.name}</h1>
                </div>
                <div className="trip-title-stats"><span><CalendarDays size={15} />{formatDate(trip.start_date, { day: "numeric", month: "short" })} – {formatDate(trip.end_date, { day: "numeric", month: "short" })}</span><span><Users size={15} />{activeMembers.length} travelers</span></div>
              </div>
              <div className="trip-route-banner"><span className="route-pin"><MapPin size={17} /></span><SplitFlapText className="route-name-flap" value={trip.origin} tone="ink" /><span className="route-dash" /><Navigation size={15} className="route-vehicle" /><span className="route-dash" /><span className="route-pin destination"><MapPin size={17} /></span><SplitFlapText className="route-name-flap" value={trip.destination} tone="ink" /><span className="route-spacer" /><span className="route-length">{stops.length} {stops.length === 1 ? "stop" : "stops"}</span></div>
            </div>
            {trip.status === "closed" && <div className="trip-closed-banner"><span><Check size={16} /></span><div><strong>Trip Closed — Final Settlement Ready</strong><small>Route and expense edits are locked. The end-of-trip report is ready.</small></div><span className="closed-rubber-stamp">TRIP CLOSED</span></div>}
            <TimeMachineBar
              endDate={trip.end_date}
              onSelectDay={setSelectedDay}
              selectedDay={selectedDay}
              startDate={trip.start_date}
            />
            <nav aria-label="Trip sections" className="trip-tabs">
              {tabs.map(({ name, icon: Icon }) => <button aria-current={activeTab === name ? "page" : undefined} className={activeTab === name ? "active" : ""} key={name} onClick={() => { if (activeTab !== name) playMechanicalClick(); setActiveTab(name); }}><Icon size={16} /><span>{name}</span>{name === "Expenses" && visibleExpenses.length > 0 && <i>{visibleExpenses.length}</i>}</button>)}
            </nav>
            {error && <AlertMessage>{error}</AlertMessage>}
            <section className="trip-content">
              {activeTab === "Route" && (
                <div className="content-two-col">
                  <RoutePlanner key={trip.status} client={client!} conciergeCache={conciergeCache} destination={trip.destination} isClosed={trip.status === "closed" || selectedDay !== null || offlineMode} members={visibleMembers} onConciergeCacheUpdate={(update) => setConciergeCache(update)} onError={setError} onRefresh={loadTrip} origin={trip.origin} originTravelMode={trip.origin_travel_mode} routeTripFields={trip} stops={stops} tripEndDate={trip.end_date} tripId={tripId} tripName={trip.name} tripStartDate={trip.start_date} />
                  <aside className="trip-summary-card"><span className="eyebrow">TRIP AT A GLANCE</span><div className="summary-stat"><span className="summary-icon"><CalendarDays size={16} /></span><span><small>Travel dates</small><strong>{formatDate(trip.start_date, { day: "numeric", month: "short" })} – {formatDate(trip.end_date, { day: "numeric", month: "short" })}</strong></span></div><div className="summary-stat"><span className="summary-icon"><Users size={16} /></span><span><small>Your crew</small><strong>{activeMembers.length} {activeMembers.length === 1 ? "traveler" : "travelers"}</strong></span></div><div className="summary-stat"><span className="summary-icon"><CircleDollarSign size={16} /></span><span><small>Group spending</small><strong>{formatMoney(totalSpent, trip.currency)}</strong></span></div><div className="summary-note">The best itineraries leave a little room for detours.</div></aside>
                </div>
              )}
              {activeTab === "Expenses" && <ExpenseTracker key={trip.status} client={client!} currency={trip.currency} expenses={visibleExpenses} isAdmin={isAdmin ?? false} isClosed={trip.status === "closed" || selectedDay !== null || offlineMode} members={visibleMembers} onError={setError} onRefresh={loadTrip} splits={visibleSplits} stops={stops} tripId={tripId} />}
              {activeTab === "Members" && <><TripMembers
                canLeaveTrip={Boolean(currentMember && currentMember.role === "member" && trip.status === "active" && selectedDay === null && !offlineMode)}
                canManageMembers={Boolean(isAdmin && selectedDay === null && !offlineMode)}
                currency={trip.currency}
                currentMemberId={currentMember?.id}
                expenses={visibleExpenses}
                joinedTodayDay={selectedDay}
                members={visibleMembers}
                onLeaveTrip={leaveTripFromRoute}
                onSetRouteBounds={setMemberRouteBounds}
                splits={visibleSplits}
                stops={stops}
                tripStartDate={trip.start_date}
                userId={userId}
              /><div className="invite-hint"><Users size={16} /><span>Traveling with someone new?</span><button onClick={() => void copyInviteLink()}>{copied ? "Invite link copied" : "Copy invite link"} <Clipboard size={14} /></button></div></>}
              {activeTab === "Settlement" && <SettlementAnalytics activeMemberCount={activeMembers.length} currency={trip.currency} expenses={visibleExpenses} isClosed={trip.status === "closed" && selectedDay === null} members={visibleMembers} readOnly={selectedDay !== null} splits={visibleSplits} tripId={tripId} trip={{ name: trip.name, origin: trip.origin, destination: trip.destination, start_date: trip.start_date, end_date: trip.end_date, status: trip.status, stops }} />}
            </section>
          </>
        )}
      </div>
      <footer className="app-footer"><span>Plan together, wherever you’re going.</span><span>TripSplit <span className="footer-dot">·</span> 2026</span></footer>
    </main>
  );
}
