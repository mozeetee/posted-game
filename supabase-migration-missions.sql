-- ============================================================================
-- Secret Missions — a standalone weekend-long game (route: /missions).
--
-- The Game Master writes secret mission slips, deals them to guests, and texts
-- each guest a private link. Guests open their sealed missions, tap "I did it"
-- when they pull one off, and the Game Master approves it for coins. Most coins
-- at the end wins.
--
-- Completely separate from the `games` table (it never appears in the That's So
-- Them admin dashboard). Every table is LOCKED — no browser reads or writes at
-- all. Everything goes through the SECURITY DEFINER functions below, which check
-- the Game Master's host key or the guest's own key, so a guest can only ever see
-- their own missions, never anyone else's.
-- ============================================================================

create table if not exists mission_games (
  code        text primary key,
  host_key    text not null,
  title       text not null default 'Secret Missions',
  coin_name   text not null default 'coins',
  welcome     text not null default '',
  show_board  boolean not null default true,
  status      text not null default 'setup',  -- setup | live | ended
  created_at  timestamptz not null default now()
);

create table if not exists mission_guests (
  id          text primary key default replace(gen_random_uuid()::text, '-', ''),
  code        text not null references mission_games(code) on delete cascade,
  name        text not null,
  guest_key   text not null unique default replace(gen_random_uuid()::text, '-', ''),
  bonus       int  not null default 0,
  last_seen   timestamptz,
  created_at  timestamptz not null default clock_timestamp()
);
create index if not exists mission_guests_code on mission_guests (code);

create table if not exists mission_slips (
  id          text primary key default replace(gen_random_uuid()::text, '-', ''),
  code        text not null references mission_games(code) on delete cascade,
  guest_id    text references mission_guests(id) on delete set null,
  body        text not null,
  coins       int  not null default 1,
  status      text not null default 'open',   -- open | claimed | done
  note        text,                            -- guest's "how I did it"
  bounced     boolean not null default false,  -- GM said "not yet"
  opened_at   timestamptz,
  claimed_at  timestamptz,
  done_at     timestamptz,
  created_at  timestamptz not null default clock_timestamp()
);
create index if not exists mission_slips_code on mission_slips (code);
create index if not exists mission_slips_guest on mission_slips (guest_id);

alter table mission_games  enable row level security;
alter table mission_guests enable row level security;
alter table mission_slips  enable row level security;
-- No policies on purpose: the browser can't touch these tables directly.
revoke all on mission_games, mission_guests, mission_slips from anon, authenticated;

-- ── helpers ────────────────────────────────────────────────────────────────
create or replace function _mission_host_ok(p_code text, p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from mission_games where code = upper(p_code) and host_key = p_key) then
    raise exception 'Not allowed: wrong game or Game Master key';
  end if;
end $$;

create or replace function _mission_reset_slip(p_id text)
returns void language sql security definer set search_path = public as $$
  update mission_slips
     set status = 'open', note = null, bounced = false,
         opened_at = null, claimed_at = null, done_at = null
   where id = p_id;
$$;

-- ── Game Master: create / read / settings ─────────────────────────────────
create or replace function mission_create(
  p_title text,
  p_copy_from text default null,
  p_copy_key text default null,
  p_copy_guests boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_key  text := replace(gen_random_uuid()::text, '-', '');
begin
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from mission_games where code = v_code);
  end loop;

  insert into mission_games (code, host_key, title)
  values (v_code, v_key, coalesce(nullif(trim(p_title), ''), 'Secret Missions'));

  if p_copy_from is not null and p_copy_from <> '' then
    perform _mission_host_ok(p_copy_from, p_copy_key);
    update mission_games n
       set coin_name = o.coin_name, welcome = o.welcome, show_board = o.show_board
      from mission_games o
     where n.code = v_code and o.code = upper(p_copy_from);
    insert into mission_slips (code, body, coins)
      select v_code, body, coins from mission_slips
       where code = upper(p_copy_from) order by created_at;
    if p_copy_guests then
      insert into mission_guests (code, name)
        select v_code, name from mission_guests
         where code = upper(p_copy_from) order by created_at;
    end if;
  end if;

  return jsonb_build_object('code', v_code, 'key', v_key);
end $$;

