-- ============================================================================
-- Secret Missions, part 3: per-game look ("Make it yours").
--
-- A small JSON blob of colors / emojis / fonts / wording the Game Master picks
-- in Settings. Guests get it with their page so everyone sees the same look.
-- "Play again" copies it. Run AFTER supabase-migration-missions-2.sql.
-- ============================================================================

alter table mission_games add column if not exists theme jsonb not null default '{}'::jsonb;

create or replace function mission_save_game(p_code text, p_key text, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _mission_host_ok(p_code, p_key);
  if p_patch ? 'theme' and length(p_patch->>'theme') > 4000 then
    raise exception 'Theme is too large';
  end if;
  update mission_games set
    title      = coalesce(nullif(trim(p_patch->>'title'), ''), title),
    coin_name  = coalesce(nullif(trim(p_patch->>'coin_name'), ''), coin_name),
    welcome    = coalesce(p_patch->>'welcome', welcome),
    show_board = coalesce((p_patch->>'show_board')::boolean, show_board),
    theme      = case when jsonb_typeof(p_patch->'theme') = 'object' then p_patch->'theme' else theme end,
    ends_at    = case when p_patch ? 'ends_at'
                      then nullif(p_patch->>'ends_at', '')::timestamptz else ends_at end,
    status     = case when p_patch->>'status' in ('setup','live','ended')
                      then p_patch->>'status' else status end
  where code = upper(p_code);
  update mission_games set ends_at = null
   where code = upper(p_code) and status = 'live' and ends_at is not null and ends_at <= now();
end $$;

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
       set coin_name = o.coin_name, welcome = o.welcome, show_board = o.show_board, theme = o.theme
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

-- Guests receive the theme alongside the game's title/status.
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
    'game', jsonb_build_object('title', g.title, 'coin_name', g.coin_name, 'welcome', g.welcome,
                               'status', g.status, 'ends_at', g.ends_at, 'theme', g.theme),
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

grant execute on function
  mission_save_game(text, text, jsonb),
  mission_create(text, text, text, boolean),
  mission_guest_get(text, text)
to anon, authenticated;

notify pgrst, 'reload schema';
