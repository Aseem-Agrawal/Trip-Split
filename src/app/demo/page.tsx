"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, Check, CircleDollarSign, MapPin, Navigation, Route, Scale, Users } from "lucide-react";
import { AlertMessage, Brand, formatDate, formatMoney } from "@/components/ui";
import SplitFlapText from "@/components/SplitFlapText";
import TimeMachineBar, { getTripDayEnd } from "@/components/TimeMachineBar";
import ExpenseTracker from "@/components/expense-tracker";
import RoutePlanner from "@/components/route-planner";
import SettlementAnalytics from "@/components/settlement-analytics";
import TripMembers from "@/components/trip-members";
import { calculateEqualSplits } from "@/lib/settlement";
import { playMechanicalClick, playRubberStamp } from "@/lib/retroSfx";
import type { RouteDirectionTripFields } from "@/lib/routeDirection";
import { useCurrentTime } from "@/lib/use-current-time";
import { createEmptyConciergeCache, type ConciergeCache } from "@/lib/travelGuide";
import type { ExpenseSplit, TripExpense, TripMember, TripStop, TravelMode } from "@/lib/trip-types";

const demoTripId = "demo-rajasthan-2026";
const settledStorageKey = `tripsplit:settled:${demoTripId}`;
const tabs: { name: DemoTab; icon: typeof Route }[] = [
  { name: "Route", icon: Route },
  { name: "Expenses", icon: CircleDollarSign },
  { name: "Members", icon: Users },
  { name: "Settlement", icon: Scale },
];
type DemoTab = "Route" | "Expenses" | "Members" | "Settlement";
type DemoTrip = {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  currency: string;
  status: "active" | "closed";
  origin_lat: number | null;
  origin_lng: number | null;
  origin_notes: string | null;
  origin_duration_hours: number | null;
  destination_lat: number | null;
  destination_lng: number | null;
  destination_notes: string | null;
  destination_duration_hours: number | null;
};
type DemoData = {
  trip: DemoTrip;
  members: TripMember[];
  stops: TripStop[];
  originTravelMode: TravelMode | null;
  expenses: TripExpense[];
  splits: ExpenseSplit[];
};

function dayAt(start: Date, dayOffset: number, hour = 12) {
  const date = new Date(start);
  date.setUTCDate(date.getUTCDate() + dayOffset);
  date.setUTCHours(hour - 6, 30, 0, 0);
  return date.toISOString();
}

function dateInputValue(value: string) {
  return value.slice(0, 10);
}