create or replace function mission_host_get(p_code text, p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  return jsonb_build_object(
    'game', (select to_jsonb(g) - 'host_key' from mission_games g where code = upper(p_code)),
    'guests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'key', guest_key, 'bonus', bonus, 'last_seen', last_seen
      ) order by created_at)
      from mission_guests where code = upper(p_code)), '[]'::jsonb),
    'slips', coalesce((
      select jsonb_agg(to_jsonb(s) - 'code' order by created_at)
      from mission_slips s where code = upper(p_code)), '[]'::jsonb)
  );
end $$;

create or replace function mission_save_game(p_code text, p_key text, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  update mission_games set
    title      = coalesce(nullif(trim(p_patch->>'title'), ''), title),
    coin_name  = coalesce(nullif(trim(p_patch->>'coin_name'), ''), coin_name),
    welcome    = coalesce(p_patch->>'welcome', welcome),
    show_board = coalesce((p_patch->>'show_board')::boolean, show_board),
    status     = case when p_patch->>'status' in ('setup','live','ended')
                      then p_patch->>'status' else status end
  where code = upper(p_code);
end $$;

create or replace function mission_delete_game(p_code text, p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  delete from mission_games where code = upper(p_code);
end $$;

-- ── Game Master: guests ───────────────────────────────────────────────────
create or replace function mission_add_guests(p_code text, p_key text, p_names text[])
returns void language plpgsql security definer set search_path = public as $$
declare n text;
begin
  perform _mission_host_ok(p_code, p_key);
  foreach n in array p_names loop
    if trim(n) <> '' then
      insert into mission_guests (code, name) values (upper(p_code), left(trim(n), 40));
    end if;
  end loop;
end $$;

create or replace function mission_update_guest(
  p_code text, p_key text, p_guest text, p_name text default null, p_bonus_delta int default 0
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  update mission_guests
     set name  = coalesce(nullif(left(trim(p_name), 40), ''), name),
         bonus = bonus + coalesce(p_bonus_delta, 0)
   where id = p_guest and code = upper(p_code);
end $$;

create or replace function mission_remove_guest(p_code text, p_key text, p_guest text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  -- their missions go back to the unassigned pile, fresh
  update mission_slips
     set guest_id = null, status = 'open', note = null, bounced = false,
         opened_at = null, claimed_at = null, done_at = null
   where guest_id = p_guest and code = upper(p_code);
  delete from mission_guests where id = p_guest and code = upper(p_code);
end $$;

-- ── Game Master: mission slips ────────────────────────────────────────────
create or replace function mission_add_slips(
  p_code text, p_key text, p_bodies text[], p_coins int default 1, p_guest text default null
) returns void language plpgsql security definer set search_path = public as $$
declare b text;
begin
  perform _mission_host_ok(p_code, p_key);
  if p_guest is not null and p_guest <> '' and not exists
     (select 1 from mission_guests where id = p_guest and code = upper(p_code)) then
    raise exception 'Unknown guest';
  end if;
  foreach b in array p_bodies loop
    if trim(b) <> '' then
      insert into mission_slips (code, body, coins, guest_id)
      values (upper(p_code), left(trim(b), 500), greatest(coalesce(p_coins, 1), 0), nullif(p_guest, ''));
    end if;
  end loop;
end $$;

create or replace function mission_save_slip(
  p_code text, p_key text, p_id text, p_body text, p_coins int, p_guest text
) returns void language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  perform _mission_host_ok(p_code, p_key);
  if nullif(p_guest, '') is not null and not exists
     (select 1 from mission_guests where id = p_guest and code = upper(p_code)) then
    raise exception 'Unknown guest';
  end if;
  select guest_id into v_old from mission_slips where id = p_id and code = upper(p_code);
  if not found then raise exception 'Unknown mission'; end if;
  update mission_slips
     set body     = coalesce(nullif(left(trim(p_body), 500), ''), body),
         coins    = greatest(coalesce(p_coins, coins), 0),
         guest_id = nullif(p_guest, '')
   where id = p_id;
  -- handed to someone new → it's a fresh, sealed mission for them
  if v_old is distinct from nullif(p_guest, '') then
    perform _mission_reset_slip(p_id);
  end if;
end $$;

create or replace function mission_delete_slip(p_code text, p_key text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  delete from mission_slips where id = p_id and code = upper(p_code);
end $$;

-- Deal every unassigned mission, shuffled, to whoever has the fewest so far.
create or replace function mission_deal(p_code text, p_key text)
returns int language plpgsql security definer set search_path = public as $$
declare s record; gid text; n int := 0;
begin
  perform _mission_host_ok(p_code, p_key);
  for s in select id from mission_slips
            where code = upper(p_code) and guest_id is null order by random() loop
    select g.id into gid from mission_guests g
     where g.code = upper(p_code)
     order by (select count(*) from mission_slips x where x.guest_id = g.id), random()
     limit 1;
    exit when gid is null;
    update mission_slips set guest_id = gid where id = s.id;
    perform _mission_reset_slip(s.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Approve (coins!) or send back ("not yet"). Approve works from any state, so
-- the GM can also award a mission someone redeemed in person.
create or replace function mission_review(p_code text, p_key text, p_id text, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  if p_approve then
    update mission_slips set status = 'done', bounced = false, done_at = now()
     where id = p_id and code = upper(p_code) and guest_id is not null;
  else
    update mission_slips
       set bounced = (status = 'claimed'), status = 'open', done_at = null, claimed_at = null
     where id = p_id and code = upper(p_code);
  end if;
end $$;

-- ── Guest (secret agent) ──────────────────────────────────────────────────
create or replace function mission_guest_get(p_code text, p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g mission_games; me mission_guests; v_board jsonb := null; v_slips jsonb;
begin
  select * into g from mission_games where code = upper(p_code);
  select * into me from mission_guests where code = upper(p_code) and guest_key = p_key;
  if g.code is null or me.id is null then
    raise exception 'This secret link doesn''t work — ask the Game Master for a new one';
  end if;
  update mission_guests set last_seen = now() where id = me.id;

  if g.status = 'setup' then
    v_slips := '[]'::jsonb;
  else
    v_slips := coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'body', body, 'coins', coins, 'status', status,
        'bounced', bounced, 'opened', opened_at is not null, 'note', note
      ) order by created_at)
      from mission_slips where guest_id = me.id), '[]'::jsonb);
  end if;

  if g.show_board or g.status = 'ended' then
    v_board := coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'coins', x.coins, 'done', x.done)
                       order by x.coins desc, x.name)
      from (
        select gg.id, gg.name,
               gg.bonus + coalesce(sum(s.coins) filter (where s.status = 'done'), 0) as coins,
               count(s.id) filter (where s.status = 'done') as done
          from mission_guests gg
          left join mission_slips s on s.guest_id = gg.id
         where gg.code = g.code
         group by gg.id, gg.name, gg.bonus
      ) x), '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'game', jsonb_build_object('title', g.title, 'coin_name', g.coin_name,
                               'welcome', g.welcome, 'status', g.status),
    'me', jsonb_build_object(
      'id', me.id, 'name', me.name,
      'coins', me.bonus + coalesce((select sum(coins) from mission_slips
                                     where guest_id = me.id and status = 'done'), 0),
      'bonus', me.bonus,
      'total', (select count(*) from mission_slips where guest_id = me.id)),
    'slips', v_slips,
    'board', v_board
  );
