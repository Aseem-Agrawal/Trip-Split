-- TripSplit schema for Supabase. Safe to re-run in the Supabase SQL Editor.

do $$ begin
  create type public.trip_status as enum ('active', 'closed');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.trip_member_role as enum ('admin', 'member');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.travel_mode as enum ('car', 'bus', 'train', 'flight', 'bike', 'walking');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.expense_category as enum ('stay', 'food', 'transport', 'activities', 'shopping', 'other');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.expense_split_type as enum ('equal', 'exact');
exception when duplicate_object then null;
end $$;

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  origin text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  currency char(3) not null default 'INR',
  join_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  status public.trip_status not null default 'active',
  origin_travel_mode public.travel_mode,
  origin_lat double precision,
  origin_lng double precision,
  origin_notes text,
  origin_duration_hours double precision,
  destination_lat double precision,
  destination_lng double precision,
  destination_notes text,
  destination_duration_hours double precision,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint trips_valid_dates check (end_date >= start_date)
);

alter table public.trips
  add column if not exists origin_travel_mode public.travel_mode,
  add column if not exists origin_lat double precision,
  add column if not exists origin_lng double precision,
  add column if not exists origin_notes text,
  add column if not exists origin_duration_hours double precision,
  add column if not exists destination_lat double precision,
  add column if not exists destination_lng double precision,
  add column if not exists destination_notes text,
  add column if not exists destination_duration_hours double precision;

do $$ begin
  alter table public.trips
    add constraint trips_route_coordinates_check
    check (
      (origin_lat is null) = (origin_lng is null)
      and (destination_lat is null) = (destination_lng is null)
      and (origin_lat is null or origin_lat between -90 and 90)
      and (origin_lng is null or origin_lng between -180 and 180)
      and (destination_lat is null or destination_lat between -90 and 90)
      and (destination_lng is null or destination_lng between -180 and 180)
      and (origin_duration_hours is null or origin_duration_hours >= 0)
      and (destination_duration_hours is null or destination_duration_hours >= 0)
    );
exception when duplicate_object then null;
end $$;

create table if not exists public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  role public.trip_member_role not null default 'member',
  joined_at timestamptz not null default now(),
  joined_stop_id uuid,
  left_at timestamptz,
  left_stop_id uuid,
  unique (trip_id, user_id),
  unique (id, trip_id)
);

alter table public.trip_members
  add column if not exists joined_stop_id uuid,
  add column if not exists left_stop_id uuid;

create table if not exists public.stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null,
  order_index double precision not null default 0,
  arrival_time timestamptz,
  departure_time timestamptz,
  duration_hours double precision,
  notes text,
  lat double precision,
  lng double precision,
  travel_mode_to_next public.travel_mode
);

alter table public.stops
  add column if not exists lat double precision,
  add column if not exists lng double precision;

do $$ begin
  alter table public.stops
    add constraint stops_coordinates_check
    check (
      (lat is null) = (lng is null)
      and (lat is null or lat between -90 and 90)
      and (lng is null or lng between -180 and 180)
    );
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.trip_members
    add constraint trip_members_joined_stop_id_fkey
    foreign key (joined_stop_id) references public.stops(id) on delete set null;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.trip_members
    add constraint trip_members_left_stop_id_fkey
    foreign key (left_stop_id) references public.stops(id) on delete set null;
exception when duplicate_object then null;
end $$;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null,
  amount_paise integer not null check (amount_paise >= 0),
  category public.expense_category not null default 'other',
  expense_date timestamptz not null default now(),
  stop_id uuid references public.stops(id) on delete set null,
  paid_by_member_id uuid not null,
  split_type public.expense_split_type not null default 'equal',
  is_fixed_cost boolean not null default false,
  foreign key (paid_by_member_id, trip_id) references public.trip_members(id, trip_id)
);

alter table public.expenses
  add column if not exists stop_id uuid;

do $$ begin
  alter table public.expenses
    add constraint expenses_stop_id_fkey
    foreign key (stop_id) references public.stops(id) on delete set null;
exception when duplicate_object then null;
end $$;

create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.trip_members(id) on delete cascade,
  share_paise integer not null check (share_paise >= 0),
  unique (expense_id, member_id)
);

create index if not exists trip_members_trip_active_idx on public.trip_members(trip_id) where left_at is null;
create index if not exists trip_members_joined_stop_idx on public.trip_members(joined_stop_id);
create index if not exists trip_members_left_stop_idx on public.trip_members(left_stop_id);
create index if not exists stops_trip_order_idx on public.stops(trip_id, order_index);
create index if not exists expenses_trip_date_idx on public.expenses(trip_id, expense_date desc);
create index if not exists expenses_stop_idx on public.expenses(stop_id);
create index if not exists expense_splits_expense_idx on public.expense_splits(expense_id);

