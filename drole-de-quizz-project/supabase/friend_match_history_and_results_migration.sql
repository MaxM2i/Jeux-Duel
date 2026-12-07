-- À exécuter dans Supabase SQL Editor.

-- Historique persistant de chaque manche, y compris les revanches/belles.
create table if not exists public.friend_match_results (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  game_index integer not null check (game_index > 0),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name_snapshot text not null,
  avatar_snapshot text,
  final_score integer not null default 0,
  is_winner boolean not null default false,
  played_at timestamptz not null default now(),
  unique(room_id, game_index, user_id)
);
create index if not exists friend_match_results_user_idx on public.friend_match_results(user_id, played_at desc);
create index if not exists friend_match_results_room_idx on public.friend_match_results(room_id, game_index);
alter table public.friend_match_results enable row level security;

create or replace function public.save_room_results(p_room_id uuid, p_results jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_user_id uuid;
  v_game_index integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.game_rooms r where r.id = p_room_id and r.host_id = auth.uid()
  ) then raise exception 'Seul l’hôte connecté peut enregistrer les résultats de ce salon.'; end if;
  if jsonb_typeof(p_results) <> 'array' then raise exception 'Format de résultats invalide.'; end if;
  select coalesce(max(game_index),0)+1 into v_game_index from public.friend_match_results where room_id=p_room_id;
  for v_item in select value from jsonb_array_elements(p_results)
  loop
    v_user_id := (v_item->>'user_id')::uuid;
    if not exists (select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_user_id) then
      raise exception 'Un participant ne correspond pas aux membres de ce salon.';
    end if;
    insert into public.friend_match_results(
      room_id,game_index,user_id,display_name_snapshot,avatar_snapshot,final_score,is_winner
    ) values (
      p_room_id,v_game_index,v_user_id,left(coalesce(v_item->>'display_name_snapshot','Joueur'),24),
      v_item->>'avatar_snapshot',coalesce((v_item->>'final_score')::integer,0),
      coalesce((v_item->>'is_winner')::boolean,false)
    ) on conflict(room_id,game_index,user_id) do nothing;
  end loop;
  update public.game_rooms set status='finished', finished_at=now() where id=p_room_id;
end;
$$;

create or replace function public.get_friend_comparison()
returns table(
  user_id uuid, display_name text, shared_games bigint,
  my_wins bigint, friend_wins bigint, draws bigint
)
language sql stable security definer set search_path=public as $$
  with friends as (
    select case when f.requester_id=auth.uid() then f.addressee_id else f.requester_id end as friend_id
    from public.friendships f
    where f.status='accepted' and (f.requester_id=auth.uid() or f.addressee_id=auth.uid())
  ), shared as (
    select a.room_id,a.game_index,a.user_id as friend_id,a.final_score as friend_score,b.final_score as my_score
    from friends f
    join public.friend_match_results a on a.user_id=f.friend_id
    join public.friend_match_results b on b.room_id=a.room_id and b.game_index=a.game_index and b.user_id=auth.uid()
  )
  select f.friend_id,coalesce(p.display_name,'Ami'),count(s.room_id),
    count(*) filter(where s.my_score>s.friend_score),
    count(*) filter(where s.friend_score>s.my_score),
    count(*) filter(where s.friend_score=s.my_score)
  from friends f
  left join shared s on s.friend_id=f.friend_id
  left join public.player_profiles p on p.user_id=f.friend_id
  group by f.friend_id,p.display_name
  order by count(s.room_id) desc,coalesce(p.display_name,'Ami');
$$;

create or replace function public.get_friend_match_history(p_friend_id uuid)
returns table(
  room_id uuid, played_at timestamptz, game_mode text, topic_id text,
  my_score integer, friend_score integer
)
language plpgsql stable security definer set search_path=public as $$
begin
  if not exists (
    select 1 from public.friendships f where f.status='accepted'
    and ((f.requester_id=auth.uid() and f.addressee_id=p_friend_id)
      or (f.addressee_id=auth.uid() and f.requester_id=p_friend_id))
  ) then raise exception 'Cet historique est réservé aux amis acceptés.'; end if;
  return query
    select mine.room_id,mine.played_at,r.game_mode,r.topic_id,mine.final_score,other.final_score
    from public.friend_match_results mine
    join public.friend_match_results other
      on other.room_id=mine.room_id and other.game_index=mine.game_index and other.user_id=p_friend_id
    join public.game_rooms r on r.id=mine.room_id
    where mine.user_id=auth.uid()
    order by mine.played_at desc limit 50;
end;
$$;

revoke all on function public.save_room_results(uuid,jsonb) from public;
revoke all on function public.get_friend_comparison() from public;
revoke all on function public.get_friend_match_history(uuid) from public;
grant execute on function public.save_room_results(uuid,jsonb) to authenticated;
grant execute on function public.get_friend_comparison() to authenticated;
grant execute on function public.get_friend_match_history(uuid) to authenticated;
