-- Jeux Créamaxx : présence globale et historique des défis MathRush.
-- À exécuter une seule fois dans Supabase SQL Editor.

alter table public.player_profiles
  add column if not exists presence_status text not null default 'available',
  add column if not exists presence_game text;
alter table public.player_profiles
  drop constraint if exists player_profiles_presence_status_check;
alter table public.player_profiles
  add constraint player_profiles_presence_status_check
  check (presence_status in ('available','add_friends','waiting','dnd'));
alter table public.player_profiles
  drop constraint if exists player_profiles_presence_game_check;
alter table public.player_profiles
  add constraint player_profiles_presence_game_check
  check (presence_game is null or presence_game in ('drole-de-quizz','mathrush','reponse-moi'));

create table if not exists public.player_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_game text,
  last_seen_at timestamptz not null default now()
);
create index if not exists player_presence_last_seen_idx on public.player_presence(last_seen_at desc);
alter table public.player_presence enable row level security;
drop policy if exists player_presence_read_authenticated on public.player_presence;
create policy player_presence_read_authenticated on public.player_presence
  for select to authenticated using (true);
drop policy if exists player_presence_write_own on public.player_presence;
create policy player_presence_write_own on public.player_presence
  for insert to authenticated with check (user_id=auth.uid());
drop policy if exists player_presence_update_own on public.player_presence;
create policy player_presence_update_own on public.player_presence
  for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
grant select,insert,update on public.player_presence to authenticated;

create or replace function public.get_online_players()
returns table(
  user_id uuid, display_name text, avatar text, custom_avatar text,
  friend_code text, presence_status text, presence_game text,
  last_seen_at timestamptz, friend_status text
)
language sql stable security definer set search_path=public as $$
  select p.user_id,p.display_name,p.avatar,p.custom_avatar,p.friend_code,
         p.presence_status,p.presence_game,pr.last_seen_at,
         f.status as friend_status
  from public.player_presence pr
  join public.player_profiles p on p.user_id=pr.user_id
  left join public.friendships f on
    (f.requester_id=auth.uid() and f.addressee_id=p.user_id)
    or (f.addressee_id=auth.uid() and f.requester_id=p.user_id)
  where auth.uid() is not null and pr.user_id<>auth.uid()
    and pr.last_seen_at > now()-interval '90 seconds'
  order by case when f.status='accepted' then 0 else 1 end,
           p.display_name;
$$;
revoke all on function public.get_online_players() from public;
grant execute on function public.get_online_players() to authenticated;

-- Un duel MathRush est enregistré par l'hôte connecté après la partie.
create table if not exists public.mathrush_friend_matches (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id) on delete cascade,
  guest_id uuid not null references auth.users(id) on delete cascade,
  host_name text not null default 'Joueur',
  guest_name text not null default 'Joueur',
  host_score integer not null default 0,
  guest_score integer not null default 0,
  match_kind text not null default 'duel' check(match_kind in ('duel','revenge','belle')),
  played_at timestamptz not null default now(),
  check(host_id<>guest_id)
);
create index if not exists mathrush_matches_host_idx on public.mathrush_friend_matches(host_id,played_at desc);
create index if not exists mathrush_matches_guest_idx on public.mathrush_friend_matches(guest_id,played_at desc);
alter table public.mathrush_friend_matches enable row level security;
drop policy if exists mathrush_matches_read_participants on public.mathrush_friend_matches;
create policy mathrush_matches_read_participants on public.mathrush_friend_matches
  for select to authenticated using (auth.uid() in (host_id,guest_id));

create or replace function public.save_mathrush_friend_match(
  p_guest_id uuid,p_host_score integer,p_guest_score integer,
  p_host_name text,p_guest_name text,p_match_kind text default 'duel'
) returns uuid
language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if auth.uid() is null or p_guest_id is null or p_guest_id=auth.uid() then
    raise exception 'Participants invalides ou connexion requise.';
  end if;
  if not exists (
    select 1 from public.friendships f where f.status='accepted'
      and ((f.requester_id=auth.uid() and f.addressee_id=p_guest_id)
        or (f.addressee_id=auth.uid() and f.requester_id=p_guest_id))
  ) then raise exception 'L’historique est réservé aux amis acceptés.'; end if;
  insert into public.mathrush_friend_matches(host_id,guest_id,host_name,guest_name,host_score,guest_score,match_kind)
  values(auth.uid(),p_guest_id,left(coalesce(p_host_name,'Joueur'),24),left(coalesce(p_guest_name,'Joueur'),24),
    greatest(0,coalesce(p_host_score,0)),greatest(0,coalesce(p_guest_score,0)),
    case when p_match_kind in ('revenge','belle') then p_match_kind else 'duel' end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.save_mathrush_friend_match(uuid,integer,integer,text,text,text) from public;
grant execute on function public.save_mathrush_friend_match(uuid,integer,integer,text,text,text) to authenticated;

create or replace function public.get_mathrush_friend_history()
returns table(
  id uuid, played_at timestamptz, friend_id uuid, friend_name text,
  my_score integer, friend_score integer, match_kind text
)
language sql stable security definer set search_path=public as $$
  select m.id,m.played_at,
    case when m.host_id=auth.uid() then m.guest_id else m.host_id end,
    case when m.host_id=auth.uid() then m.guest_name else m.host_name end,
    case when m.host_id=auth.uid() then m.host_score else m.guest_score end,
    case when m.host_id=auth.uid() then m.guest_score else m.host_score end,
    m.match_kind
  from public.mathrush_friend_matches m
  where auth.uid() in (m.host_id,m.guest_id)
  order by m.played_at desc limit 50;
$$;
revoke all on function public.get_mathrush_friend_history() from public;
grant execute on function public.get_mathrush_friend_history() to authenticated;