function makeDemoData(): DemoData {
  const start = new Date("2026-12-07T12:00:00+05:30");
  const startDate = dayAt(start, 0);
  const stops: TripStop[] = [
    { id: "demo-jaipur", trip_id: demoTripId, name: "Jaipur", order_index: 10, arrival_time: dayAt(start, 0, 16), departure_time: dayAt(start, 1, 9), duration_hours: null, notes: null, travel_mode_to_next: "car" },
    { id: "demo-ajmer", trip_id: demoTripId, name: "Ajmer", order_index: 20, arrival_time: dayAt(start, 3, 10), departure_time: dayAt(start, 3, 18), duration_hours: null, notes: "Neha boards here on Day 4", travel_mode_to_next: "car" },
    { id: "demo-pushkar", trip_id: demoTripId, name: "Pushkar", order_index: 30, arrival_time: dayAt(start, 4, 10), departure_time: dayAt(start, 4, 12), duration_hours: null, notes: "Riya leaves here on Day 5", travel_mode_to_next: "bus" },
  ];
  const members: TripMember[] = [
    { id: "demo-aman", user_id: "demo-aman", display_name: "Aman", role: "admin", joined_at: dayAt(start, 0, 9), joined_stop_id: null, left_at: null, left_stop_id: null },
    { id: "demo-riya", user_id: "demo-riya", display_name: "Riya", role: "member", joined_at: dayAt(start, 0, 9), joined_stop_id: null, left_at: stops[2].departure_time, left_stop_id: stops[2].id },
    { id: "demo-karan", user_id: "demo-karan", display_name: "Karan", role: "member", joined_at: dayAt(start, 0, 9), joined_stop_id: null, left_at: null, left_stop_id: null },
    { id: "demo-neha", user_id: "demo-neha", display_name: "Neha", role: "member", joined_at: stops[1].arrival_time!, joined_stop_id: stops[1].id, left_at: null, left_stop_id: null },
  ];
  const demoExpense = (
    id: string,
    title: string,
    amount: number,
    category: TripExpense["category"],
    day: number,
    payer: string,
    memberIds: string[],
    fixed = false,
    stopId: string | null = null,
  ): [TripExpense, ExpenseSplit[]] => {
    const expense: TripExpense = {
      id,
      trip_id: demoTripId,
      title,
      amount_paise: amount,
      category,
      expense_date: dayAt(start, day, 17),
      stop_id: stopId,
      paid_by_member_id: payer,
      split_type: "equal",
      is_fixed_cost: fixed,
    };
    const expenseSplits = calculateEqualSplits(amount, memberIds).map(
      ({ memberId, sharePaise }) => ({
        id: `${id}-split-${memberId}`,
        expense_id: id,
        member_id: memberId,
        share_paise: sharePaise,
      }),
    );
    return [expense, expenseSplits];
  };
  const expensesAndSplits = [
    demoExpense("demo-hotel", "Jaipur Hotel Booking", 900_000, "stay", 0, "demo-aman", ["demo-aman", "demo-riya", "demo-karan"], true, stops[0].id),
    demoExpense("demo-dinner", "Dinner in Jaipur", 240_000, "food", 1, "demo-riya", ["demo-aman", "demo-riya", "demo-karan"], false, stops[0].id),
    demoExpense("demo-scooter", "Scooter Rental", 120_000, "transport", 3, "demo-karan", ["demo-aman", "demo-riya", "demo-karan", "demo-neha"], false, stops[1].id),
    demoExpense("demo-boat-ride", "Udaipur Lake Boat Ride", 150_000, "activities", 4, "demo-aman", ["demo-aman", "demo-karan", "demo-neha"]),
  ];

  return {
    trip: {
      id: demoTripId,
      name: "Rajasthan Trip",
      origin: "Delhi",
      destination: "Udaipur",
      start_date: startDate,
      end_date: dayAt(start, 5),
      currency: "INR",
      status: "active",
      origin_lat: null,
      origin_lng: null,
      origin_notes: null,
      origin_duration_hours: null,
      destination_lat: null,
      destination_lng: null,
      destination_notes: null,
      destination_duration_hours: null,
    },
    members,
    stops,
    originTravelMode: "train",
    expenses: expensesAndSplits.map(([expense]) => expense),
    splits: expensesAndSplits.flatMap(([, expenseSplits]) => expenseSplits),
  };
}

