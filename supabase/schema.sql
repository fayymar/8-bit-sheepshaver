-- СТРИГАЛЬ: конфиг экономики в Supabase. Сгенерировано tools/supabase-sql.js — правьте генератор, а не этот файл.
-- Только чтение для игры (anon). Изменения — в Table Editor; игра берёт их при следующем запуске.

create table if not exists public.upgrades (
  id text primary key,
  name text not null,
  shop_group text not null,
  sort int not null,
  effect text not null
);
comment on table public.upgrades is 'Улучшения магазина. id и число уровней задаёт код игры; name/shop_group/effect — подписи для таблицы, в игре не используются.';

create table if not exists public.upgrade_levels (
  upgrade_id text not null references public.upgrades(id) on delete cascade,
  level int not null check (level >= 0),
  value numeric not null,
  cost_next bigint check (cost_next > 0),
  gate_tonnes numeric check (gate_tonnes >= 0),
  primary key (upgrade_id, level)
);
comment on table public.upgrade_levels is 'Уровни улучшений: value — эффект на уровне, cost_next — цена перехода на следующий уровень (пусто на максимуме), gate_tonnes — сколько тонн нужно сдать (только «Вес шерсти»). Не добавляйте и не удаляйте строки: игра отклонит конфиг.';

create table if not exists public.econ_constants (
  key text primary key,
  value numeric not null,
  note text
);
comment on table public.econ_constants is 'Константы экономики. Игра проверяет допустимый диапазон (см. note); значение вне него — конфиг отклоняется целиком.';

alter table public.upgrades enable row level security;
alter table public.upgrade_levels enable row level security;
alter table public.econ_constants enable row level security;
drop policy if exists "read config" on public.upgrades;
drop policy if exists "read config" on public.upgrade_levels;
drop policy if exists "read config" on public.econ_constants;
create policy "read config" on public.upgrades for select to anon, authenticated using (true);
create policy "read config" on public.upgrade_levels for select to anon, authenticated using (true);
create policy "read config" on public.econ_constants for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.upgrades, public.upgrade_levels, public.econ_constants from anon, authenticated;

-- Снимок одним запросом: POST /rest/v1/rpc/game_config → { schema, hash, upg: { id: { cost, value, gate? } }, const }
create or replace function public.game_config() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with u as (
    select up.id, up.sort,
      coalesce((select jsonb_agg(l.cost_next order by l.level) filter (where l.cost_next is not null) from public.upgrade_levels l where l.upgrade_id = up.id), '[]'::jsonb) as cost,
      coalesce((select jsonb_agg(l.value order by l.level) from public.upgrade_levels l where l.upgrade_id = up.id), '[]'::jsonb) as value,
      (select jsonb_agg(l.gate_tonnes order by l.level) filter (where l.gate_tonnes is not null) from public.upgrade_levels l where l.upgrade_id = up.id) as gate
    from public.upgrades up
  ), body as (
    select jsonb_build_object(
      'upg', coalesce((select jsonb_object_agg(id, jsonb_strip_nulls(jsonb_build_object('cost', cost, 'value', value, 'gate', gate))) from u), '{}'::jsonb),
      'const', coalesce((select jsonb_object_agg(key, value) from public.econ_constants), '{}'::jsonb)) as b
  )
  select b || jsonb_build_object('schema', 1, 'hash', md5(b::text)) from body;
$$;
revoke all on function public.game_config() from public;
grant execute on function public.game_config() to anon, authenticated;
