export type TripMember = {
  id: string;
  user_id: string;
  display_name: string;
  role: "admin" | "member";
  joined_at: string;
  joined_stop_id: string | null;
  left_at: string | null;
  left_stop_id: string | null;
};

export type TripStop = {
  id: string;
  trip_id: string;
  name: string;
  order_index: number;
  arrival_time: string | null;
  departure_time: string | null;
  duration_hours: number | null;
  notes: string | null;
  lat?: number | null;
  lng?: number | null;
  travel_mode_to_next: TravelMode | null;
};

export type TripExpense = {
  id: string;
  trip_id: string;
  title: string;
  amount_paise: number;
  category: ExpenseCategory;
  expense_date: string;
  stop_id: string | null;
  paid_by_member_id: string;
  split_type: "equal" | "exact";
  is_fixed_cost: boolean;
};

export type ExpenseSplit = {
  id: string;
  expense_id: string;
  member_id: string;
  share_paise: number;
};

export type ExpenseCategory = "stay" | "food" | "transport" | "activities" | "shopping" | "other";
export type TravelMode = "car" | "bus" | "train" | "flight" | "bike" | "walking";
