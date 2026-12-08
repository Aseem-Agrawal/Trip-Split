export type EligibleMember = {
  joined_at: string;
  joined_stop_id?: string | null;
  left_at: string | null;
  left_stop_id?: string | null;
};

export type SplittableMember = EligibleMember & {
  id: string;
};

export type SplittableExpense = {
  amount_paise: number;
  paid_by_member_id: string;
};

export type MemberExpenseSplit = {
  member_id: string;
  share_paise: number;
};

export type EqualSplit = {
  memberId: string;
  sharePaise: number;
};

export type MemberBalance = {
  memberId: string;
  totalPaid: number;
  totalConsumed: number;
  netBalance: number;
};

export type SettlementTransfer = {
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
};

export function calculateRawPairwiseDebts<
  T extends Pick<SplittableExpense, "paid_by_member_id"> & { id: string },
>(
  expenses: readonly T[],
  splits: readonly (MemberExpenseSplit & { expense_id: string })[],
): SettlementTransfer[] {
  const payerByExpense = new Map(expenses.map((expense) => [expense.id, expense.paid_by_member_id]));
  const debtsByPair = new Map<string, SettlementTransfer>();

  for (const split of splits) {
    const payerId = payerByExpense.get(split.expense_id);
    if (!payerId || payerId === split.member_id) continue;

    const key = `${split.member_id}\u0000${payerId}`;
    const debt = debtsByPair.get(key);
    if (debt) {
      debt.amountPaise += split.share_paise;
    } else {
      debtsByPair.set(key, {
        fromMemberId: split.member_id,
        toMemberId: payerId,
        amountPaise: split.share_paise,
      });
    }
  }

  return [...debtsByPair.values()].sort((left, right) =>
    left.fromMemberId.localeCompare(right.fromMemberId) ||
    left.toMemberId.localeCompare(right.toMemberId),
  );
}

export function calculateEqualSplits(amountPaise: number, memberIds: string[]): EqualSplit[] {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
    throw new RangeError("amountPaise must be a non-negative safe integer.");
  }
  if (memberIds.length === 0) return [];

  const baseShare = Math.floor(amountPaise / memberIds.length);
  const remainder = amountPaise % memberIds.length;

  return memberIds.map((memberId, index) => ({
    memberId,
    sharePaise: baseShare + (index < remainder ? 1 : 0),
  }));
}

export type ExpenseEligibilityDate =
  | string
  | Date
  | { date: string | Date; stopId?: string | null };

export type EligibilityStop = {
  id: string;
  order_index: number;
};

export function getEligibleMembers<T extends EligibleMember>(
  members: readonly T[],
  expenseDate: ExpenseEligibilityDate,
  stops: readonly EligibilityStop[] = [],
): T[] {
  const dateValue = typeof expenseDate === "object" && !(expenseDate instanceof Date)
    ? expenseDate.date
    : expenseDate;
  const expenseStopId = typeof expenseDate === "object" && !(expenseDate instanceof Date)
    ? expenseDate.stopId ?? null
    : null;
  const expenseTime = dateValue instanceof Date ? dateValue.getTime() : Date.parse(dateValue);
  if (!Number.isFinite(expenseTime)) return [];

  const stopOrderById = new Map(stops.map((stop) => [stop.id, stop.order_index]));
  const expenseOrder = expenseStopId === null ? undefined : stopOrderById.get(expenseStopId);

  return members.filter((member) => {
    const joinedTime = Date.parse(member.joined_at);
    const leftTime = member.left_at === null ? null : Date.parse(member.left_at);
    const dateEligible =
      Number.isFinite(joinedTime) &&
      joinedTime <= expenseTime &&
      (leftTime === null || (Number.isFinite(leftTime) && expenseTime <= leftTime));
    if (!dateEligible || expenseOrder === undefined) return dateEligible;

    const joinedOrder = member.joined_stop_id
      ? stopOrderById.get(member.joined_stop_id)
      : undefined;
    const leftOrder = member.left_stop_id
      ? stopOrderById.get(member.left_stop_id)
      : undefined;
    return (joinedOrder === undefined || joinedOrder <= expenseOrder) &&
      (leftOrder === undefined || expenseOrder <= leftOrder);
  });
}

export function calculateBalancesAndSettlement<
  T extends Pick<SplittableMember, "id">,
>(
  members: readonly T[],
  expenses: readonly SplittableExpense[],
  splits: readonly MemberExpenseSplit[],
): { balances: MemberBalance[]; transfers: SettlementTransfer[] } {
  const balancesByMember = new Map<string, MemberBalance>(
    members.map((member) => [
      member.id,
      { memberId: member.id, totalPaid: 0, totalConsumed: 0, netBalance: 0 },
    ]),
  );

  for (const expense of expenses) {
    const payer = balancesByMember.get(expense.paid_by_member_id);
    if (payer) payer.totalPaid += expense.amount_paise;
  }

  for (const split of splits) {
    const member = balancesByMember.get(split.member_id);
    if (member) member.totalConsumed += split.share_paise;
  }

  const balances = [...balancesByMember.values()];
  for (const balance of balances) {
    balance.netBalance = balance.totalPaid - balance.totalConsumed;
  }

  const creditors = balances
    .filter((balance) => balance.netBalance > 0)
    .map((balance) => ({ memberId: balance.memberId, remaining: balance.netBalance }))
    .sort((left, right) => right.remaining - left.remaining);
  const debtors = balances
    .filter((balance) => balance.netBalance < 0)
    .map((balance) => ({ memberId: balance.memberId, remaining: -balance.netBalance }))
    .sort((left, right) => right.remaining - left.remaining);

  const transfers: SettlementTransfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountPaise = Math.min(debtor.remaining, creditor.remaining);

    transfers.push({
      fromMemberId: debtor.memberId,
      toMemberId: creditor.memberId,
      amountPaise,
    });

    debtor.remaining -= amountPaise;
    creditor.remaining -= amountPaise;
    if (debtor.remaining === 0) debtorIndex += 1;
    if (creditor.remaining === 0) creditorIndex += 1;
  }

  return { balances, transfers };
}
