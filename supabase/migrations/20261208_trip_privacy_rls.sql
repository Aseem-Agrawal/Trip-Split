-- Enforce strict trip-member-only RLS and clean up any legacy permissive policies.
do $$
declare
  pol record;
begin
  for pol in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('trips', 'trip_members', 'stops', 'expenses', 'expense_splits')
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

create policy "Trip members can view their trips"
on public.trips for select to authenticated
using ((select public.is_trip_member(id)));

create policy "Users can create trips"
on public.trips for insert to authenticated
with check (created_by = (select auth.uid()));

create policy "Trip admins can update trips"
on public.trips for update to authenticated
using ((select public.is_trip_admin(id)))
with check ((select public.is_trip_admin(id)));

create policy "Trip admins can delete trips"
on public.trips for delete to authenticated
using ((select public.is_trip_admin(id)) or created_by = (select auth.uid()));

create policy "Trip members can view member list"
on public.trip_members for select to authenticated
using ((select public.is_trip_member(trip_id)));

create policy "Trip admins can update members"
on public.trip_members for update to authenticated
using ((select public.is_trip_admin(trip_id)))
with check ((select public.is_trip_admin(trip_id)));

create policy "Trip members can view stops"
on public.stops for select to authenticated
using ((select public.is_trip_member(trip_id)));

create policy "Trip members can add stops"
on public.stops for insert to authenticated
with check ((select public.is_trip_active_member(trip_id)));

create policy "Trip members can update stops"
on public.stops for update to authenticated
using ((select public.is_trip_active_member(trip_id)))
with check ((select public.is_trip_active_member(trip_id)));

create policy "Trip members can delete stops"
on public.stops for delete to authenticated
using ((select public.is_trip_active_member(trip_id)));

create policy "Trip members can view expenses"
on public.expenses for select to authenticated
using ((select public.is_trip_member(trip_id)));

create policy "Trip members can add expenses"
on public.expenses for insert to authenticated
with check ((select public.is_trip_active_member(trip_id)));

create policy "Trip members can update expenses"
on public.expenses for update to authenticated
using ((select public.is_trip_active_member(trip_id)))
with check ((select public.is_trip_active_member(trip_id)));

create policy "Trip members can delete expenses"
on public.expenses for delete to authenticated
using ((select public.is_trip_active_member(trip_id)));

create policy "Trip members can view expense splits"
on public.expense_splits for select to authenticated
using ((select public.is_expense_trip_member(expense_id)));

create policy "Trip members can add expense splits"
on public.expense_splits for insert to authenticated
with check (
  (select public.is_trip_active_member((select e.trip_id from public.expenses e where e.id = expense_splits.expense_id)))
  and exists (
    select 1
    from public.expenses e
    join public.trip_members tm on tm.trip_id = e.trip_id
    where e.id = expense_splits.expense_id
      and tm.id = expense_splits.member_id
  )
  and (
    (select public.is_member_eligible_for_expense(expense_splits.member_id, expense_splits.expense_id))
    or (select public.is_trip_admin((select e.trip_id from public.expenses e where e.id = expense_splits.expense_id)))
  )
);

create policy "Trip members can update expense splits"
on public.expense_splits for update to authenticated
using ((select public.is_trip_active_member((select e.trip_id from public.expenses e where e.id = expense_splits.expense_id))))
with check (
  (select public.is_trip_active_member((select e.trip_id from public.expenses e where e.id = expense_splits.expense_id)))
  and exists (
    select 1
    from public.expenses e
    join public.trip_members tm on tm.trip_id = e.trip_id
    where e.id = expense_splits.expense_id
      and tm.id = expense_splits.member_id
  )
  and (
    (select public.is_member_eligible_for_expense(expense_splits.member_id, expense_splits.expense_id))
    or (select public.is_trip_admin((select e.trip_id from public.expenses e where e.id = expense_splits.expense_id)))
  )
);

create policy "Trip members can delete expense splits"
on public.expense_splits for delete to authenticated
using ((select public.is_trip_active_member((select e.trip_id from public.expenses e where e.id = expense_splits.expense_id))));
