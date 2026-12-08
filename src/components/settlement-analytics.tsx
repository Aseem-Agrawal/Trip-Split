"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Clipboard,
  Download,
  Printer,
  Scale,
  Wallet,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertMessage, formatDate, formatMoney } from "@/components/ui";
import DebtNetworkGraph from "@/components/DebtNetworkGraph";
import { EmptyStateIllustration, ScrollBanner } from "@/components/RetroIllustrations";
import SplitFlapText from "@/components/SplitFlapText";
import { computeExpeditionAwards } from "@/lib/awards";
import { calculateBalancesAndSettlement } from "@/lib/settlement";
import { renderTripReceiptCanvas } from "@/lib/receiptCanvas";
import { playCashRegisterBell, playRubberStamp, playTelegraphPing } from "@/lib/retroSfx";
import type { ExpenseCategory, ExpenseSplit, TripExpense, TripMember, TripStop } from "@/lib/trip-types";

const categoryStyles: { category: ExpenseCategory; label: string; color: string }[] = [
  { category: "stay", label: "Stay", color: "#F56438" },
  { category: "food", label: "Food", color: "#FCAB20" },
  { category: "transport", label: "Transport", color: "#59AC99" },
  { category: "activities", label: "Activities", color: "#E7363C" },
  { category: "shopping", label: "Shopping", color: "#3E446E" },
  { category: "other", label: "Other", color: "#F56438" },
];
const chartTooltipStyle = {
  backgroundColor: "#181A22",
  border: "1px solid #2D324D",
  borderRadius: 2,
  color: "#F4EFE6",
  fontFamily: "var(--font-space-mono), monospace",
  fontSize: 11,
  boxShadow: "4px 4px 0 #090A0F",
};
const settlementStorageUnavailable = "__tripsplit_storage_unavailable__";

type TripSummary = {
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  status: "active" | "closed";
  stops: readonly TripStop[];
};

function dayKey(date: string) {
  const parsed = new Date(date);
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).formatToParts(parsed).reduce((parts, item) => {
    if (item.type === "year") parts[0] = item.value;
    if (item.type === "month") parts[1] = item.value;
    if (item.type === "day") parts[2] = item.value;
    return parts;
  }, ["", "", ""]);
  return `${year}-${month}-${day}`;
}

function transferKey(fromMemberId: string, toMemberId: string, amountPaise: number) {
  return `${fromMemberId}->${toMemberId}->${amountPaise}`;
}

function getSettlementStorageSnapshot(tripId: string) {
  try {
    return window.localStorage.getItem(`tripsplit:settled:${tripId}`) ?? "[]";
  } catch {
    return settlementStorageUnavailable;
  }
}

function shortMemberName(name: string) {
  return name.length > 10 ? `${name.slice(0, 9)}…` : name;
}

