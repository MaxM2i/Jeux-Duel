-- Statistiques agrégées visibles dans la liste des joueurs en ligne.
-- À exécuter dans Supabase SQL Editor après la migration de présence.
create table if not exists public.player_public_stats (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dq_games integer not null default 0 check (dq_games >= 0),
  dq_correct integer not null default 0 check (dq_correct >= 0),
  dq_wrong integer not null default 0 check (dq_wrong >= 0),
  dq_total_ms bigint not null default 0 check (dq_total_ms >= 0),
  dq_timed integer not null default 0 check (dq_timed >= 0),
  rm_games integer not null default 0 check (rm_games >= 0),
  rm_rounds integer not null default 0 check (rm_rounds >= 0),
  rm_answers integer not null default 0 check (rm_answers >= 0),
  rm_points integer not null default 0 check (rm_points >= 0),
  mr_points integer not null default 0 check (mr_points >= 0),
  mr_exercises integer not null default 0 check (mr_exercises >= 0),
  mr_correct integer not null default 0 check (mr_correct >= 0),
  mr_total_ms bigint not null default 0 check (mr_total_ms >= 0),
  mr_timed integer not null default 0 check (mr_timed >= 0),
  mr_lessons integer not null default 0 check (mr_lessons >= 0),
  updated_at timestamptz not null default now()
);
alter table public.player_public_stats add column if not exists dq_total_ms bigint not null default 0;
alter table public.player_public_stats add column if not exists dq_timed integer not null default 0;
alter table public.player_public_stats add column if not exists mr_total_ms bigint not null default 0;
alter table public.player_public_stats add column if not exists mr_timed integer not null default 0;
alter table public.player_public_stats enable row level security;
drop policy if exists player_public_stats_read_authenticated on public.player_public_stats;
create policy player_public_stats_read_authenticated on public.player_public_stats for select to authenticated using (true);
drop policy if exists player_public_stats_write_own on public.player_public_stats;
create policy player_public_stats_write_own on public.player_public_stats for insert to authenticated with check (user_id=auth.uid());
drop policy if exists player_public_stats_update_own on public.player_public_stats;
create policy player_public_stats_update_own on public.player_public_stats for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
grant select,insert,update on public.player_public_stats to authenticated;

drop function if exists public.get_online_players();
create function public.get_online_players()
returns table(
  user_id uuid, display_name text, avatar text, custom_avatar text,
  friend_code text, presence_status text, presence_game text,
  last_seen_at timestamptz, friend_status text,
  dq_games integer, dq_correct integer, dq_wrong integer, dq_total_ms bigint, dq_timed integer,
  rm_games integer, rm_rounds integer, rm_answers integer, rm_points integer,
  mr_points integer, mr_exercises integer, mr_correct integer, mr_total_ms bigint, mr_timed integer, mr_lessons integer,
  stats_updated_at timestamptz
)
language sql stable security definer set search_path=public as $$
  select p.user_id,p.display_name,p.avatar,p.custom_avatar,p.friend_code,
         p.presence_status,p.presence_game,pr.last_seen_at,f.status,
         coalesce(s.dq_games,0),coalesce(s.dq_correct,0),coalesce(s.dq_wrong,0),coalesce(s.dq_total_ms,0),coalesce(s.dq_timed,0),
         coalesce(s.rm_games,0),coalesce(s.rm_rounds,0),coalesce(s.rm_answers,0),coalesce(s.rm_points,0),
         coalesce(s.mr_points,0),coalesce(s.mr_exercises,0),coalesce(s.mr_correct,0),coalesce(s.mr_total_ms,0),coalesce(s.mr_timed,0),coalesce(s.mr_lessons,0),s.updated_at
  from public.player_presence pr
  join public.player_profiles p on p.user_id=pr.user_id
  left join public.player_public_stats s on s.user_id=p.user_id
  left join public.friendships f on
    (f.requester_id=auth.uid() and f.addressee_id=p.user_id)
    or (f.addressee_id=auth.uid() and f.requester_id=p.user_id)
  where auth.uid() is not null and pr.user_id<>auth.uid()
    and pr.last_seen_at > now()-interval '90 seconds'
  order by case when f.status='accepted' then 0 else 1 end,p.display_name;
$$;
revoke all on function public.get_online_players() from public;
grant execute on function public.get_online_players() to authenticated;
