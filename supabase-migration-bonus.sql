-- Bonus questions: an answer can be worth more than 1 point.
-- Players save `points` with each answer (1 normally, 2/3/5 on a bonus
-- question); round_state() now totals points instead of counting answers.
-- Safe to run more than once. Existing answers default to 1, so every score
-- stays exactly what it was. Until this runs, the app still works and saves
-- answers without `points` (bonus questions simply count as 1).

alter table answers add column if not exists points integer not null default 1;

create or replace function round_state(gid text, qidx integer)
returns table (player_name text, total integer, round_answer text)
language sql
stable
as $$
  select p.player_name,
         coalesce((select sum(a.points)::integer from answers a
                   where a.game_id = gid and a.player_name = p.player_name and a.correct), 0),
         (select a2.answer from answers a2
          where a2.game_id = gid and a2.player_name = p.player_name and a2.question_idx = qidx)
  from game_players p
  where p.game_id = gid
  order by 2 desc, 1 asc;
$$;
