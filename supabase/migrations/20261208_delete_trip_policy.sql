drop policy if exists "Trip admins can delete trips" on public.trips;
create policy "Trip admins can delete trips"
on public.trips for delete to authenticated
using ((select public.is_trip_admin(id)) or created_by = (select auth.uid()));