export default function SettlementAnalytics({
  tripId,
  trip,
  currency,
  members,
  activeMemberCount,
  expenses,
  splits,
  isClosed,
  readOnly = false,
}: {
  tripId: string;
  trip: TripSummary;
  currency: string;
  members: TripMember[];
  activeMemberCount: number;
  expenses: TripExpense[];
  splits: ExpenseSplit[];
  isClosed: boolean;
  readOnly?: boolean;
}) {
  const [savedTransfers, setSavedTransfers] = useState("[]");
  useEffect(() => {
    const storageKey = `tripsplit:settled:${tripId}`;
    const refresh = () => setSavedTransfers(getSettlementStorageSnapshot(tripId));
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKey) refresh();
    };
    refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("tripsplit:settlement-change", refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("tripsplit:settlement-change", refresh);
    };
  }, [tripId]);
  const settlementState = useMemo(() => {
    if (savedTransfers === settlementStorageUnavailable) {
      return { transfers: new Set<string>(), error: "Saved payment marks are unavailable because browser storage could not be read." };
    }
    try {
      const parsed: unknown = JSON.parse(savedTransfers);
      if (!Array.isArray(parsed) || !parsed.every((key) => typeof key === "string")) {
        return { transfers: new Set<string>(), error: "Saved payment marks are invalid. Toggle a payment to replace them." };
      }
      return { transfers: new Set(parsed), error: "" };
    } catch {
      return { transfers: new Set<string>(), error: "Saved payment marks could not be read. Toggle a payment to replace them." };
    }
  }, [savedTransfers]);
  const completedTransfers = settlementState.transfers;
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState("");
  const [activeUpiKey, setActiveUpiKey] = useState("");
  const [upiId, setUpiId] = useState("");
  const [upiLink, setUpiLink] = useState("");
  const [upiError, setUpiError] = useState("");

  const { balances, transfers } = useMemo(
    () => calculateBalancesAndSettlement(members, expenses, splits),
    [expenses, members, splits],
  );
  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const totalCost = expenses.reduce((total, expense) => total + expense.amount_paise, 0);
  const participatingCount = balances.filter((balance) => balance.totalPaid > 0 || balance.totalConsumed > 0).length || activeMemberCount;
  const averageSpend = participatingCount ? Math.round(totalCost / participatingCount) : 0;
  const awards = useMemo(
    () => computeExpeditionAwards(members, expenses, balances, currency),
    [balances, currency, expenses, members],
  );

  const categoryData = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    for (const expense of expenses) totals.set(expense.category, (totals.get(expense.category) ?? 0) + expense.amount_paise);
    return categoryStyles
      .map((style) => ({ ...style, value: totals.get(style.category) ?? 0 }))
      .filter((entry) => entry.value > 0);
  }, [expenses]);

  const dailyData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const expense of expenses) {
      const date = dayKey(expense.expense_date);
      totals.set(date, (totals.get(date) ?? 0) + expense.amount_paise);
    }
    return [...totals.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, amount]) => ({
        date,
        label: new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${date}T12:00:00Z`)),
        amount,
      }));
  }, [expenses]);

  const comparisonData = balances.map((balance) => ({
    memberId: balance.memberId,
    name: shortMemberName(memberById.get(balance.memberId)?.display_name ?? "Member"),
    totalPaid: balance.totalPaid,
    totalConsumed: balance.totalConsumed,
    netBalance: balance.netBalance,
  }));

  function toggleTransfer(key: string, settled: boolean) {
    const next = new Set(completedTransfers);
    if (settled) next.add(key);
    else next.delete(key);
    try {
      window.localStorage.setItem(`tripsplit:settled:${tripId}`, JSON.stringify([...next]));
      window.dispatchEvent(new Event("tripsplit:settlement-change"));
      if (settled) playRubberStamp();
    } catch (error) {
      setActionError(error instanceof Error ? `Could not save settlement marks: ${error.message}` : "Could not save settlement marks.");
    }
  }

  function downloadReceipt() {
    setActionError("");
    try {
      const canvas = renderTripReceiptCanvas({
        trip,
        currency,
        stops: trip.stops,
        expenses,
        members,
        awards,
        transfers,
        averageSpendPaise: averageSpend,
      });
      canvas.toBlob((blob) => {
        try {
          if (!blob) {
            setActionError("The browser could not export the receipt image.");
            return;
          }
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          const tripSlug = trip.name
            .toLocaleLowerCase("en")
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "") || "trip";
          link.href = objectUrl;
          link.download = `tripsplit-${tripSlug}-receipt.png`;
          document.body.append(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
          playCashRegisterBell();
          playRubberStamp();
        } catch (error) {
          setActionError(error instanceof Error ? `Could not download the receipt: ${error.message}` : "Could not download the receipt.");
        }
      }, "image/png");
    } catch (error) {
      setActionError(error instanceof Error ? `Could not render the receipt: ${error.message}` : "Could not render the receipt.");
    }
  }

  async function copySummary() {
    const transferLines = transfers.length
      ? transfers.map((transfer) => {
          const fromName = memberById.get(transfer.fromMemberId)?.display_name ?? "Member";
          const toName = memberById.get(transfer.toMemberId)?.display_name ?? "Member";
          return `${fromName} pays ${toName}: ${formatMoney(transfer.amountPaise, currency)}`;
        })
      : ["All settled!"];
    const summary = [
      `TripSplit · ${trip.name}`,
      `Total spend: ${formatMoney(totalCost, currency)}`,
      `Average per person: ${formatMoney(averageSpend, currency)}`,
      "",
      "Settlement plan:",
      ...transferLines,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(summary);
      playTelegraphPing();
      setCopied(true);
      setActionError("");
      window.setTimeout(() => setCopied(false), 2200);
    } catch (error) {
      setActionError(error instanceof Error ? `Could not copy the summary: ${error.message}` : "Could not copy the summary.");
    }
  }

  function createUpiLink(event: FormEvent<HTMLFormElement>, transfer: (typeof transfers)[number], key: string) {
    event.preventDefault();
    setUpiError("");
    if (currency !== "INR") {
      setUpiError("UPI payments are available for INR trips.");
      return;
    }
    if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId.trim())) {
      setUpiError("Enter a valid UPI ID, such as name@bank.");
      return;
    }
    const receiver = memberById.get(transfer.toMemberId);
    const query = new URLSearchParams({
      pa: upiId.trim(),
      pn: receiver?.display_name ?? "TripSplit member",
      am: (transfer.amountPaise / 100).toFixed(2),
      cu: "INR",
      tn: `${trip.name} settlement`,
    });
    setActiveUpiKey(key);
    setUpiLink(`upi://pay?${query.toString()}`);
    playTelegraphPing();
  }

  return (
    <div className="analytics-page">
      <div className="analytics-title-row">
        <div><span className="eyebrow">{isClosed ? "END-OF-TRIP REPORT" : "THE GROUP BALANCE"}</span><h2>{isClosed ? "Final settlement" : "Settlement & analytics"}</h2><p>{formatDate(trip.start_date, { day: "numeric", month: "short" })} – {formatDate(trip.end_date, { day: "numeric", month: "short", year: "numeric" })} <span>·</span> {participatingCount} participating {participatingCount === 1 ? "member" : "members"}</p></div>
        <div className="analytics-actions">
          <button className="button button-secondary" onClick={() => void copySummary()}><Clipboard size={14} /> {copied ? "Copied!" : "Copy for WhatsApp"}</button>
          <button className="button button-secondary print-button" onClick={() => window.print()}><Printer size={14} /> Print / Save PDF</button>
          <button className="button button-primary receipt-download-button" onClick={downloadReceipt} type="button"><Download size={14} /> Download Souvenir Receipt (PNG)</button>
        </div>
      </div>
      {actionError && <AlertMessage>{actionError}</AlertMessage>}
      {settlementState.error && <AlertMessage>{settlementState.error}</AlertMessage>}
      {copied && <div aria-live="polite" className="copy-toast" role="status">Copied!</div>}

      <section aria-label="Trip spending summary" className="analytics-kpis">
        <article className="analytics-kpi kpi-cost"><span className="kpi-icon"><Wallet size={16} /></span><span className="kpi-label">Total trip cost</span><strong className="kpi-cost-readout"><SplitFlapText className="kpi-cost-flap" value={formatMoney(totalCost, currency)} /></strong><small>Across {expenses.length} {expenses.length === 1 ? "expense" : "expenses"}</small></article>
        <article className="analytics-kpi kpi-average"><span className="kpi-icon"><Users size={16} /></span><span className="kpi-label">Average per person</span><strong>{formatMoney(averageSpend, currency)}</strong><small>{participatingCount ? `Shared across ${participatingCount} participants` : "No participants yet"}</small></article>
        <article className="analytics-kpi kpi-count"><span className="kpi-icon"><Activity size={16} /></span><span className="kpi-label">Total expenses</span><strong>{expenses.length}</strong><small>Logged for this trip</small></article>
        <article className="analytics-kpi kpi-transfers"><span className="kpi-icon"><Scale size={16} /></span><span className="kpi-label">Minimum transfers</span><strong>{transfers.length}</strong><small>{transfers.length ? "To settle every balance" : "Everyone is even"}</small></article>
      </section>

      <section aria-label="Expedition awards" className="expedition-awards-section">
        <div className="expedition-awards-heading">
          <div><span className="eyebrow">COLLECTED ALONG THE WAY</span><h3>Expedition awards</h3></div>
          <span>{awards.length} {awards.length === 1 ? "stamp" : "stamps"}</span>
        </div>
        {awards.length ? (
          <div className="expedition-awards-grid">
            {awards.map((award, index) => (
              <article className="expedition-award-card" key={award.id} style={{ borderColor: award.accentColor }}>
                <div className="expedition-award-card-top">
                  <span style={{ color: award.accentColor }}>{award.badgeCode}</span>
                  <span aria-hidden="true" className="expedition-award-number" style={{ backgroundColor: award.accentColor }}>{String(index + 1).padStart(2, "0")}</span>
                </div>
                <strong className="expedition-award-title">{award.title}</strong>
                <b className="expedition-award-winner">{award.winnerName}</b>
                <small>{award.detail}</small>
              </article>
            ))}
          </div>
        ) : (
          <div className="expedition-awards-empty">
            <EmptyStateIllustration className="expedition-awards-empty-illustration" variant="expense" />
            <span>Log an expense to reveal your trip superlatives.</span>
          </div>
        )}
      </section>

      <section className="analytics-chart-grid">
        <article className="chart-card category-chart-card">
          <div className="chart-card-heading"><div><span className="eyebrow">WHERE IT WENT</span><h3>Category breakdown</h3></div><span className="chart-caption">{formatMoney(totalCost, currency)}</span></div>
          {categoryData.length ? (
            <div className="category-chart-layout">
              <div className="chart-canvas donut-canvas">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryData} dataKey="value" nameKey="label" innerRadius={56} outerRadius={83} paddingAngle={3} stroke="#181A22" strokeWidth={1}>
                      {categoryData.map((entry) => <Cell fill={entry.color} key={entry.category} />)}
                    </Pie>
                    <Tooltip
                      contentStyle={chartTooltipStyle}
                      formatter={(value) => formatMoney(Number(value), currency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-center"><strong>{formatMoney(totalCost, currency)}</strong><span>total spend</span></div>
              </div>
              <div className="category-legend">
                {categoryData.map((entry) => <div className="category-legend-row" key={entry.category}><span className="category-dot" style={{ backgroundColor: entry.color }} /><span className="category-legend-name">{entry.label}</span><strong>{formatMoney(entry.value, currency)}</strong><small>{totalCost ? `${((entry.value / totalCost) * 100).toFixed(1)}%` : "0%"}</small></div>)}
              </div>
            </div>
          ) : <ChartEmptyState text="Category insights will appear after the first expense." />}
        </article>

        <article className="chart-card trend-chart-card">
          <div className="chart-card-heading"><div><span className="eyebrow">OVER THE JOURNEY</span><h3>Day-wise spending</h3></div><span className="chart-caption">{dailyData.length} {dailyData.length === 1 ? "day" : "days"}</span></div>
          {dailyData.length ? (
            <div className="chart-canvas trend-canvas">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyData} margin={{ top: 10, right: 22, left: -12, bottom: 0 }}>
                  <defs><linearGradient id="spendFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#F56438" stopOpacity={0.32} /><stop offset="95%" stopColor="#F56438" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid stroke="#2D324D" strokeDasharray="3 5" vertical={false} />
                  <XAxis axisLine={{ stroke: "#2D324D" }} dataKey="label" padding={{ left: 6, right: 8 }} tick={{ fill: "#F4EFE6", fontFamily: "var(--font-space-mono), monospace", fontSize: 9 }} tickLine={false} />
                  <YAxis axisLine={false} tick={{ fill: "#F4EFE6", fontFamily: "var(--font-space-mono), monospace", fontSize: 8 }} tickFormatter={(value) => formatMoney(Number(value), currency)} tickLine={false} width={57} />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(value) => formatMoney(Number(value), currency)}
                    labelStyle={{ color: "#A3A09A", marginBottom: 4 }}
                  />
                  <Area activeDot={{ r: 4, fill: "#FCAB20", stroke: "#181A22", strokeWidth: 2 }} dataKey="amount" fill="url(#spendFill)" name="Spend" stroke="#F56438" strokeWidth={2} type="monotone" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmptyState text="Your daily spend trend will appear here." />}
        </article>
      </section>

      <section className="chart-card comparison-card">
        <div className="chart-card-heading"><div><span className="eyebrow">FAIR SHARE, CLEAR VIEW</span><h3>Paid vs. consumed</h3></div><div className="comparison-legend"><span><i className="legend-paid" /> Paid</span><span><i className="legend-consumed" /> Consumed</span></div></div>
        {expenses.length ? (
          <>
            <div className="chart-canvas comparison-canvas">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData} margin={{ top: 10, right: 7, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#2D324D" strokeDasharray="3 5" vertical={false} />
                  <XAxis axisLine={{ stroke: "#2D324D" }} dataKey="name" tick={{ fill: "#F4EFE6", fontFamily: "var(--font-space-mono), monospace", fontSize: 9 }} tickLine={false} />
                  <YAxis axisLine={false} tick={{ fill: "#F4EFE6", fontFamily: "var(--font-space-mono), monospace", fontSize: 8 }} tickFormatter={(value) => formatMoney(Number(value), currency)} tickLine={false} width={57} />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    cursor={{ fill: "rgba(62, 68, 110, 0.22)" }}
                    formatter={(value, name) => [
                      formatMoney(Number(value), currency),
                      name === "Paid" || name === "totalPaid" ? "Paid" : "Consumed",
                    ]}
                    labelStyle={{ color: "#A3A09A", marginBottom: 4 }}
                  />
                  <Bar dataKey="totalPaid" fill="#F56438" maxBarSize={24} name="Paid" radius={[0, 0, 0, 0]} stroke="#181A22" strokeWidth={1} />
                  <Bar dataKey="totalConsumed" fill="#59AC99" maxBarSize={24} name="Consumed" radius={[0, 0, 0, 0]} stroke="#181A22" strokeWidth={1} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="balance-table-wrap">
              <table className="balance-table">
                <thead><tr><th>Member</th><th>Paid</th><th>Consumed</th><th>Net balance</th></tr></thead>
                <tbody>
                  {balances.map((balance) => {
                    const member = memberById.get(balance.memberId);
                    return <tr key={balance.memberId}><td>{member?.display_name ?? "Member"}</td><td>{formatMoney(balance.totalPaid, currency)}</td><td>{formatMoney(balance.totalConsumed, currency)}</td><td className={balance.netBalance > 0 ? "table-positive" : balance.netBalance < 0 ? "table-negative" : "table-neutral"}>{balance.netBalance > 0 ? "+" : balance.netBalance < 0 ? "−" : ""}{formatMoney(Math.abs(balance.netBalance), currency)}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : <ChartEmptyState text="Paid and consumed totals will appear after the first expense." />}
      </section>

      <DebtNetworkGraph
        currency={currency}
        expenses={expenses}
        members={members}
        splits={splits}
      />

      <section className="settlement-plan-card">
        {isClosed && (
          <ScrollBanner
            className="settlement-report-banner"
            subtitle={`${formatDate(trip.start_date, { day: "numeric", month: "short" })} – ${formatDate(trip.end_date, { day: "numeric", month: "short" })}`}
            title="Final Travel Report"
          />
        )}
        <div className="settlement-plan-heading"><div><span className="eyebrow">THE FEWEST PAYMENTS</span><h3>Minimized settlement plan</h3><p>Each transfer balances the group with as few payments as possible.</p></div><span className="transfer-total">{transfers.length} {transfers.length === 1 ? "transfer" : "transfers"}</span></div>
        {transfers.length ? (
          <div className="minimized-transfers">
            {transfers.map((transfer) => {
              const fromMember = memberById.get(transfer.fromMemberId);
              const toMember = memberById.get(transfer.toMemberId);
              const key = transferKey(transfer.fromMemberId, transfer.toMemberId, transfer.amountPaise);
              const settled = completedTransfers.has(key);
              return (
                <article className={`minimized-transfer ${settled ? "transfer-settled" : ""}`} key={key}>
                  {settled && <span aria-label="Payment marked settled" className="settled-rubber-stamp">SETTLED</span>}
                  <div className="transfer-flow">
                    <span className="transfer-avatar">{fromMember?.display_name.charAt(0).toUpperCase() ?? "?"}</span>
                    <span className="transfer-flow-person">{fromMember?.display_name ?? "Member"}</span>
                    <span className="transfer-pays">pays <ArrowUpRight size={13} /></span>
                    <span className="transfer-avatar receiver">{toMember?.display_name.charAt(0).toUpperCase() ?? "?"}</span>
                    <span className="transfer-flow-person">{toMember?.display_name ?? "Member"}</span>
                    <span aria-hidden="true" className="receipt-leader" />
                    <strong className="transfer-amount">{formatMoney(transfer.amountPaise, currency)}</strong>
                  </div>
                  <div className="transfer-card-actions">
                    <button className="upi-button" onClick={() => { setActiveUpiKey(activeUpiKey === key ? "" : key); setUpiError(""); setUpiLink(""); setUpiId(""); }} type="button">Pay via UPI</button>
                    <label className="settled-toggle"><input checked={settled} disabled={readOnly} onChange={(event) => toggleTransfer(key, event.target.checked)} type="checkbox" /><span>{settled ? "Settled" : "Mark as settled"}</span></label>
                  </div>
                  {activeUpiKey === key && (
                    <form className="upi-inline-form" onSubmit={(event) => createUpiLink(event, transfer, key)}>
                      <label>Receiver’s UPI ID<input autoComplete="off" onChange={(event) => setUpiId(event.target.value)} placeholder="name@bank" value={upiId} /></label>
                      <button className="button button-secondary" type="submit">Generate link</button>
                      {currency !== "INR" && <span className="upi-help">UPI is available for INR trips.</span>}
                      {upiError && <span className="upi-error">{upiError}</span>}
                      {upiLink && activeUpiKey === key && <a className="upi-generated-link" href={upiLink}><ArrowDownLeft size={14} /> Open UPI payment for {formatMoney(transfer.amountPaise, "INR")}</a>}
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="all-settled-state">
            <EmptyStateIllustration className="retro-empty-illustration" variant="settled" />
            <div><strong>All Settled!</strong><small>Everyone’s share is balanced. No transfers needed.</small></div>
          </div>
        )}
        {transfers.length > 0 && transfers.every((transfer) => completedTransfers.has(transferKey(transfer.fromMemberId, transfer.toMemberId, transfer.amountPaise))) && <p className="all-transfers-marked">All suggested payments have been marked as settled.</p>}
      </section>
    </div>
  );
}

function ChartEmptyState({ text }: { text: string }) {
  return <div className="chart-empty-state"><span><Activity size={18} /></span><strong>No data yet</strong><p>{text}</p></div>;
}

