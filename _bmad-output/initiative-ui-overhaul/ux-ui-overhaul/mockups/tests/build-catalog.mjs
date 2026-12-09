// Generates mockups/screens.html from tests/screens.mjs.
// The catalog is plain HTML: every entry is a direct query link into the mock,
// so it works in any viewer that can open the mock itself.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOCK, screens, states, stateSurfaces } from './screens.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '..', 'screens.html');

const esc = value => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

function href(entry, frame = 'desktop', theme = 'dark', extra = {}) {
  const q = new URLSearchParams();
  q.set('frame', frame);
  q.set('theme', theme);
  for (const [k, v] of Object.entries(entry.params || {})) q.set(k, v);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  q.set('route', entry.route);
  return `${MOCK}?${q.toString()}`;
}

function links(entry) {
  const variants = [
    ['1440', href(entry)],
    ['1024', href(entry, 'tablet')],
    ['390', href(entry, 'phone')],
    ['светлая', href(entry, 'desktop', 'light')]
  ];
  return variants.map(([label, url]) => `<a class="go" href="${esc(url)}" title="${esc(entry.route)}">${label}</a>`).join('');
}

const groupOrder = [...new Set(screens.map(s => s.group))];
const groups = groupOrder.map(group => {
  const rows = screens.filter(s => s.group === group).map(entry => `
      <tr>
        <td><span class="name">${esc(entry.label)}</span><code>${esc(entry.route)}</code></td>
        <td class="links">${links(entry)}</td>
      </tr>`).join('');
  return `
    <section id="${esc(group.replaceAll(' ', '-'))}">
      <h2>${esc(group)}<span class="count">${screens.filter(s => s.group === group).length}</span></h2>
      <table>
        <thead><tr><th>Экран</th><th>Открыть</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
}).join('');

const matrix = `
    <section id="Состояния">
      <h2>Состояния экранов<span class="count">${stateSurfaces.length * states.length}</span></h2>
      <p class="note">Каждая поверхность в семи состояниях: загрузка, пусто, ошибка, офлайн, устаревшие данные, только чтение, успех.</p>
      <table>
        <thead><tr><th>Экран</th>${states.map(s => `<th>${esc({
          loading: 'Загрузка', empty: 'Пусто', error: 'Ошибка', offline: 'Офлайн',
          stale: 'Устарело', readonly: 'Только чтение', success: 'Успех'
        }[s])}</th>`).join('')}</tr></thead>
        <tbody>${stateSurfaces.map(surface => `
          <tr>
            <td><span class="name">${esc(surface.label)}</span><code>${esc(surface.route)}</code></td>
            ${states.map(state => `<td class="links"><a class="go" href="${esc(href(surface, 'desktop', 'dark', { state }))}">${esc(state)}</a></td>`).join('')}
          </tr>`).join('')}
        </tbody>
      </table>
    </section>`;

const nav = [...groupOrder, 'Состояния'].map(g => `<a href="#${esc(g.replaceAll(' ', '-'))}">${esc(g)}</a>`).join('');

const totalScreens = screens.length;
const totalStates = stateSurfaces.length * states.length;

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>Intentra UX · все экраны макета</title>
<style>
  :root{ --bg:#0B0E12; --surface:#121821; --line:#24303D; --text:#E8EEF5; --muted:#A6B3C2; --faint:#7C8B9C; --accent:#4FF0C2; }
  *{ box-sizing:border-box; }
  html{ background:var(--bg); }
  body{ margin:0; color:var(--text); background:var(--bg); font:15px/1.5 "Inter","Segoe UI",system-ui,sans-serif; }
  header{ position:sticky; top:0; z-index:10; padding:18px 24px 12px; background:rgba(11,14,18,.94); border-bottom:1px solid var(--line); backdrop-filter:blur(8px); }
  h1{ margin:0 0 4px; font-size:22px; letter-spacing:-.01em; }
  .lead{ margin:0; color:var(--muted); font-size:13px; max-width:900px; }
  nav{ display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; }
  nav a{ padding:5px 9px; border:1px solid var(--line); border-radius:999px; color:var(--muted); font-size:12px; text-decoration:none; }
  nav a:hover{ color:var(--accent); border-color:#3A4B5C; }
  main{ max-width:1120px; margin:0 auto; padding:8px 24px 64px; }
  section{ margin-top:34px; }
  h2{ display:flex; align-items:center; gap:10px; margin:0 0 10px; font-size:16px; }
  .count{ padding:0 7px; border-radius:999px; background:var(--surface); border:1px solid var(--line); color:var(--faint); font:600 11px/18px ui-monospace,monospace; }
  table{ width:100%; border-collapse:collapse; background:var(--surface); border:1px solid var(--line); border-radius:12px; overflow:hidden; }
  th{ text-align:left; padding:8px 12px; color:var(--faint); font:600 10px/1.2 ui-monospace,monospace; letter-spacing:.06em; text-transform:uppercase; border-bottom:1px solid var(--line); }
  td{ padding:9px 12px; border-top:1px solid #1A2430; vertical-align:middle; }
  tr:first-child td{ border-top:0; }
  .name{ display:block; font-weight:500; }
  code{ display:block; margin-top:2px; color:var(--faint); font:11px/1.4 ui-monospace,monospace; }
  td.links{ white-space:nowrap; text-align:right; }
  .go{ display:inline-block; margin-left:4px; padding:4px 9px; border:1px solid var(--line); border-radius:7px; color:var(--muted); font-size:12px; text-decoration:none; }
  .go:hover{ color:#04120E; background:var(--accent); border-color:var(--accent); }
  .note{ margin:0 0 10px; color:var(--faint); font-size:12px; }
  footer{ max-width:1120px; margin:0 auto; padding:24px; color:var(--faint); font-size:12px; }
  footer a{ color:var(--accent); }
  @media (max-width:720px){
    header{ position:static; }
    main{ padding:8px 12px 48px; }
    th:nth-child(2), td.links{ text-align:left; }
    td.links{ white-space:normal; }
  }
</style>
</head>
<body>
<header>
  <h1>Intentra UX · все экраны</h1>
  <p class="lead">${totalScreens} экранов и ${totalStates} состояний. Каждая ссылка открывает макет на нужном экране в этой же вкладке; «Назад» возвращает каталог. Макет: <a href="${esc(MOCK)}" style="color:var(--accent)">${esc(MOCK)}</a>.</p>
  <nav>${nav}</nav>
</header>
<main>
${groups}
${matrix}
</main>
<footer>
  Скриншоты: <a href="../.working/shots/round2/index.pdf">PDF-альбом (239 снимков)</a>. Контракт: <a href="../EXPERIENCE.md">EXPERIENCE.md</a> и <a href="../DESIGN.md">DESIGN.md</a>.
</footer>
</body>
</html>
`;

writeFileSync(out, html, 'utf8');
console.log(`screens.html: ${totalScreens} screens, ${totalStates} states, ${groupOrder.length} groups -> ${out}`);