create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = (select auth.uid())
      and (tm.left_at is null or tm.left_at > now())
  );
$$;

create or replace function public.is_trip_admin(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = (select auth.uid())
      and tm.role = 'admin'
      and (tm.left_at is null or tm.left_at > now())
  );
$$;

create or replace function public.is_trip_active_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trips t
    join public.trip_members tm on tm.trip_id = t.id
    where t.id = p_trip_id
      and t.status = 'active'
      and tm.user_id = (select auth.uid())
      and (tm.left_at is null or tm.left_at > now())
  );
$$;

create or replace function public.is_expense_trip_member(p_expense_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.expenses e
    join public.trip_members tm on tm.trip_id = e.trip_id
    where e.id = p_expense_id
      and tm.user_id = (select auth.uid())
      and (tm.left_at is null or tm.left_at > now())
  );
$$;

create or replace function public.is_member_eligible_for_expense(
  p_member_id uuid,
  p_expense_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.expenses e
    join public.trip_members tm
      on tm.id = p_member_id
     and tm.trip_id = e.trip_id
    left join public.stops expense_stop on expense_stop.id = e.stop_id
    left join public.stops joined_stop on joined_stop.id = tm.joined_stop_id
    left join public.stops left_stop on left_stop.id = tm.left_stop_id
    where e.id = p_expense_id
      and tm.joined_at <= e.expense_date
      and (tm.left_at is null or e.expense_date <= tm.left_at)
      and (
        e.stop_id is null
        or tm.joined_stop_id is null
        or joined_stop.order_index <= expense_stop.order_index
      )
      and (
        e.stop_id is null
        or tm.left_stop_id is null
        or expense_stop.order_index <= left_stop.order_index
      )
  );
$$;

create or replace function public.add_trip_creator_as_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  creator_name text;
begin
  creator_name := coalesce(
    nullif(split_part((select auth.jwt()) ->> 'email', '@', 1), ''),
    'Trip admin'
  );

  insert into public.trip_members (trip_id, user_id, display_name, role, joined_at)
  values (
    new.id,
    new.created_by,
    creator_name,
    'admin',
    least(now(), new.start_date::timestamp at time zone 'UTC')
  );
  return new;
end;
$$;

drop trigger if exists trips_add_creator_member on public.trips;
create trigger trips_add_creator_member
after insert on public.trips
for each row execute function public.add_trip_creator_as_admin();

drop function if exists public.join_trip_by_code(text, text);

create or replace function public.get_trip_join_options(p_join_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  options jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to view trip invite options.';
  end if;

  select jsonb_build_object(
    'trip_id', t.id,
    'start_date', t.start_date,
    'stops', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'order_index', s.order_index,
          'arrival_time', s.arrival_time,
          'departure_time', s.departure_time
        ) order by s.order_index
      )
      from public.stops s
      where s.trip_id = t.id
    ), '[]'::jsonb)
  )
  into options
  from public.trips t
  where upper(t.join_code) = upper(btrim(p_join_code))
    and t.status = 'active';

  if options is null then
    raise exception 'No active trip was found for that invite code.';
  end if;
  return options;
end;
$$;

