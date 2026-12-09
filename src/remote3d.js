/* ============================================================
   Удалённый конфиг экономики (Supabase, только чтение). Подробно: docs/supabase.md.
   Порядок при запуске:
     1) встроенные числа (src/econ3d.js) — всегда есть, игра работает без сети;
     2) сразу поверх — последний удачный снимок из localStorage (кэш), если он проходит проверку;
     3) в фоне — свежий снимок из Supabase (RPC game_config). Если игрок ещё в меню, он применяется сразу;
        если игра уже идёт, снимок только кладётся в кэш и действует со следующего запуска
        (цены не меняются у игрока под руками).
   Любой снимок проходит ECON.validateConfig целиком: битый или чужой формат отклоняется, числа остаются прежними.
   ?cfg=off — только встроенные числа; ?cfg=on — загрузка и в автотестах (navigator.webdriver), где она по умолчанию выключена.
   Ключ ниже — публикуемый (publishable): он открыт по замыслу, права у него только на чтение конфига (RLS).
   ============================================================ */
const REMOTE = (() => {
  const URL_ = 'https://khwymxhnuntlhhancrur.supabase.co';
  const KEY = 'sb_publishable_1knsFm-9SS-KMj2yTW1vaQ_jFRRxWmj';
  const CACHE = 'strigal_3d_v3_cfg';
  const TIMEOUT = 4000;
  const st = { src: 'embedded', hash: null, err: null, pending: false, later: false, at: null };
  let q = null; try { q = new URLSearchParams(location.search).get('cfg'); } catch (e) {}
  const enabled = q === 'on' || (q !== 'off' && !(typeof navigator !== 'undefined' && navigator.webdriver));
  function use(c, src, at) {
    const err = ECON.applyConfig(c); if (err) return err;
    st.src = src; st.hash = c.hash || null; st.at = at || Date.now(); st.later = false; return null;
  }
  if (enabled) {
    try {
      const j = JSON.parse(localStorage.getItem(CACHE));
      if (j && j.cfg) { const e = use(j.cfg, 'cache', j.at); if (e) { st.err = 'кэш отклонён: ' + e; localStorage.removeItem(CACHE); } }
    } catch (e) {}
  }
  // canApply() — можно ли менять числа прямо сейчас (игра передаёт () => мир ещё не создан)
  function start(canApply) {
    if (!enabled || typeof fetch !== 'function') return Promise.resolve(false);
    st.pending = true;
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ac) ac.abort(); }, TIMEOUT);
    return fetch(URL_ + '/rest/v1/rpc/game_config', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}', cache: 'no-store', signal: ac ? ac.signal : undefined })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(c => {
        const err = ECON.validateConfig(c); if (err) throw new Error('снимок отклонён: ' + err);
        const at = Date.now();
        try { localStorage.setItem(CACHE, JSON.stringify({ at, cfg: c })); } catch (e) {}
        st.err = null;
        if (st.hash && c.hash === st.hash) { st.src = 'supabase'; st.at = at; return true; }   // те же числа, что уже действуют
        if (canApply && canApply()) use(c, 'supabase', at); else st.later = true;
        return true;
      })
      .catch(e => { st.err = e && e.name === 'AbortError' ? 'нет ответа за ' + TIMEOUT / 1000 + ' с' : String((e && e.message) || e); return false; })
      .finally(() => { clearTimeout(timer); st.pending = false; });
  }
  const NAMES = { embedded: 'ВСТРОЕННЫЕ', cache: 'КЭШ SUPABASE', supabase: 'SUPABASE' };
  // строка для меню разработчика
  function describe() {
    let s = 'ЭКОНОМИКА: ' + NAMES[st.src] + (st.hash ? ' · ' + st.hash.slice(0, 8) : '');
    if (!enabled) s += ' · ЗАГРУЗКА ВЫКЛ.';
    else if (st.pending) s += ' · ЗАГРУЗКА…';
    if (st.later) s += ' · НОВЫЕ ЧИСЛА СО СЛЕДУЮЩЕГО ЗАПУСКА';
    if (st.err) s += ' · ОШИБКА: ' + st.err;
    return s;
  }
  return { st, enabled, start, describe, CACHE };
})();
