-- Invitations persistantes et classements partagés Jeux Créamaxx.
-- À exécuter après 20261230_player_public_stats.sql.
alter table public.player_public_stats
  add column if not exists dq_solo integer not null default 0,
  add column if not exists dq_challenge integer not null default 0,
  add column if not exists dq_multi integer not null default 0,
  add column if not exists rm_solo integer not null default 0,
  add column if not exists rm_challenge integer not null default 0,
  add column if not exists rm_multi integer not null default 0,
  add column if not exists mr_solo integer not null default 0,
  add column if not exists mr_challenge integer not null default 0,
  add column if not exists mr_multi integer not null default 0;

create table if not exists public.game_challenges (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  game text not null check (game in ('mathrush','drole-de-quizz','reponse-moi')),
  mode text not null default 'default',
  options jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '5 minutes',
  responded_at timestamptz,
  check (sender_id <> receiver_id)
);
create index if not exists game_challenges_receiver_pending_idx on public.game_challenges(receiver_id,status,created_at desc);
create index if not exists game_challenges_sender_pending_idx on public.game_challenges(sender_id,status,created_at desc);
alter table public.game_challenges enable row level security;
drop policy if exists game_challenges_read_participant on public.game_challenges;
create policy game_challenges_read_participant on public.game_challenges for select to authenticated using (auth.uid()=sender_id or auth.uid()=receiver_id);
drop policy if exists game_challenges_insert_sender on public.game_challenges;
create policy game_challenges_insert_sender on public.game_challenges for insert to authenticated with check (auth.uid()=sender_id and expires_at<=now()+interval '6 minutes' and expires_at>now());
drop policy if exists game_challenges_update_participant on public.game_challenges;
create policy game_challenges_update_participant on public.game_challenges for update to authenticated
using (auth.uid()=sender_id or auth.uid()=receiver_id)
with check ((auth.uid()=sender_id and status='cancelled') or (auth.uid()=receiver_id and status in ('accepted','declined')));
grant select,insert,update on public.game_challenges to authenticated;

-- Classements cumulés calculés à partir des agrégats synchronisés des trois jeux.
-- Catégories : general, mathrush, drole-de-quizz, reponse-moi, solo, defis, multijoueur.
create or replace function public.get_jeux_leaderboard(p_category text default 'general', p_limit integer default 20)
returns table(user_id uuid, display_name text, avatar text, score bigint, games bigint, category text)
language sql stable security definer set search_path=public as $$
  with base as (
    select p.user_id,p.display_name,coalesce(p.custom_avatar,p.avatar) avatar,
      coalesce(s.dq_games,0) dq_games,coalesce(s.rm_games,0) rm_games,
      coalesce(s.mr_exercises,0) mr_games,coalesce(s.dq_correct,0)+coalesce(s.rm_points,0)+coalesce(s.mr_points,0) total_score,
      coalesce(s.dq_solo,0)+coalesce(s.rm_solo,0)+coalesce(s.mr_solo,0) solo_games,
      coalesce(s.dq_challenge,0)+coalesce(s.rm_challenge,0)+coalesce(s.mr_challenge,0) challenge_games,
      coalesce(s.dq_multi,0)+coalesce(s.rm_multi,0)+coalesce(s.mr_multi,0) multi_games,
      coalesce(s.mr_points,0) mr_score,coalesce(s.dq_correct,0) dq_score,coalesce(s.rm_points,0) rm_score
    from public.player_profiles p left join public.player_public_stats s on s.user_id=p.user_id
  ), ranked as (
    select b.*,
      case p_category when 'mathrush' then mr_score when 'drole-de-quizz' then dq_score when 'reponse-moi' then rm_score
        when 'solo' then solo_games when 'defis' then challenge_games when 'multijoueur' then multi_games
        else total_score end::bigint metric,
      case p_category when 'mathrush' then mr_games when 'drole-de-quizz' then dq_games when 'reponse-moi' then rm_games
        when 'solo' then solo_games when 'defis' then challenge_games when 'multijoueur' then multi_games
        else dq_games+rm_games+mr_games end::bigint game_count
    from base b
  )
  select r.user_id,r.display_name,r.avatar,r.metric,r.game_count,p_category
  from ranked r where r.metric>0 or r.game_count>0
  order by r.metric desc,r.game_count desc,r.display_name asc
  limit greatest(1,least(coalesce(p_limit,20),100));
$$;
revoke all on function public.get_jeux_leaderboard(text,integer) from public;
grant execute on function public.get_jeux_leaderboard(text,integer) to authenticated;
