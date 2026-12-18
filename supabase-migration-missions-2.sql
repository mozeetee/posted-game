-- ============================================================================
-- Secret Missions, part 2: a scheduled end time.
--
-- The Game Master can set when the game ends (e.g. Sunday 7pm). Once that time
-- passes the game flips to 'ended' on its own: guests can't turn in missions any
-- more and everyone sees the final standings. Ending on the spot still works
-- with the End button. Run AFTER supabase-migration-missions.sql.
-- ============================================================================

alter table mission_games add column if not exists ends_at timestamptz;

-- Flip a live game to ended once its end time has passed.
create or replace function _mission_auto_end(p_code text)
returns void language sql security definer set search_path = public as $$
  update mission_games set status = 'ended'
   where code = upper(p_code) and status = 'live'
     and ends_at is not null and ends_at <= now();
$$;
revoke all on function _mission_auto_end(text) from public, anon, authenticated;

create or replace function mission_host_get(p_code text, p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  perform _mission_auto_end(p_code);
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

-- ends_at: send an ISO time to set it, '' or null to clear it, leave the key
-- out to keep it. Reopening a game whose end time already passed clears it
-- (otherwise it would instantly end again).
create or replace function mission_save_game(p_code text, p_key text, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  update mission_games set
    title      = coalesce(nullif(trim(p_patch->>'title'), ''), title),
    coin_name  = coalesce(nullif(trim(p_patch->>'coin_name'), ''), coin_name),
    welcome    = coalesce(p_patch->>'welcome', welcome),
    show_board = coalesce((p_patch->>'show_board')::boolean, show_board),
    ends_at    = case when p_patch ? 'ends_at'
                      then nullif(p_patch->>'ends_at', '')::timestamptz else ends_at end,
    status     = case when p_patch->>'status' in ('setup','live','ended')
                      then p_patch->>'status' else status end
  where code = upper(p_code);
  update mission_games set ends_at = null
   where code = upper(p_code) and status = 'live' and ends_at is not null and ends_at <= now();
end $$;

create or replace function mission_guest_get(p_code text, p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g mission_games; me mission_guests; v_board jsonb := null; v_slips jsonb;
begin
  perform _mission_auto_end(p_code);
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
                               'welcome', g.welcome, 'status', g.status, 'ends_at', g.ends_at),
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

create or replace function mission_claim(p_code text, p_key text, p_id text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_auto_end(p_code);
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

grant execute on function
  mission_host_get(text, text),
  mission_save_game(text, text, jsonb),
  mission_guest_get(text, text),
  mission_claim(text, text, text, text)
to anon, authenticated;

notify pgrst, 'reload schema';
