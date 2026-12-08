import type { MemberBalance } from "@/lib/settlement";
import type { ExpenseCategory, TripExpense, TripMember } from "@/lib/trip-types";

export type ExpeditionAward = {
  id: string;
  badgeCode: string;
  title: string;
  winnerName: string;
  detail: string;
  accentColor: string;
};

const categoryLabels: Record<ExpenseCategory, string> = {
  stay: "STAY",
  food: "FOOD",
  transport: "TRANSPORT",
  activities: "ACTIVITIES",
  shopping: "SHOPPING",
  other: "OTHER",
};

function compareText(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function formatAmount(amountPaise: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: amountPaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amountPaise / 100);
}

function calendarDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "DATE UNAVAILABLE";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}

function compareMembers(left: TripMember, right: TripMember) {
  return compareText(left.display_name, right.display_name) || compareText(left.id, right.id);
}

export function computeExpeditionAwards(
  members: readonly TripMember[],
  expenses: readonly TripExpense[],
  balances: readonly MemberBalance[],
  currency: string,
): ExpeditionAward[] {
  if (expenses.length === 0) return [];

  const awards: ExpeditionAward[] = [];
  const balanceByMember = new Map(balances.map((balance) => [balance.memberId, balance]));
  const bankWinner = [...members]
    .filter((member) => (balanceByMember.get(member.id)?.totalPaid ?? 0) > 0)
    .sort((left, right) =>
      (balanceByMember.get(right.id)?.totalPaid ?? 0) - (balanceByMember.get(left.id)?.totalPaid ?? 0) ||
      compareMembers(left, right),
    )[0];

  if (bankWinner) {
    awards.push({
      id: "trip-bank",
      badgeCode: "BANK",
      title: "THE TRIP BANK",
      winnerName: bankWinner.display_name,
      detail: `Fronted ${formatAmount(balanceByMember.get(bankWinner.id)?.totalPaid ?? 0, currency)}`,
      accentColor: "#59AC99",
    });
  }

  const spendByCategory = new Map<ExpenseCategory, number>();
  for (const expense of expenses) {
    spendByCategory.set(expense.category, (spendByCategory.get(expense.category) ?? 0) + expense.amount_paise);
  }
  const categoryWinner = [...spendByCategory.entries()]
    .sort(([leftCategory, leftAmount], [rightCategory, rightAmount]) =>
      rightAmount - leftAmount || compareText(leftCategory, rightCategory),
    )[0];
  const totalSpend = expenses.reduce((total, expense) => total + expense.amount_paise, 0);

  if (categoryWinner) {
    const [category, amount] = categoryWinner;
    const percentage = totalSpend > 0 ? Math.round((amount / totalSpend) * 100) : 0;
    awards.push({
      id: "top-category",
      badgeCode: "CATEGORY",
      title: "TOP CATEGORY",
      winnerName: categoryLabels[category],
      detail: `${categoryLabels[category]} · ${percentage}% of budget`,
      accentColor: "#FCAB20",
    });
  }

  const datedMembers = members
    .map((member) => ({ member, timestamp: Date.parse(member.joined_at), day: calendarDay(member.joined_at) }))
    .filter((entry) => Number.isFinite(entry.timestamp) && entry.day !== null);
  const earliestTimestamp = datedMembers.reduce<number | null>(
    (earliest, entry) => earliest === null || entry.timestamp < earliest ? entry.timestamp : earliest,
    null,
  );
  const earliestDay = datedMembers.reduce<number | null>(
    (earliest, entry) => earliest === null || entry.day! < earliest ? entry.day! : earliest,
    null,
  );
  const lateJoiner = earliestTimestamp === null
    ? undefined
    : datedMembers
      .filter((entry) => entry.timestamp > earliestTimestamp)
      .sort((left, right) => right.timestamp - left.timestamp || compareMembers(left.member, right.member))[0];

  if (lateJoiner && earliestDay !== null && lateJoiner.day !== null) {
    const joinedDay = Math.max(1, Math.floor((lateJoiner.day - earliestDay) / 86_400_000) + 1);
    awards.push({
      id: "fashionably-late",
      badgeCode: "LATE",
      title: "FASHIONABLY LATE",
      winnerName: lateJoiner.member.display_name,
      detail: `Joined Day ${joinedDay} — skipped early bills`,
      accentColor: "#F56438",
    });
  }

  const departedMember = members
    .filter((member) => member.left_at !== null)
    .sort((left, right) => {
      const leftTime = Date.parse(left.left_at ?? "");
      const rightTime = Date.parse(right.left_at ?? "");
      const normalizedLeft = Number.isFinite(leftTime) ? leftTime : Number.POSITIVE_INFINITY;
      const normalizedRight = Number.isFinite(rightTime) ? rightTime : Number.POSITIVE_INFINITY;
      return normalizedLeft - normalizedRight || compareMembers(left, right);
    })[0];

  if (departedMember?.left_at) {
    awards.push({
      id: "early-departure",
      badgeCode: "DEPART",
      title: "EARLY DEPARTURE",
      winnerName: departedMember.display_name,
      detail: `Departed ${formatDate(departedMember.left_at)}`,
      accentColor: "#E7363C",
    });
  }

  const splurge = [...expenses].sort((left, right) =>
    right.amount_paise - left.amount_paise ||
    compareText(left.title, right.title) ||
    compareText(left.id, right.id),
  )[0];

  if (splurge) {
    awards.push({
      id: "biggest-splurge",
      badgeCode: "SPLURGE",
      title: "BIGGEST SINGLE SPLURGE",
      winnerName: splurge.title || "Untitled expense",
      detail: formatAmount(splurge.amount_paise, currency),
      accentColor: "#3E446E",
    });
  }

  return awards;
}