create or replace function public.join_trip_by_code(
  p_join_code text,
  p_display_name text,
  p_joined_stop_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  joining_user uuid := (select auth.uid());
  target_trip_id uuid;
  target_start_date date;
  join_time timestamptz;
  clean_name text := nullif(btrim(p_display_name), '');
begin
  if joining_user is null then
    raise exception 'Sign in to join a trip.';
  end if;

  select t.id, t.start_date into target_trip_id, target_start_date
  from public.trips t
  where upper(t.join_code) = upper(btrim(p_join_code))
    and t.status = 'active';

  if target_trip_id is null then
    raise exception 'No active trip was found for that invite code.';
  end if;

  if p_joined_stop_id is null then
    join_time := target_start_date::timestamp at time zone 'UTC';
  else
    select coalesce(s.arrival_time, s.departure_time)
      into join_time
    from public.stops s
    where s.id = p_joined_stop_id
      and s.trip_id = target_trip_id
      and (s.arrival_time is not null or s.departure_time is not null);
    if not found then
      raise exception 'Choose a route stop with an arrival or departure time.';
    end if;
  end if;

  clean_name := left(coalesce(clean_name, split_part((select auth.jwt()) ->> 'email', '@', 1), 'Trip member'), 80);

  insert into public.trip_members (
    trip_id, user_id, display_name, role, joined_at, joined_stop_id, left_at, left_stop_id
  )
  values (
    target_trip_id, joining_user, clean_name, 'member', join_time, p_joined_stop_id, null, null
  )
  on conflict (trip_id, user_id) do update
    set display_name = excluded.display_name,
        role = 'member',
        joined_at = excluded.joined_at,
        joined_stop_id = excluded.joined_stop_id,
        left_at = null,
        left_stop_id = null
    where public.trip_members.left_at is not null
      and public.trip_members.left_at <= now();

  if not found then
    raise exception 'You are already an active member of this trip.';
  end if;

  return target_trip_id;
end;
$$;

create or replace function public.set_trip_member_route(
  p_member_id uuid,
  p_joined_stop_id uuid,
  p_joined_at timestamptz,
  p_left_stop_id uuid,
  p_left_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_trip_id uuid;
begin
  select tm.trip_id into member_trip_id
  from public.trip_members tm
  where tm.id = p_member_id;

  if member_trip_id is null then
    raise exception 'Trip member not found.';
  end if;
  if not (select public.is_trip_admin(member_trip_id)) then
    raise exception 'Only an active trip admin can update member route dates.';
  end if;
  if p_joined_at is null then
    raise exception 'An entry date is required.';
  end if;
  if p_joined_stop_id is not null and not exists (
    select 1 from public.stops s
    where s.id = p_joined_stop_id and s.trip_id = member_trip_id
  ) then
    raise exception 'The entry stop does not belong to this trip.';
  end if;
  if p_left_at is null and p_left_stop_id is not null then
    raise exception 'Clear the exit stop when clearing the exit date.';
  end if;
  if p_left_at is not null and p_left_stop_id is null then
    raise exception 'Choose an exit stop for the exit date.';
  end if;
  if p_left_stop_id is not null and not exists (
    select 1 from public.stops s
    where s.id = p_left_stop_id and s.trip_id = member_trip_id
  ) then
    raise exception 'The exit stop does not belong to this trip.';
  end if;
  if p_joined_stop_id is not null
    and p_left_stop_id is not null
    and not exists (
      select 1
      from public.stops entry_stop
      join public.stops exit_stop
        on exit_stop.id = p_left_stop_id
       and exit_stop.trip_id = member_trip_id
      where entry_stop.id = p_joined_stop_id
        and entry_stop.trip_id = member_trip_id
        and entry_stop.order_index <= exit_stop.order_index
    ) then
    raise exception 'The exit stop cannot be before the entry stop.';
  end if;
  if p_left_at is not null and p_left_at < p_joined_at then
    raise exception 'The exit date cannot be before the entry date.';
  end if;

  update public.trip_members
  set joined_stop_id = p_joined_stop_id,
      joined_at = p_joined_at,
      left_stop_id = p_left_stop_id,
      left_at = p_left_at
  where id = p_member_id
    and trip_id = member_trip_id;
end;
$$;

create or replace function public.leave_trip_from_route(
  p_exit_stop_id uuid,
  p_exit_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_row public.trip_members%rowtype;
  trip_is_active boolean;
begin
  select tm.* into member_row
  from public.trip_members tm
  where tm.user_id = (select auth.uid())
    and (tm.left_at is null or tm.left_at > now())
    and tm.role = 'member'
    and exists (
      select 1 from public.stops s
      where s.id = p_exit_stop_id and s.trip_id = tm.trip_id
    )
  limit 1;

  if not found then
    raise exception 'Only an active non-admin member can leave from a route stop.';
  end if;
  select t.status = 'active' into trip_is_active
  from public.trips t
  where t.id = member_row.trip_id;
  if not coalesce(trip_is_active, false) then
    raise exception 'Only members of an active trip can leave from the route.';
  end if;
  if not exists (
    select 1 from public.stops s
    where s.id = p_exit_stop_id and s.trip_id = member_row.trip_id
  ) then
    raise exception 'Choose an exit stop on this trip.';
  end if;
  if p_exit_at is null or p_exit_at < member_row.joined_at then
    raise exception 'The exit date must be on or after your entry date.';
  end if;
  if member_row.joined_stop_id is not null and not exists (
    select 1
    from public.stops entry_stop
    join public.stops exit_stop
      on exit_stop.id = p_exit_stop_id
     and exit_stop.trip_id = member_row.trip_id
    where entry_stop.id = member_row.joined_stop_id
      and entry_stop.trip_id = member_row.trip_id
      and entry_stop.order_index <= exit_stop.order_index
  ) then
    raise exception 'The exit stop cannot be before your entry stop.';
  end if;

  update public.trip_members
  set left_stop_id = p_exit_stop_id,
      left_at = p_exit_at
  where id = member_row.id;
end;
$$;

drop function if exists public.create_expense_with_splits(
  uuid, text, integer, public.expense_category, timestamptz, uuid,
  public.expense_split_type, boolean, uuid[], integer[]
);

create or replace function public.create_expense_with_splits(
  p_trip_id uuid,
  p_title text,
  p_amount_paise integer,
  p_category public.expense_category,
  p_expense_date timestamptz,
  p_paid_by_member_id uuid,
  p_split_type public.expense_split_type,
  p_is_fixed_cost boolean,
  p_member_ids uuid[],
  p_shares_paise integer[],
  p_stop_id uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_expense_id uuid;
  split_total bigint;
begin
  if coalesce(cardinality(p_member_ids), 0) = 0
    or cardinality(p_member_ids) is distinct from cardinality(p_shares_paise) then
    raise exception 'Expense splits must include matching members and shares.';
  end if;

  select coalesce(sum(share), 0) into split_total
  from unnest(p_shares_paise) as shares(share);

  if split_total <> p_amount_paise then
    raise exception 'Expense shares must add up to the full amount.';
  end if;

  if p_stop_id is not null and not exists (
    select 1 from public.stops s
    where s.id = p_stop_id and s.trip_id = p_trip_id
  ) then
    raise exception 'The selected stop does not belong to this trip.';
  end if;

  insert into public.expenses (
    trip_id, title, amount_paise, category, expense_date, stop_id,
    paid_by_member_id, split_type, is_fixed_cost
  )
  values (
    p_trip_id, p_title, p_amount_paise, p_category, p_expense_date, p_stop_id,
    p_paid_by_member_id, p_split_type, p_is_fixed_cost
  )
  returning id into new_expense_id;

  insert into public.expense_splits (expense_id, member_id, share_paise)
  select new_expense_id, split.member_id, split.share_paise
  from unnest(p_member_ids, p_shares_paise) as split(member_id, share_paise);

  return new_expense_id;
end;
$$;

create or replace function public.set_trip_origin_travel_mode(
  p_trip_id uuid,
  p_travel_mode public.travel_mode
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_trip_active_member(p_trip_id)) then
    raise exception 'Only active trip members can update an open route.';
  end if;

  update public.trips
  set origin_travel_mode = p_travel_mode
  where id = p_trip_id;

  if not found then
    raise exception 'Trip not found.';
  end if;
end;
$$;

create or replace function public.set_trip_route_endpoints(
  p_trip_id uuid,
  p_origin text,
  p_destination text,
  p_origin_travel_mode public.travel_mode,
  p_origin_lat double precision,
  p_origin_lng double precision,
  p_origin_notes text,
  p_origin_duration_hours double precision,
  p_destination_lat double precision,
  p_destination_lng double precision,
  p_destination_notes text,
  p_destination_duration_hours double precision
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(trim(p_origin), '') is null or nullif(trim(p_destination), '') is null then
    raise exception 'Route origin and destination are required.';
  end if;

  if not (select public.is_trip_active_member(p_trip_id)) then
    raise exception 'Only active trip members can update an open route.';
  end if;

  update public.trips
  set origin = p_origin,
      destination = p_destination,
      origin_travel_mode = p_origin_travel_mode,
      origin_lat = p_origin_lat,
      origin_lng = p_origin_lng,
      origin_notes = p_origin_notes,
      origin_duration_hours = p_origin_duration_hours,
      destination_lat = p_destination_lat,
      destination_lng = p_destination_lng,
      destination_notes = p_destination_notes,
      destination_duration_hours = p_destination_duration_hours
  where id = p_trip_id;

  if not found then
    raise exception 'Trip not found.';
  end if;
end;
$$;

alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.stops enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;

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

drop policy if exists "Trip members can view their trips" on public.trips;
create policy "Trip members can view their trips"
on public.trips for select to authenticated
using ((select public.is_trip_member(id)));

drop policy if exists "Users can create trips" on public.trips;
create policy "Users can create trips"
on public.trips for insert to authenticated
with check (created_by = (select auth.uid()));

drop policy if exists "Trip admins can update trips" on public.trips;
create policy "Trip admins can update trips"
on public.trips for update to authenticated
using ((select public.is_trip_admin(id)))
with check ((select public.is_trip_admin(id)));

drop policy if exists "Trip admins can delete trips" on public.trips;
create policy "Trip admins can delete trips"
on public.trips for delete to authenticated
using ((select public.is_trip_admin(id)) or created_by = (select auth.uid()));

drop policy if exists "Trip members can view member list" on public.trip_members;
create policy "Trip members can view member list"
on public.trip_members for select to authenticated
using ((select public.is_trip_member(trip_id)));

drop policy if exists "Trip admins can update members" on public.trip_members;
create policy "Trip admins can update members"
on public.trip_members for update to authenticated
using ((select public.is_trip_admin(trip_id)))
with check ((select public.is_trip_admin(trip_id)));

drop policy if exists "Trip members can view stops" on public.stops;
create policy "Trip members can view stops"
on public.stops for select to authenticated
using ((select public.is_trip_member(trip_id)));
drop policy if exists "Trip members can add stops" on public.stops;
create policy "Trip members can add stops"
on public.stops for insert to authenticated
with check ((select public.is_trip_active_member(trip_id)));
drop policy if exists "Trip members can update stops" on public.stops;
create policy "Trip members can update stops"
on public.stops for update to authenticated
using ((select public.is_trip_active_member(trip_id)))
with check ((select public.is_trip_active_member(trip_id)));
drop policy if exists "Trip members can delete stops" on public.stops;
create policy "Trip members can delete stops"
on public.stops for delete to authenticated
using ((select public.is_trip_active_member(trip_id)));

drop policy if exists "Trip members can view expenses" on public.expenses;
create policy "Trip members can view expenses"
on public.expenses for select to authenticated
using ((select public.is_trip_member(trip_id)));
drop policy if exists "Trip members can add expenses" on public.expenses;
create policy "Trip members can add expenses"
on public.expenses for insert to authenticated
with check ((select public.is_trip_active_member(trip_id)));
drop policy if exists "Trip members can update expenses" on public.expenses;
create policy "Trip members can update expenses"
on public.expenses for update to authenticated
using ((select public.is_trip_active_member(trip_id)))
with check ((select public.is_trip_active_member(trip_id)));
drop policy if exists "Trip members can delete expenses" on public.expenses;
create policy "Trip members can delete expenses"
on public.expenses for delete to authenticated
using ((select public.is_trip_active_member(trip_id)));

drop policy if exists "Trip members can view expense splits" on public.expense_splits;
create policy "Trip members can view expense splits"
on public.expense_splits for select to authenticated
using ((select public.is_expense_trip_member(expense_id)));
drop policy if exists "Trip members can add expense splits" on public.expense_splits;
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
drop policy if exists "Trip members can update expense splits" on public.expense_splits;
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
drop policy if exists "Trip members can delete expense splits" on public.expense_splits;
create policy "Trip members can delete expense splits"
on public.expense_splits for delete to authenticated
using ((select public.is_trip_active_member((select e.trip_id from public.expenses e where e.id = expense_splits.expense_id))));

grant execute on function public.create_expense_with_splits(
uuid, text, integer, public.expense_category, timestamptz, uuid,
public.expense_split_type, boolean, uuid[], integer[], uuid
) to authenticated;

revoke all on function public.create_expense_with_splits(
uuid, text, integer, public.expense_category, timestamptz, uuid,
public.expense_split_type, boolean, uuid[], integer[], uuid
) from public, anon;
grant execute on function public.set_trip_origin_travel_mode(uuid, public.travel_mode) to authenticated;
revoke all on function public.set_trip_origin_travel_mode(uuid, public.travel_mode) from public, anon;
grant execute on function public.set_trip_route_endpoints(uuid, text, text, public.travel_mode, double precision, double precision, text, double precision, double precision, double precision, text, double precision) to authenticated;
revoke all on function public.set_trip_route_endpoints(uuid, text, text, public.travel_mode, double precision, double precision, text, double precision, double precision, double precision, text, double precision) from public, anon;

grant execute on function public.get_trip_join_options(text) to authenticated;
revoke all on function public.get_trip_join_options(text) from public, anon;
grant execute on function public.join_trip_by_code(text, text, uuid) to authenticated;
revoke all on function public.join_trip_by_code(text, text, uuid) from public, anon;
grant execute on function public.set_trip_member_route(uuid, uuid, timestamptz, uuid, timestamptz) to authenticated;
revoke all on function public.set_trip_member_route(uuid, uuid, timestamptz, uuid, timestamptz) from public, anon;
grant execute on function public.leave_trip_from_route(uuid, timestamptz) to authenticated;
revoke all on function public.leave_trip_from_route(uuid, timestamptz) from public, anon;
grant execute on function public.is_member_eligible_for_expense(uuid, uuid) to authenticated;
revoke all on function public.is_member_eligible_for_expense(uuid, uuid) from public, anon;

do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['trips', 'trip_members', 'stops', 'expenses', 'expense_splits']
    loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end
$$;
