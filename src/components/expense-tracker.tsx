"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ArrowDownLeft, CircleDollarSign, Plus } from "lucide-react";
import { AlertMessage, formatDate, formatMoney, Modal } from "@/components/ui";
import { EmptyStateIllustration } from "@/components/RetroIllustrations";
import { playCashRegisterBell, playTypewriterClack } from "@/lib/retroSfx";
import {
  calculateBalancesAndSettlement,
  calculateEqualSplits,
  getEligibleMembers,
} from "@/lib/settlement";
import type { ExpenseCategory, ExpenseSplit, TripExpense, TripMember, TripStop } from "@/lib/trip-types";
import type { SupabaseClient } from "@supabase/supabase-js";

const categories: { value: ExpenseCategory; label: string }[] = [
  { value: "stay", label: "Stay" },
  { value: "food", label: "Food" },
  { value: "transport", label: "Transport" },
  { value: "activities", label: "Activities" },
  { value: "shopping", label: "Shopping" },
  { value: "other", label: "Other" },
];

function localDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function expenseDateForDay(date: string) {
  return new Date(`${date}T23:59:59.999`);
}

function parsePaise(value: string) {
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(value.trim());
  if (!match) return null;
  const rupees = Number(match[1]);
  const paise = Number((match[2] ?? "").padEnd(2, "0") || 0);
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) && total <= 2_147_483_647 ? total : null;
}

function memberEligibility(
  member: TripMember,
  expenseDate: Date,
  stops: TripStop[],
  expenseStopId: string,
) {
  const time = expenseDate.getTime();
  const stopName = (id: string | null) => id ? stops.find((stop) => stop.id === id)?.name : null;
  if (new Date(member.joined_at).getTime() > time) {
    return `Joined at ${stopName(member.joined_stop_id) ?? "a later date"}`;
  }
  if (member.left_at && time > new Date(member.left_at).getTime()) {
    return `Left at ${stopName(member.left_stop_id) ?? "an earlier date"}`;
  }
  const expenseStop = stops.find((stop) => stop.id === expenseStopId);
  if (expenseStop && member.joined_stop_id) {
    const joinedStop = stops.find((stop) => stop.id === member.joined_stop_id);
    if (joinedStop && joinedStop.order_index > expenseStop.order_index) return `Joined at ${joinedStop.name}`;
  }
  if (expenseStop && member.left_stop_id) {
    const leftStop = stops.find((stop) => stop.id === member.left_stop_id);
    if (leftStop && expenseStop.order_index > leftStop.order_index) return `Left at ${leftStop.name}`;
  }
  return null;
}

