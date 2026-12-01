-- Crée une demande d’ami lorsqu’un compte est créé depuis une invitation e-mail.
-- L’Edge Function invite-friend renseigne invited_by dans raw_user_meta_data.
create or replace function public.link_invited_friend()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  inviter uuid;
begin
  begin
    inviter := nullif(new.raw_user_meta_data ->> 'invited_by', '')::uuid;
  exception when invalid_text_representation then
    inviter := null;
  end;
  if inviter is not null and inviter <> new.id then
    insert into public.friendships (requester_id, addressee_id, status)
    values (inviter, new.id, 'pending')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_link_invited_friend on auth.users;
create trigger on_auth_user_created_link_invited_friend
after insert on auth.users
for each row execute procedure public.link_invited_friend();
