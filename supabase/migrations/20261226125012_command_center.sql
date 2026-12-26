create schema if not exists aero_private;
create function aero_private.touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;

create table public.profiles (
 user_id uuid primary key default auth.uid() references auth.users on delete cascade,
 display_name text not null default '' check(length(display_name)<=100),
 threshold real not null default 0.25 check(threshold between 0.05 and 0.95),
 theme text not null default 'Night' check(theme in ('Night','Day'))
);
create table public.missions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120),
 mode text not null check(mode in ('Flood','Earthquake','Forest Fire','Landslide','Avalanche','Missing Person')),
 priority text not null default 'High' check(priority in ('Critical','High','Normal')),
 status text not null default 'Active' check(status in ('Planned','Active','Paused','Completed')),
 area text not null check(length(trim(area)) between 1 and 180),
 lat double precision check(lat between -90 and 90),
 lng double precision check(lng between -180 and 180),
 radius integer not null default 500 check(radius between 10 and 50000),
 context text not null default '' check(length(context)<=500),
 notes text not null default '' check(length(notes)<=2000),
 unique(user_id,id), check((lat is null)=(lng is null))
);
create table public.rescue_teams (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 specialty text not null default '' check(length(specialty)<=100),
 size int not null default 1 check(size between 1 and 500),
 status text not null default 'Available' check(status in ('Available','Deployed','Standby','Off duty')),
 unique(user_id,id)
);
create table public.mission_assignments (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 mission_id uuid not null,team_id uuid not null,
 foreign key(user_id,mission_id) references public.missions(user_id,id) on delete cascade,
 foreign key(user_id,team_id) references public.rescue_teams(user_id,id) on delete cascade,
 unique(user_id,mission_id,team_id)
);
create index team_lookup on public.mission_assignments(user_id,team_id);
create table public.detections (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 mission_id uuid not null,
 filename text not null check(length(filename) between 1 and 255),
 kind text not null check(kind in ('image','video')),
 threshold real not null check(threshold between 0.05 and 0.95),
 frames integer not null check(frames between 1 and 120),
 elapsed_ms real not null check(elapsed_ms >= 0 and elapsed_ms < 3600000),
 boxes jsonb not null check(jsonb_typeof(boxes)='array' and jsonb_array_length(boxes)<=12000),
 count integer generated always as (jsonb_array_length(boxes)) stored,
 review text not null default 'Pending' check(review in ('Pending','Verified','Rejected')),
 lat double precision check(lat between -90 and 90),
 lng double precision check(lng between -180 and 180),
 check((lat is null)=(lng is null)),
 foreign key(user_id,mission_id) references public.missions(user_id,id) on delete cascade
);
create table public.alerts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 mission_id uuid not null, message text not null, acknowledged boolean not null default false,
 foreign key(user_id,mission_id) references public.missions(user_id,id) on delete cascade
);
create table public.reports (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 format text not null check(format in ('PDF','CSV')),
 records int not null check(records>=0)
);
create table public.activity_logs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 mission_id uuid not null, message text not null,
 foreign key(user_id,mission_id) references public.missions(user_id,id) on delete cascade
);
do $$
declare t text;
begin
 foreach t in array array['profiles','missions','detections','rescue_teams','mission_assignments','alerts','reports','activity_logs'] loop
 execute format('alter table public.%I add created_at timestamptz not null default now(), add updated_at timestamptz not null default now(), enable row level security',t);
 execute format('create trigger touch before update on public.%I for each row execute function aero_private.touch()',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant select,insert on public.%I to authenticated',t);
 execute format('create policy owner on public.%I for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()))',t);
 if t <> 'profiles' then execute format('create index on public.%I(user_id,created_at desc)',t); end if;
 if t in ('detections','alerts','activity_logs') then execute format('create index on public.%I(user_id,mission_id)',t); end if;
 end loop;
end $$;
grant update,delete on public.missions,public.rescue_teams to authenticated;
grant update on public.profiles to authenticated;
grant delete on public.mission_assignments to authenticated;
grant update(review,lat,lng) on public.detections to authenticated;
grant update(acknowledged) on public.alerts to authenticated;
create function aero_private.record_event() returns trigger language plpgsql set search_path='' as $$
declare mid uuid; description text;
begin
 if tg_table_name='missions' then
 mid:=new.id; description:=case when tg_op='INSERT' then 'Mission opened' else 'Mission updated' end || ' · ' || new.status || ' · ' || new.priority;
 elsif tg_table_name='detections' then
 mid:=new.mission_id; description:=new.filename || ' · ' || new.count || ' boxes · ' || new.review;
 if tg_op='INSERT' and new.count>0 then insert into public.alerts(mission_id,message) values(mid,description); end if;
 else
 mid:=coalesce(new.mission_id,old.mission_id);
 if not exists(select from public.missions where id=mid) then return null; end if;
 description:=case when tg_op='INSERT' then 'Team assigned' else 'Team released' end || coalesce((select ' · '||name from public.rescue_teams where id=coalesce(new.team_id,old.team_id)),'');
 end if;
 insert into public.activity_logs(mission_id,message) values(mid,description); return null;
end $$;
create trigger timeline after insert or update on public.missions for each row execute function aero_private.record_event();
create trigger timeline after insert or update on public.detections for each row execute function aero_private.record_event();
create trigger timeline after insert or delete on public.mission_assignments for each row execute function aero_private.record_event();
insert into storage.buckets(id,name,public,file_size_limit) values ('aero-models','aero-models',false,20000000);