export default function ExpenseTracker({
  client,
  tripId,
  members,
  stops,
  expenses,
  splits,
  currency,
  isAdmin,
  isClosed,
  onRefresh,
  onError,
  onDemoExpenseChange,
  defaultExpenseDate,
}: {
  client: SupabaseClient | null;
  tripId: string;
  members: TripMember[];
  stops: TripStop[];
  expenses: TripExpense[];
  splits: ExpenseSplit[];
  currency: string;
  isAdmin: boolean;
  isClosed: boolean;
  onRefresh: () => Promise<void>;
  onError: (message: string) => void;
  onDemoExpenseChange?: (expenses: TripExpense[], splits: ExpenseSplit[]) => void;
  defaultExpenseDate?: string;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [expenseDate, setExpenseDate] = useState(defaultExpenseDate ?? localDateString);
  const [stopId, setStopId] = useState("");
  const [fixedCost, setFixedCost] = useState(false);
  const [paidById, setPaidById] = useState("");
  const [splitType, setSplitType] = useState<"equal" | "exact">("equal");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [shareInputs, setShareInputs] = useState<Record<string, string>>({});

  const balanceSummary = useMemo(
    () => calculateBalancesAndSettlement(members, expenses, splits),
    [expenses, members, splits],
  );
  const balanceByMember = useMemo(
    () => new Map(balanceSummary.balances.map((balance) => [balance.memberId, balance])),
    [balanceSummary],
  );
  const expenseDateValue = expenseDate ? expenseDateForDay(expenseDate) : new Date(Number.NaN);
  const amountPaise = parsePaise(amount);
  const exactShares = selectedMemberIds.map((memberId) => ({
    memberId,
    sharePaise: parsePaise(shareInputs[memberId] ?? ""),
  }));
  const enteredShareTotal = exactShares.reduce((sum, share) => sum + (share.sharePaise ?? 0), 0);
  const remainingPaise = (amountPaise ?? 0) - enteredShareTotal;

  function openExpenseModal() {
    if (isClosed) return;
    playTypewriterClack();
    const date = defaultExpenseDate ?? localDateString();
    const eligible = getEligibleMembers(members, { date: expenseDateForDay(date) }, stops);
    setTitle("");
    setAmount("");
    setCategory("food");
    setExpenseDate(date);
    setStopId("");
    setFixedCost(false);
    setPaidById(members.find((member) => !member.left_at)?.id ?? members[0]?.id ?? "");
    setSplitType("equal");
    setSelectedMemberIds(eligible.map((member) => member.id));
    setShareInputs({});
    setFormError("");
    onError("");
    setDialogOpen(true);
  }

  function changeExpenseDate(date: string) {
    setExpenseDate(date);
    setSelectedMemberIds(getEligibleMembers(members, { date: expenseDateForDay(date), stopId }, stops).map((member) => member.id));
    setShareInputs({});
  }

  function changeExpenseStop(nextStopId: string) {
    setStopId(nextStopId);
    setSelectedMemberIds(getEligibleMembers(
      members,
      { date: expenseDateForDay(expenseDate), stopId: nextStopId },
      stops,
    ).map((member) => member.id));
    setShareInputs({});
  }

  function toggleMember(memberId: string, checked: boolean) {
    setSelectedMemberIds((selected) => checked
      ? selected.includes(memberId) ? selected : [...selected, memberId]
      : selected.filter((id) => id !== memberId));
  }

  async function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isClosed) return;
    setFormError("");
    if (!amountPaise || amountPaise <= 0) {
      setFormError("Enter an amount greater than zero with no more than two decimal places.");
      return;
    }
    if (!selectedMemberIds.length) {
      setFormError("Select at least one member to split this expense.");
      return;
    }
    if (!paidById) {
      setFormError("Choose who paid for this expense.");
      return;
    }

    let shares: { memberId: string; sharePaise: number }[];
    if (splitType === "equal") {
      shares = calculateEqualSplits(amountPaise, selectedMemberIds);
    } else {
      if (exactShares.some((share) => share.sharePaise === null)) {
        setFormError("Enter a valid share for each selected member.");
        return;
      }
      if (remainingPaise !== 0) {
        setFormError("Exact shares must add up to the expense total.");
        return;
      }
      shares = exactShares.map((share) => ({
        memberId: share.memberId,
        sharePaise: share.sharePaise ?? 0,
      }));
    }

    setSaving(true);
    let saveError: string | null = null;
    try {
      if (client) {
        const { error } = await client.rpc("create_expense_with_splits", {
          p_trip_id: tripId,
          p_title: title.trim(),
          p_amount_paise: amountPaise,
          p_category: category,
          p_expense_date: expenseDateForDay(expenseDate).toISOString(),
          p_paid_by_member_id: paidById,
          p_split_type: splitType,
          p_is_fixed_cost: fixedCost,
          p_member_ids: shares.map((share) => share.memberId),
          p_shares_paise: shares.map((share) => share.sharePaise),
          p_stop_id: stopId || null,
        });
        saveError = error?.message ?? null;
      } else if (onDemoExpenseChange) {
        const expenseId = `demo-expense-${expenses.length + 1}`;
        const newExpense: TripExpense = {
          id: expenseId,
          trip_id: tripId,
          title: title.trim(),
          amount_paise: amountPaise,
          category,
          expense_date: expenseDateForDay(expenseDate).toISOString(),
          stop_id: stopId || null,
          paid_by_member_id: paidById,
          split_type: splitType,
          is_fixed_cost: fixedCost,
        };
        const newSplits = shares.map((share, index): ExpenseSplit => ({
          id: `${expenseId}-split-${index}`,
          expense_id: expenseId,
          member_id: share.memberId,
          share_paise: share.sharePaise,
        }));
        onDemoExpenseChange([...expenses, newExpense], [...splits, ...newSplits]);
      } else {
        saveError = "Expense storage is unavailable.";
      }
    } catch (caught) {
      saveError = caught instanceof Error ? caught.message : "Could not save expense right now.";
    } finally {
      setSaving(false);
    }
    if (saveError) {
      setFormError(saveError);
      return;
    }
    playCashRegisterBell();
    setDialogOpen(false);
    await onRefresh();
  }

  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const eligibleIds = new Set(getEligibleMembers(
    members,
    { date: expenseDateValue, stopId },
    stops,
  ).map((member) => member.id));
  const splitsByExpense = useMemo(() => {
    const grouped = new Map<string, ExpenseSplit[]>();
    for (const split of splits) {
      const current = grouped.get(split.expense_id) ?? [];
      current.push(split);
      grouped.set(split.expense_id, current);
    }
    return grouped;
  }, [splits]);
  const stopNameById = useMemo(() => new Map(stops.map((stop) => [stop.id, stop.name])), [stops]);
  const memberCountLabel = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

  return (
    <div className="expense-tracker">
      <section aria-label="Live balances" className="live-balances">
        <div className="live-balances-heading">
          <div><span className="eyebrow"><span className="eyebrow-dot" /> LIVE</span><h3>Live Balances</h3></div>
          <span>{memberCountLabel(members.length)}</span>
        </div>
        {members.length ? (
          <div className="balance-strip">
            {members.map((member, index) => {
              const balance = balanceByMember.get(member.id)?.netBalance ?? 0;
              const state = balance > 0 ? "owed" : balance < 0 ? "owing" : "settled";
              return (
                <article className={`balance-chip balance-${state}`} key={member.id}>
                  <span className={`member-avatar avatar-${["lime", "coral", "blue", "violet"][index % 4]}`}>{member.display_name.charAt(0).toUpperCase()}</span>
                  <span className="balance-chip-info"><strong>{member.display_name}</strong><small>{state === "owed" ? "is owed" : state === "owing" ? "owes" : "settled"}</small></span>
                  <b>
                    {state === "owed"
                      ? `+${formatMoney(balance, currency)}`
                      : state === "owing"
                        ? `-${formatMoney(Math.abs(balance), currency)}`
                        : formatMoney(0, currency)}
                  </b>
                </article>
              );
            })}
          </div>
        ) : <p className="muted">Add trip members to start tracking balances.</p>}
      </section>

      <div className="section-heading expense-section-heading">
        <div><span className="eyebrow">THE SHARED TAB</span><h2>Expenses</h2></div>
        <button className="button button-primary" disabled={isClosed} onClick={openExpenseModal}><Plus size={16} /> Add Expense</button>
      </div>
      {expenses.length ? (
        <div className="expense-list">
          {expenses.map((expense) => (
            <article className="expense-row" key={expense.id}>
              <span className={`expense-category-icon expense-icon-${expense.category}`}><CircleDollarSign size={17} /></span>
              <span className="expense-description">
                <span className="expense-ledger-heading">
                  <strong>{expense.title}{expense.is_fixed_cost && <span className="fixed-cost-tag">Fixed cost</span>}</strong>
                  <span aria-hidden="true" className="expense-ledger-leader" />
                  <strong className="expense-amount">{formatMoney(expense.amount_paise, currency)}</strong>
                </span>
                <small>
                  <span className={`expense-category-tag category-tag-${expense.category}`}>{categories.find((item) => item.value === expense.category)?.label}</span>
                  <span className="expense-meta-text">Paid by {memberById.get(expense.paid_by_member_id)?.display_name ?? "trip member"} · {formatDate(expense.expense_date, { day: "numeric", month: "short" })}{expense.stop_id && stopNameById.has(expense.stop_id) ? ` · ${stopNameById.get(expense.stop_id)}` : ""}</span>
                </small>
                <span className="expense-participant-audit">
                  {(splitsByExpense.get(expense.id) ?? []).length}/{members.length} MEMBERS
                  {(splitsByExpense.get(expense.id) ?? []).flatMap((split) => {
                    const member = memberById.get(split.member_id);
                    if (!member) return [];
                    const joinedAt = member.joined_stop_id ? stopNameById.get(member.joined_stop_id) : null;
                    const leftAt = member.left_stop_id ? stopNameById.get(member.left_stop_id) : null;
                    return [
                      ...(joinedAt ? [`${member.display_name.toUpperCase()} JOINED AT ${joinedAt.toUpperCase()}`] : []),
                      ...(leftAt && member.left_at ? [`${member.display_name.toUpperCase()} LEFT AT ${leftAt.toUpperCase()}`] : []),
                    ];
                  }).map((audit) => <span key={audit}>{audit}</span>)}
                </span>
              </span>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-inline">
          <EmptyStateIllustration className="retro-empty-illustration" variant="expense" />
          <strong>No expenses just yet.</strong>
          <span>Add the first shared expense when your trip begins.</span>
        </div>
      )}

      {dialogOpen && !isClosed && (
        <Modal
          description="Log a shared cost and see how it changes the group balance."
          onClose={() => setDialogOpen(false)}
          title="Add Expense"
        >
          <form className="stack-form modal-form expense-form" onSubmit={(event) => void saveExpense(event)}>
            <label>What was it for?<input autoFocus maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Desert camp" required value={title} /></label>
            <div className="form-two-col">
              <label>Amount ({currency})<input inputMode="decimal" onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required value={amount} /></label>
              <label>Category<select onChange={(event) => setCategory(event.target.value as ExpenseCategory)} value={category}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            </div>
            <div className="form-two-col">
              <label>Expense date<input onChange={(event) => changeExpenseDate(event.target.value)} required type="date" value={expenseDate} /></label>
              <label>Paid by<select onChange={(event) => setPaidById(event.target.value)} required value={paidById}>{members.map((member) => <option key={member.id} value={member.id}>{member.display_name}{member.left_at && new Date(member.left_at).getTime() <= expenseDateValue.getTime() ? " · left" : ""}</option>)}</select></label>
            </div>
            {stops.length > 0 && (
              <label>Route stop (optional)
                <select onChange={(event) => changeExpenseStop(event.target.value)} value={stopId}>
                  <option value="">Not pinned to a stop</option>
                  {[...stops].sort((a, b) => a.order_index - b.order_index).map((stop) =>
                    <option key={stop.id} value={stop.id}>{stop.name}</option>)}
                </select>
              </label>
            )}
            <label className="fixed-cost-toggle"><input checked={fixedCost} onChange={(event) => setFixedCost(event.target.checked)} type="checkbox" /><span><strong>Fixed / upfront cost</strong><small>Hotel, tickets, or another prepaid group cost</small></span></label>
            <div className="split-type-control">
              <span>Split type</span>
              <div><button className={splitType === "equal" ? "selected" : ""} onClick={() => setSplitType("equal")} type="button">Equal split</button><button className={splitType === "exact" ? "selected" : ""} onClick={() => setSplitType("exact")} type="button">Exact shares</button></div>
            </div>
            <div className="split-members-heading"><strong>Who’s sharing?</strong><span>{memberCountLabel(selectedMemberIds.length)} selected</span></div>
            <div className="split-member-list">
              {members.map((member) => {
                const eligible = eligibleIds.has(member.id);
                const isSelected = selectedMemberIds.includes(member.id);
                const badge = memberEligibility(member, expenseDateValue, stops, stopId);
                return (
                  <div className={`split-member-row ${!eligible ? "split-member-ineligible" : ""}`} key={member.id}>
                    <label className="split-member-toggle">
                      <input checked={isSelected} disabled={!isAdmin && !eligible} onChange={(event) => toggleMember(member.id, event.target.checked)} type="checkbox" />
                      <span className={`member-avatar avatar-${["lime", "coral", "blue", "violet"][members.indexOf(member) % 4]}`}>{member.display_name.charAt(0).toUpperCase()}</span>
                      <span className="split-member-name"><strong>{member.display_name}</strong>{badge && <small className="eligibility-badge">{badge}</small>}</span>
                    </label>
                    {splitType === "exact" && isSelected && <label className="exact-share-input"><span className="sr-only">Share for {member.display_name}</span><input aria-label={`Share for ${member.display_name}`} inputMode="decimal" onChange={(event) => setShareInputs({ ...shareInputs, [member.id]: event.target.value })} placeholder="0.00" value={shareInputs[member.id] ?? ""} /></label>}
                  </div>
                );
              })}
            </div>
            {splitType === "equal" && amountPaise !== null && selectedMemberIds.length > 0 && <p className="split-preview">About {formatMoney(calculateEqualSplits(amountPaise, selectedMemberIds)[0]?.sharePaise ?? 0, currency)} each, balanced to the last paisa.</p>}
            {splitType === "exact" && <div className={`remaining-counter ${remainingPaise === 0 && amountPaise !== null ? "remaining-complete" : remainingPaise < 0 ? "remaining-over" : ""}`}><span>Remaining to split</span><strong>{formatMoney(Math.abs(remainingPaise), currency)}{remainingPaise < 0 ? " over" : ""}</strong></div>}
            {formError && <AlertMessage>{formError}</AlertMessage>}
            <button className="button button-primary button-wide" disabled={saving} type="submit">{saving ? "Saving expense…" : "Save expense"} <ArrowDownLeft size={15} /></button>
          </form>
        </Modal>
      )}
    </div>
  );
}

