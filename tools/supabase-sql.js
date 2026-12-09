// Генерирует SQL для Supabase из встроенной экономики (src/econ3d.js) — единственного источника чисел в коде.
//   node tools/supabase-sql.js          → supabase/schema.sql (таблицы, доступ, функция снимка) и supabase/seed.sql (данные)
// База открыта только на чтение (RLS: select для anon); правки — в Table Editor панели Supabase.
// Структура (набор улучшений, число уровней) задаётся кодом: в базе меняются только числа (см. docs/supabase.md).
const fs = require('fs'), path = require('path');
const E = require('../src/econ3d.js');
const ROOT = path.join(__dirname, '..');
const cfgSrc = fs.readFileSync(path.join(ROOT, 'src/config3d.js'), 'utf8');
const NAMES = {}; for (const m of cfgSrc.matchAll(/mk\('(\w+)', '([^']+)'/g)) NAMES[m[1]] = m[2];
const GROUPS = {}; for (const m of cfgSrc.matchAll(/\{ id: '(\w+)',\s*n: '([^']+)',\s*items: \[([^\]]*)\]/g)) for (const it of m[3].matchAll(/'(\w+)'/g)) GROUPS[it[1]] = m[2];
const EFFECT = { tool: 'ориентир времени стрижки, с', width: 'множитель ширины захвата', blades: 'множитель скорости лезвий', rhythm: 'максимум серии ×',
  weight: 'кг шерсти с обычной овцы', price: 'монет с обычной овцы', bag: 'вместимость мешка, ед. объёма', transport: 'множитель скорости ходьбы',
  leash: 'овец на поводке', pasture: 'секунд отрастания шерсти', pen: 'мест в загоне', conveyor: 'секунд между подачами (0 — нет конвейера)',
  tables: 'столов стрижки', tableModel: 'модель стола (индекс)', dog: 'пёс есть (1) или нет (0)', dogTrain: 'секунд между подачами псом (0 — не подаёт)',
  sniff: 'итоговый шанс золотой овцы', treats: 'надбавка к монетам при счастье пса', helpers: 'число подмастерьев', logistics: 'уровень доставки', auto: 'автоферма есть (1) или нет (0)' };
const CONST_NOTE = { gold_mult: 'золотая шерсть: множитель массы и денег (1…100)', gold_max: 'потолок шанса золотой овцы (0…1)',
  sheep_price_base: 'цена первой купленной овцы', sheep_price_growth: 'рост цены каждой следующей овцы (1…10)', clean_bonus: 'бонус за чистую стрижку, ден. единиц' };
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
for (const id of E.IDS) if (!NAMES[id] || !GROUPS[id] || !EFFECT[id]) throw new Error('нет подписи для ' + id);

const schema = `-- СТРИГАЛЬ: конфиг экономики в Supabase. Сгенерировано tools/supabase-sql.js — правьте генератор, а не этот файл.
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
  select b || jsonb_build_object('schema', ${E.CONFIG_SCHEMA}, 'hash', md5(b::text)) from body;
$$;
revoke all on function public.game_config() from public;
grant execute on function public.game_config() to anon, authenticated;
`;

const rows = [], lv = [];
E.IDS.forEach((id, i) => {
  const u = E.UPG[id];
  rows.push(`(${q(id)}, ${q(NAMES[id])}, ${q(GROUPS[id])}, ${i + 1}, ${q(EFFECT[id])})`);
  u.value.forEach((v, l) => lv.push(`(${q(id)}, ${l}, ${v}, ${u.cost[l] != null ? u.cost[l] : 'null'}, ${u.gate ? u.gate[l] : 'null'})`));
});
const seed = `-- СТРИГАЛЬ: наполнение конфига встроенными числами игры. Сгенерировано tools/supabase-sql.js.
-- Повторный запуск перезаписывает значения в базе встроенными (сброс правок к коду).
insert into public.upgrades (id, name, shop_group, sort, effect) values
${rows.join(',\n')}
on conflict (id) do update set name = excluded.name, shop_group = excluded.shop_group, sort = excluded.sort, effect = excluded.effect;

insert into public.upgrade_levels (upgrade_id, level, value, cost_next, gate_tonnes) values
${lv.join(',\n')}
on conflict (upgrade_id, level) do update set value = excluded.value, cost_next = excluded.cost_next, gate_tonnes = excluded.gate_tonnes;
-- уровни и улучшения, которых больше нет в коде (число уровней изменилось), удаляются: иначе игра отклонит снимок
delete from public.upgrade_levels l where (l.upgrade_id, l.level) not in (values
${E.IDS.map(id => E.UPG[id].value.map((v, l) => `(${q(id)}, ${l})`).join(', ')).join(',\n')});
delete from public.upgrades where id not in (${E.IDS.map(q).join(', ')});
delete from public.econ_constants where key not in (${Object.keys(E.K).map(q).join(', ')});

insert into public.econ_constants (key, value, note) values
${Object.keys(E.K).map(k => `(${q(k)}, ${E.K[k]}, ${q(CONST_NOTE[k])})`).join(',\n')}
on conflict (key) do update set value = excluded.value, note = excluded.note;
`;
fs.writeFileSync(path.join(ROOT, 'supabase/schema.sql'), schema);
fs.writeFileSync(path.join(ROOT, 'supabase/seed.sql'), seed);
console.log(`schema.sql, seed.sql: ${E.IDS.length} улучшений, ${lv.length} уровней, ${Object.keys(E.K).length} констант`);
