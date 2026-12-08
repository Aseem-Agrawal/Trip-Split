alter table public.trips
  add column if not exists origin_lat double precision,
  add column if not exists origin_lng double precision,
  add column if not exists origin_notes text,
  add column if not exists origin_duration_hours double precision,
  add column if not exists destination_lat double precision,
  add column if not exists destination_lng double precision,
  add column if not exists destination_notes text,
  add column if not exists destination_duration_hours double precision;

alter table public.stops
  add column if not exists lat double precision,
  add column if not exists lng double precision;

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

grant execute on function public.set_trip_route_endpoints(
  uuid, text, text, public.travel_mode, double precision, double precision, text, double precision,
  double precision, double precision, text, double precision
) to authenticated;
revoke all on function public.set_trip_route_endpoints(
  uuid, text, text, public.travel_mode, double precision, double precision, text, double precision,
  double precision, double precision, text, double precision
) from public, anon;