export default function DemoPage() {
  const router = useRouter();
  const currentTime = useCurrentTime();
  const [data, setData] = useState(makeDemoData);
  const [activeTab, setActiveTab] = useState<DemoTab>("Route");
  const [activeRoleId, setActiveRoleId] = useState("demo-aman");
  const [resetVersion, setResetVersion] = useState(0);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [conciergeCache, setConciergeCache] = useState<ConciergeCache>(createEmptyConciergeCache);

  const activeRole = data.members.find((member) => member.id === activeRoleId) ?? data.members[0];
  const isAdmin = activeRole.role === "admin";
  const previewEndTime = selectedDay === null
    ? null
    : getTripDayEnd(data.trip.start_date, selectedDay).getTime();
  const visibleMembers = previewEndTime === null
    ? data.members
    : data.members
      .filter((member) => Date.parse(member.joined_at) <= previewEndTime)
      .map((member) => member.left_at && Date.parse(member.left_at) > previewEndTime
        ? { ...member, left_at: null, left_stop_id: null }
        : member);
  const visibleExpenses = previewEndTime === null
    ? data.expenses
    : data.expenses.filter((expense) => Date.parse(expense.expense_date) <= previewEndTime);
  const visibleExpenseIds = useMemo(
    () => new Set(visibleExpenses.map((expense) => expense.id)),
    [visibleExpenses],
  );
  const visibleSplits = previewEndTime === null
    ? data.splits
    : data.splits.filter((split) => visibleExpenseIds.has(split.expense_id));
  const membershipAsOf = previewEndTime ?? currentTime;
  const activeMembers = visibleMembers.filter((member) =>
    !member.left_at || Date.parse(member.left_at) > membershipAsOf,
  );
  const totalSpent = visibleExpenses.reduce((total, expense) => total + expense.amount_paise, 0);
  const refreshDemo = useCallback(async () => {}, []);
  const tripSummary = useMemo(() => ({
    name: data.trip.name,
    origin: data.trip.origin,
    destination: data.trip.destination,
    start_date: data.trip.start_date,
    end_date: data.trip.end_date,
    status: data.trip.status,
    stops: data.stops,
  }), [data.stops, data.trip.destination, data.trip.end_date, data.trip.name, data.trip.origin, data.trip.start_date, data.trip.status]);

  function resetDemo() {
    let storageError = "";
    try {
      window.localStorage.removeItem(settledStorageKey);
    } catch (caught) {
      storageError = caught instanceof Error ? `Demo reset could not clear saved payment marks: ${caught.message}` : "Demo reset could not clear saved payment marks.";
    }
    setData(makeDemoData());
    setActiveRoleId("demo-aman");
    setActiveTab("Route");
    setSelectedDay(null);
    setResetVersion((version) => version + 1);
    setConciergeCache(createEmptyConciergeCache());
    setError(storageError);
  }

  async function setDemoMemberRoute(
    member: TripMember,
    bounds: { joinedStopId: string | null; joinedAt: string; leftStopId: string | null; leftAt: string | null },
  ) {
    if (!isAdmin || selectedDay !== null) throw new Error("Only the demo admin can change member route dates.");
    setData((current) => ({
      ...current,
      members: current.members.map((item) => item.id === member.id
        ? {
          ...item,
          joined_stop_id: bounds.joinedStopId,
          joined_at: bounds.joinedAt,
          left_stop_id: bounds.leftStopId,
          left_at: bounds.leftAt,
        }
        : item),
    }));
  }

  async function leaveDemoTripFromRoute(exitStopId: string, exitAt: string) {
    if (
      isAdmin ||
      selectedDay !== null ||
      !activeRole ||
      (activeRole.left_at && Date.parse(activeRole.left_at) <= Date.now())
    ) {
      throw new Error("Only an active non-admin demo member can leave from the route.");
    }
    setData((current) => ({
      ...current,
      members: current.members.map((member) => member.id === activeRole.id
        ? { ...member, left_stop_id: exitStopId, left_at: exitAt }
        : member),
    }));
  }

  function changeTripStatus() {
    if (!isAdmin || selectedDay !== null) return;
    const nextStatus = data.trip.status === "closed" ? "active" : "closed";
    const message = nextStatus === "closed"
      ? "Close this demo trip and finalize the current settlement?"
      : "Reopen the demo trip and unlock route and expense edits?";
    if (!window.confirm(message)) return;
    setData((current) => ({ ...current, trip: { ...current.trip, status: nextStatus } }));
    if (nextStatus === "closed") {
      playRubberStamp();
      setActiveTab("Settlement");
    }
  }

  return (
    <main className="app-page trip-page demo-page">
      <header className="topbar app-topbar">
        <Brand />
        <div className="topbar-actions">
          <button className="back-link" onClick={() => router.push("/")}><ArrowLeft size={16} /> Back home</button>
        </div>
      </header>
      <div className="trip-shell">
        <section aria-label="Demo mode controls" className="demo-mode-banner">
          <div className="demo-mode-copy">
            <span className="demo-mode-icon">✳</span>
            <span><strong>Demo Mode</strong><small>Explore everything — changes stay in this demo.</small></span>
          </div>
          <div className="demo-mode-actions">
            <div aria-label="Switch demo role" className="demo-role-switcher" role="group">
              {[
                { id: "demo-aman", label: "Admin: Aman" },
                { id: "demo-riya", label: "Member: Riya" },
                { id: "demo-neha", label: "Late Joiner: Neha" },
              ].map((role) => (
                <button aria-pressed={activeRoleId === role.id} className={activeRoleId === role.id ? "selected" : ""} key={role.id} onClick={() => setActiveRoleId(role.id)} type="button">{role.label}</button>
              ))}
            </div>
            <button className="demo-reset-button" onClick={resetDemo} type="button">Reset Demo</button>
          </div>
        </section>

        <div className="trip-overview">
          <span aria-hidden="true" className="trip-ticket-notch ticket-notch-left" />
          <span aria-hidden="true" className="trip-ticket-notch ticket-notch-right" />
          <div className="trip-overview-top">
            <div className="trip-breadcrumb"><button onClick={() => router.push("/")}>TripSplit</button><span>/</span><span>{data.trip.name}</span></div>
            <div className="demo-ticket-serial"><span>TICKET NO.</span><strong>DEMO-RAJ-01</strong></div>
            <div className="trip-header-actions">
              {isAdmin && <button className={`trip-status-button ${data.trip.status === "closed" ? "reopen" : "close"}`} disabled={selectedDay !== null} onClick={changeTripStatus}>{data.trip.status === "closed" ? "Reopen Trip" : "Close Trip & Finalize Settlement"}</button>}
              <span className="demo-current-role"><Users size={13} /> Viewing as {activeRole.display_name}</span>
            </div>
          </div>
          <div className="trip-title-line">
            <div className="trip-title-copy">
              <span className="eyebrow"><span className="eyebrow-dot" /> TRIP STATUS</span>
              <SplitFlapText className="trip-status-flap" value={data.trip.status === "closed" ? "ARRIVED / CLOSED" : "BOARDING"} />
              <h1>{data.trip.name}</h1>
            </div>
            <div className="trip-title-stats"><span><CalendarDays size={15} />{formatDate(data.trip.start_date, { day: "numeric", month: "short" })} – {formatDate(data.trip.end_date, { day: "numeric", month: "short", year: "numeric" })}</span><span><Users size={15} />{activeMembers.length} travelers</span></div>
          </div>
          <div className="trip-route-banner"><span className="route-pin"><MapPin size={17} /></span><SplitFlapText className="route-name-flap" value={data.trip.origin} tone="ink" /><span className="route-dash" /><Navigation size={15} className="route-vehicle" /><span className="route-dash" /><span className="route-pin destination"><MapPin size={17} /></span><SplitFlapText className="route-name-flap" value={data.trip.destination} tone="ink" /><span className="route-spacer" /><span className="route-length">{data.stops.length} {data.stops.length === 1 ? "stop" : "stops"}</span></div>
        </div>
        {data.trip.status === "closed" && <div className="trip-closed-banner"><span><Check size={16} /></span><div><strong>Trip Closed — Final Settlement Ready</strong><small>Route and expense edits are locked. The end-of-trip report is ready.</small></div><span className="closed-rubber-stamp">TRIP CLOSED</span></div>}
        <TimeMachineBar
          endDate={data.trip.end_date}
          onSelectDay={setSelectedDay}
          selectedDay={selectedDay}
          startDate={data.trip.start_date}
        />
        <nav aria-label="Trip sections" className="trip-tabs">
          {tabs.map(({ name, icon: Icon }) => <button aria-current={activeTab === name ? "page" : undefined} className={activeTab === name ? "active" : ""} key={name} onClick={() => { if (activeTab !== name) playMechanicalClick(); setActiveTab(name); }}><Icon size={16} /><span>{name}</span>{name === "Expenses" && visibleExpenses.length > 0 && <i>{visibleExpenses.length}</i>}</button>)}
        </nav>
        {error && <AlertMessage>{error}</AlertMessage>}
        <section className="trip-content">
          {activeTab === "Route" && (
            <div className="content-two-col">
              <RoutePlanner
                key={`demo-route-${resetVersion}-${data.trip.status}`}
                client={null}
                conciergeCache={conciergeCache}
                destination={data.trip.destination}
                isClosed={data.trip.status === "closed" || selectedDay !== null}
                members={visibleMembers}
                onDemoOriginTravelModeChange={(mode) => setData((current) => ({ ...current, originTravelMode: mode }))}
                onDemoStopsChange={(stops) => setData((current) => ({ ...current, stops }))}
                onDemoTripRouteChange={(fields) => setData((current) => ({
                  ...current,
                  trip: { ...current.trip, ...fields },
                  originTravelMode: fields.origin_travel_mode,
                }))}
                onConciergeCacheUpdate={(update) => setConciergeCache(update)}
                onError={setError}
                onRefresh={refreshDemo}
                origin={data.trip.origin}
                originTravelMode={data.originTravelMode}
                routeTripFields={{
                  ...data.trip,
                  origin_travel_mode: data.originTravelMode,
                } satisfies RouteDirectionTripFields}
                stops={data.stops}
                tripEndDate={data.trip.end_date}
                tripId={data.trip.id}
                tripName={data.trip.name}
                tripStartDate={data.trip.start_date}
              />
              <aside className="trip-summary-card"><span className="eyebrow">TRIP AT A GLANCE</span><div className="summary-stat"><span className="summary-icon"><CalendarDays size={16} /></span><span><small>Travel dates</small><strong>6 days · INR</strong></span></div><div className="summary-stat"><span className="summary-icon"><Users size={16} /></span><span><small>Your crew</small><strong>{activeMembers.length} travelers</strong></span></div><div className="summary-stat"><span className="summary-icon"><CircleDollarSign size={16} /></span><span><small>Group spending</small><strong>{formatMoney(totalSpent, data.trip.currency)}</strong></span></div><div className="summary-note">Try adding a stop, changing a travel mode, or closing the trip.</div></aside>
            </div>
          )}
          {activeTab === "Expenses" && <ExpenseTracker
            key={`demo-expenses-${resetVersion}-${data.trip.status}`}
            client={null}
            currency={data.trip.currency}
            defaultExpenseDate={dateInputValue(data.trip.start_date)}
            expenses={visibleExpenses}
            isAdmin={isAdmin}
            isClosed={data.trip.status === "closed" || selectedDay !== null}
            members={visibleMembers}
            onDemoExpenseChange={(expenses, splits) => setData((current) => ({ ...current, expenses, splits }))}
            onError={setError}
            onRefresh={refreshDemo}
            splits={visibleSplits}
            stops={data.stops}
            tripId={data.trip.id}
          />}
          {activeTab === "Members" && <TripMembers
            canLeaveTrip={Boolean(!isAdmin && activeRole && (!activeRole.left_at || Date.parse(activeRole.left_at) > currentTime) && selectedDay === null)}
            canManageMembers={isAdmin && selectedDay === null}
            currency={data.trip.currency}
            currentMemberId={activeRole.id}
            expenses={visibleExpenses}
            joinedTodayDay={selectedDay}
            members={visibleMembers}
            onLeaveTrip={leaveDemoTripFromRoute}
            onSetRouteBounds={setDemoMemberRoute}
            splits={visibleSplits}
            stops={data.stops}
            tripStartDate={data.trip.start_date}
            userId={activeRole.id}
          />}
          {activeTab === "Settlement" && <SettlementAnalytics
            key={`demo-settlement-${resetVersion}`}
            activeMemberCount={activeMembers.length}
            currency={data.trip.currency}
            expenses={visibleExpenses}
            isClosed={data.trip.status === "closed" && selectedDay === null}
            members={visibleMembers}
            readOnly={selectedDay !== null}
            splits={visibleSplits}
            tripId={demoTripId}
            trip={tripSummary}
          />}
        </section>
      </div>
      <footer className="app-footer"><span>Plan together, wherever you’re going.</span><span>TripSplit <span className="footer-dot">·</span> 2026</span></footer>
    </main>
  );
}
