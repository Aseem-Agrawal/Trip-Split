"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AlertMessage, formatDate, Modal } from "@/components/ui";
import { playRubberStamp } from "@/lib/retroSfx";
import { getTripDayEnd, getTripDayNumber } from "@/components/TimeMachineBar";
import { calculateBalancesAndSettlement } from "@/lib/settlement";
import { useCurrentTime } from "@/lib/use-current-time";
import type { ExpenseSplit, TripExpense, TripMember, TripStop } from "@/lib/trip-types";

type RouteBounds = {
  joinedStopId: string | null;
  joinedAt: string;
  leftStopId: string | null;
  leftAt: string | null;
};

function toLocalDateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function toIsoDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function stopDateInput(stop: TripStop | undefined) {
  const value = stop?.arrival_time ?? stop?.departure_time;
  return toLocalDateTimeInput(value ?? null);
}

function tripDay(value: string, tripStartDate?: string) {
  const day = tripStartDate ? getTripDayNumber(value, tripStartDate) : null;
  return day === null
    ? formatDate(value, { day: "numeric", month: "short", year: "numeric" })
    : `DAY ${day} · ${formatDate(value, { day: "numeric", month: "short", year: "numeric" })}`;
}

export default function TripMembers({
  members,
  expenses,
  splits,
  currency,
  userId,
  tripStartDate,
  stops,
  joinedTodayDay = null,
  canManageMembers,
  currentMemberId,
  canLeaveTrip,
  onSetRouteBounds,
  onLeaveTrip,
}: {
  members: TripMember[];
  expenses: TripExpense[];
  splits: ExpenseSplit[];
  currency: string;
  userId?: string;
  tripStartDate?: string;
  stops: TripStop[];
  joinedTodayDay?: number | null;
  canManageMembers: boolean;
  currentMemberId?: string;
  canLeaveTrip: boolean;
  onSetRouteBounds: (member: TripMember, bounds: RouteBounds) => Promise<void>;
  onLeaveTrip: (exitStopId: string, exitAt: string) => Promise<void>;
}) {
  const currentTime = useCurrentTime();
  const [editingMember, setEditingMember] = useState<TripMember | null>(null);
  const [leavingSelf, setLeavingSelf] = useState(false);
  const [joinedStopId, setJoinedStopId] = useState("");
  const [joinedAt, setJoinedAt] = useState("");
  const [leftStopId, setLeftStopId] = useState("");
  const [leftAt, setLeftAt] = useState("");
  const [savingRoute, setSavingRoute] = useState(false);
  const [formError, setFormError] = useState("");
  const orderedStops = useMemo(() => [...stops].sort((a, b) => a.order_index - b.order_index), [stops]);
  const stopNameById = useMemo(() => new Map(stops.map((stop) => [stop.id, stop.name])), [stops]);
  const membershipAsOf = joinedTodayDay !== null && tripStartDate
    ? getTripDayEnd(tripStartDate, joinedTodayDay).getTime()
    : currentTime;
  const activeCount = members.filter((member) =>
    !member.left_at || Date.parse(member.left_at) > membershipAsOf,
  ).length;
  const balancesByMember = useMemo(() => new Map(
    calculateBalancesAndSettlement(members, expenses, splits).balances
      .map((balance) => [balance.memberId, balance]),
  ), [expenses, members, splits]);
  const earliestJoinedAt = members.reduce<number | null>((earliest, member) => {
    const joinedAt = Date.parse(member.joined_at);
    return Number.isFinite(joinedAt) && (earliest === null || joinedAt < earliest) ? joinedAt : earliest;
  }, null);

  function openRouteEditor(member: TripMember, selfExitOnly = false) {
    setEditingMember(member);
    setLeavingSelf(selfExitOnly);
    setJoinedStopId(member.joined_stop_id ?? "");
    setJoinedAt(toLocalDateTimeInput(member.joined_at));
    setLeftStopId(member.left_stop_id ?? "");
    setLeftAt(toLocalDateTimeInput(member.left_at));
    setFormError("");
  }

  function closeRouteEditor() {
    setEditingMember(null);
    setLeavingSelf(false);
    setFormError("");
  }

  async function saveRouteBounds(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMember) return;
    const joinedDate = toIsoDateTime(joinedAt);
    const exitDate = leftAt ? toIsoDateTime(leftAt) : null;
    if (!leavingSelf && !joinedDate) {
      setFormError("Choose a valid entry date.");
      return;
    }
    if (!leftStopId && exitDate) {
      setFormError("Choose an exit stop or clear the exit date.");
      return;
    }
    if (leftStopId && !exitDate) {
      setFormError("Choose an exit date for the selected stop.");
      return;
    }
    if (leavingSelf && (!leftStopId || !exitDate)) {
      setFormError("Choose an exit stop and date to leave the trip.");
      return;
    }
    if (joinedDate && exitDate && new Date(exitDate).getTime() < new Date(joinedDate).getTime()) {
      setFormError("The exit date cannot be before the entry date.");
      return;
    }
    if (joinedStopId && leftStopId) {
      const entryOrder = orderedStops.find((stop) => stop.id === joinedStopId)?.order_index;
      const exitOrder = orderedStops.find((stop) => stop.id === leftStopId)?.order_index;
      if (entryOrder !== undefined && exitOrder !== undefined && exitOrder < entryOrder) {
        setFormError("The exit stop cannot be before the entry stop.");
        return;
      }
    }
    setSavingRoute(true);
    setFormError("");
    try {
      if (leavingSelf) {
        await onLeaveTrip(leftStopId, exitDate ?? "");
      } else {
        await onSetRouteBounds(editingMember, {
          joinedStopId: joinedStopId || null,
          joinedAt: joinedDate ?? editingMember.joined_at,
          leftStopId: leftStopId || null,
          leftAt: exitDate,
        });
      }
      closeRouteEditor();
      playRubberStamp();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Could not save route dates.");
    } finally {
      setSavingRoute(false);
    }
  }

  return (
    <div className="tab-panel">
      <div className="section-heading">
        <div><span className="eyebrow">YOUR TRAVEL CREW</span><h2>Members <span className="heading-count">{members.length}</span></h2></div>
        <span className="subtle-count">{activeCount} active</span>
      </div>
      {canLeaveTrip && currentMemberId && members.find((member) => member.id === currentMemberId) &&
        <div className="leave-route-panel">
          <div>
            <strong>Leaving before the final stop?</strong>
            <small>Your past expenses and balances stay locked in. You will be excluded from expenses after this stop/date.</small>
          </div>
          <button className="button button-secondary" onClick={() => openRouteEditor(members.find((member) => member.id === currentMemberId)!, true)} type="button">
            Leave Trip Mid-Route
          </button>
        </div>}
      <div className="member-list">
        {members.map((member, index) => {
          const balance = balancesByMember.get(member.id);
          const netBalance = balance?.netBalance ?? 0;
          const hasDeparted = Boolean(member.left_at && Date.parse(member.left_at) <= membershipAsOf);
          return (
            <article className={`member-row passport-card ${hasDeparted ? "member-left" : ""}`} key={member.id}>
            <div className="passport-card-inner">
              <div className="passport-card-header">
                <span>PASSPORT // NO. {String(index + 1).padStart(2, "0")}</span>
                <span className={`passport-role-badge ${member.role === "admin" ? "passport-role-admin" : "passport-role-member"}`}>
                  {member.role === "admin" ? "CAPTAIN" : "TRAVELLER"}
                </span>
              </div>
              <div className="passport-card-main">
                <span
                  className="passport-monogram"
                  style={{ backgroundColor: ["#F56438", "#FCAB20", "#59AC99", "#E7363C", "#3E446E"][index % 5] }}
                >
                  {member.display_name.trim().charAt(0).toUpperCase() || "?"}
                </span>
                <div className="passport-member-copy">
                  <strong>{member.display_name}{member.user_id === userId && <>{" "}<span className="you-tag">you</span></>}</strong>
                  <div className="member-passport-stamps">
                    <span className="passport-stamp stamp-entry">
                      ENTRY{member.joined_stop_id ? ` AT ${stopNameById.get(member.joined_stop_id) ?? "ROUTE STOP"}` : ""} · {tripDay(member.joined_at, tripStartDate)}
                    </span>
                    {earliestJoinedAt !== null && Date.parse(member.joined_at) > earliestJoinedAt &&
                      <span className="passport-stamp stamp-late">LATE JOINER</span>}
                    {joinedTodayDay !== null && tripStartDate &&
                      getTripDayNumber(member.joined_at, tripStartDate) === joinedTodayDay &&
                      <span className="passport-stamp stamp-joined-today">JOINED TODAY</span>}
                    {member.left_at && <span className="passport-stamp stamp-departed">{hasDeparted ? "DEPARTED" : "DEPARTS"}{member.left_stop_id ? ` AT ${stopNameById.get(member.left_stop_id) ?? "ROUTE STOP"}` : ""} · {tripDay(member.left_at, tripStartDate)}</span>}
                  </div>
                </div>
              </div>
              {canManageMembers && (
                <div className="passport-card-actions">
                  <button className="mark-left-button passport-mark-left" onClick={() => openRouteEditor(member)} type="button">
                    Set Entry / Exit Stop
                  </button>
                </div>
              )}
              <div className="passport-financial-strip">
                <span><small>PAID</small><strong>{formatDateAmount(balance?.totalPaid ?? 0, currency)}</strong></span>
                <span><small>SHARE</small><strong>{formatDateAmount(balance?.totalConsumed ?? 0, currency)}</strong></span>
                <span className={netBalance > 0 ? "passport-net-positive" : netBalance < 0 ? "passport-net-negative" : "passport-net-neutral"}>
                  <small>NET</small>
                  <strong>{netBalance > 0 ? "+" : netBalance < 0 ? "−" : ""}{formatDateAmount(Math.abs(netBalance), currency)}</strong>
                </span>
              </div>
            </div>
            </article>
          );
        })}
      </div>
      {editingMember && (
        <Modal
          description={leavingSelf
            ? "Choose where and when you leave this trip."
            : `Adjust ${editingMember.display_name}'s entry and exit on the route.`}
          onClose={closeRouteEditor}
          title={leavingSelf ? "Leave Trip Mid-Route" : "Set Entry / Exit Stop"}
        >
          <form className="stack-form modal-form route-bounds-form" onSubmit={(event) => void saveRouteBounds(event)}>
            {!leavingSelf && (
              <>
                <label>Entry stop
                  <select
                    onChange={(event) => {
                      setJoinedStopId(event.target.value);
                      const stop = orderedStops.find((item) => item.id === event.target.value);
                      if (stop) setJoinedAt(stopDateInput(stop));
                      else if (tripStartDate) setJoinedAt(`${tripStartDate}T00:00`);
                    }}
                    value={joinedStopId}
                  >
                    <option value="">Trip Start</option>
                    {orderedStops.map((stop) => <option key={stop.id} value={stop.id}>{stop.name}</option>)}
                  </select>
                </label>
                <label>Entry date &amp; time
                  <input onChange={(event) => setJoinedAt(event.target.value)} required type="datetime-local" value={joinedAt} />
                </label>
              </>
            )}
            <label>Exit stop
              <select
                onChange={(event) => {
                  setLeftStopId(event.target.value);
                  const stop = orderedStops.find((item) => item.id === event.target.value);
                  if (stop) setLeftAt(stopDateInput(stop));
                  else setLeftAt("");
                }}
                value={leftStopId}
              >
                <option value="">No exit set</option>
                {orderedStops.map((stop) => <option key={stop.id} value={stop.id}>{stop.name}</option>)}
              </select>
            </label>
            {leftStopId && (
              <label>Exit date &amp; time
                <input onChange={(event) => setLeftAt(event.target.value)} required type="datetime-local" value={leftAt} />
              </label>
            )}
            <p className="route-bounds-notice">
              Your past expenses and balances stay locked in. You will be excluded from expenses after this stop/date.
            </p>
            {leftStopId && !leavingSelf && <button className="route-clear-exit" onClick={() => { setLeftStopId(""); setLeftAt(""); }} type="button">Clear exit date and stop</button>}
            {formError && <AlertMessage>{formError}</AlertMessage>}
            <button className="button button-primary button-wide" disabled={savingRoute} type="submit">
              {savingRoute ? "Saving route dates…" : leavingSelf ? "Confirm exit" : "Save route dates"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function formatDateAmount(amountPaise: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: amountPaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amountPaise / 100);
}