end $$;

create or replace function mission_open(p_code text, p_key text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update mission_slips s set opened_at = coalesce(opened_at, now())
    from mission_guests g
   where s.id = p_id and s.guest_id = g.id
     and g.code = upper(p_code) and g.guest_key = p_key;
end $$;

create or replace function mission_claim(p_code text, p_key text, p_id text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from mission_games where code = upper(p_code) and status = 'live') then
    raise exception 'The game isn''t live right now';
  end if;
  update mission_slips s
     set status = 'claimed', claimed_at = now(), bounced = false,
         note = nullif(left(trim(coalesce(p_note, '')), 300), ''),
         opened_at = coalesce(opened_at, now())
    from mission_guests g
   where s.id = p_id and s.guest_id = g.id and s.status = 'open'
     and g.code = upper(p_code) and g.guest_key = p_key;
end $$;

-- Only the public functions are callable from the browser.
revoke all on function _mission_host_ok(text, text) from public, anon, authenticated;
revoke all on function _mission_reset_slip(text) from public, anon, authenticated;
grant execute on function
  mission_create(text, text, text, boolean),
  mission_host_get(text, text),
  mission_save_game(text, text, jsonb),
  mission_delete_game(text, text),
  mission_add_guests(text, text, text[]),
  mission_update_guest(text, text, text, text, int),
  mission_remove_guest(text, text, text),
  mission_add_slips(text, text, text[], int, text),
  mission_save_slip(text, text, text, text, int, text),
  mission_delete_slip(text, text, text),
  mission_deal(text, text),
  mission_review(text, text, text, boolean),
  mission_guest_get(text, text),
  mission_open(text, text, text),
  mission_claim(text, text, text, text)
to anon, authenticated;

notify pgrst, 'reload schema';
