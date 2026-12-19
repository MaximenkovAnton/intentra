// Screen and link test for the Intentra UX mock.
// Runs every catalog entry in headless Chrome, reads the in-page probe and
// checks the screen kind, heading, overlay, console errors, overflow, duplicate
// ids and accessible names. Also checks the light/dark token contrast pairs.
//
//   node tests/run.mjs            # all cases
//   node tests/run.mjs work       # only ids containing "work"
//
// CHROME=/path/to/chrome node tests/run.mjs

import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOCK, screens, states, stateSurfaces } from './screens.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const mockPath = resolve(here, '..', MOCK);
const catalogPath = resolve(here, '..', 'screens.html');
const reportPath = resolve(here, 'report.json');
const chrome = process.env.CHROME || '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const filter = process.argv[2] || '';
const CONCURRENCY = Number(process.env.CONCURRENCY || 4);
const BUDGET = process.env.BUDGET || '2500';

const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

function buildUrl(entry, frame, theme, extra = {}) {
  const url = new URL('file://' + mockPath);
  url.searchParams.set('frame', frame);
  url.searchParams.set('theme', theme);
  for (const [k, v] of Object.entries(entry.params || {})) url.searchParams.set(k, v);
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
  url.searchParams.set('probe', '1');
  url.searchParams.set('route', entry.route);
  return url.toString();
}

const flows = [
  { id: 'flow-start-draft', flow: 'start-draft', route: '/intents/i-draft', expect: { kind: 'intent', h1: 'Шаблоны интентов для команды', intent: { status: 'waiting', scopeConfirmed: false, questions: 1 } } },
  { id: 'flow-answer-scope', flow: 'answer-scope', route: '/intents/i-markdown', expect: { kind: 'intent', h1: 'Выгрузка интентов в Markdown', intent: { status: 'working', scopeConfirmed: true, projects: ['backend', 'api'], decisions: 3 } } },
  { id: 'flow-focus-trap', flow: 'focus-accept', route: '/intents/i-mobile', expect: { kind: 'intent', h1: 'Мобильная навигация: рельс и нижний бар', dialog: 'accept', focus: { insideLayer: true, tag: 'button' } } },
  { id: 'flow-skip-link', flow: 'skip-link', route: '/intents/i-mobile', expect: { kind: 'intent', h1: 'Мобильная навигация: рельс и нижний бар', focus: { id: 'main', tag: 'main', insideLayer: false } } },
  { id: 'flow-skip-public', flow: 'skip-link', route: '/', expect: { kind: 'landing', focus: { id: 'main', tag: 'div', insideLayer: false } } },
  { id: 'flow-focus-close', flow: 'focus-close', route: '/intents/i-mobile', expect: { kind: 'intent', h1: 'Мобильная навигация: рельс и нижний бар', dialog: null, focus: { action: 'open-accept', insideLayer: false } } }
];

const cases = [];
for (const entry of screens) {
  cases.push({
    id: entry.id,
    group: entry.group,
    label: entry.label,
    url: buildUrl(entry, entry.frame || 'desktop', entry.theme || 'dark', entry.extra),
    expect: entry.expect
  });
}
for (const entry of flows) {
  cases.push({
    id: entry.id,
    group: 'Потоки',
    label: entry.id,
    url: buildUrl(entry, 'desktop', 'dark', { flow: entry.flow }),
    expect: entry.expect
  });
}
for (const surface of stateSurfaces) {
  for (const state of states) {
    cases.push({
      id: `${surface.id}-state-${state}`,
      group: 'Состояния',
      label: `${surface.label} · ${state}`,
      url: buildUrl(surface, 'desktop', 'dark', { state }),
      expect: { kind: surface.kind, state, loading: state === 'loading' }
    });
  }
}

const selected = filter ? cases.filter(c => c.id.includes(filter)) : cases;

function runChrome(url) {
  return new Promise(resolvePromise => {
    execFile(chrome, [
      '--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--disable-dev-shm-usage', '--window-size=1500,1000',
      `--virtual-time-budget=${BUDGET}`, '--dump-dom', url
    ], { maxBuffer: 60 * 1024 * 1024, timeout: 45000 }, (error, stdout, stderr) => {
      resolvePromise({ error, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function extractProbe(stdout) {
  const match = stdout.match(/<pre id="probe"[^>]*>PROBE:([A-Za-z0-9+/=]+)<\/pre>/);
  if (!match) return null;
  return JSON.parse(Buffer.from(match[1], 'base64').toString('utf8'));
}

function check(entry, probe) {
  const issues = [];
  if (!probe) return ['probe missing: the page did not render or threw before the probe ran'];
  const expect = entry.expect || {};
  if (probe.errors?.length) issues.push(`console errors: ${probe.errors.join(' | ')}`);
  if (probe.kind !== expect.kind) issues.push(`kind ${probe.kind} != ${expect.kind}`);
  if (expect.h1) {
    const head = probe.h1?.[0] || '';
    if (!norm(head).includes(norm(expect.h1))) issues.push(`h1 "${head}" does not contain "${expect.h1}"`);
  }
  if (probe.h1Count > 1) issues.push(`${probe.h1Count} h1 elements`);
  if (expect.panel && probe.panel !== expect.panel) issues.push(`panel ${probe.panel} != ${expect.panel}`);
  if (expect.state && probe.surfaceState !== expect.state) issues.push(`surfaceState ${probe.surfaceState} != ${expect.state}`);
  if (expect.intent) {
    for (const [key, value] of Object.entries(expect.intent)) {
      const actual = probe.intent ? probe.intent[key] : undefined;
      const same = Array.isArray(value) ? JSON.stringify(actual) === JSON.stringify(value) : actual === value;
      if (!same) issues.push(`intent.${key}=${JSON.stringify(actual)} != ${JSON.stringify(value)}`);
    }
  }
  if (expect.focus) {
    for (const [key, value] of Object.entries(expect.focus)) {
      const actual = probe.focus ? probe.focus[key] : undefined;
      if (actual !== value) issues.push(`focus.${key}=${JSON.stringify(actual)} != ${JSON.stringify(value)}`);
    }
  }
  if (expect.overlay) {
    for (const [key, value] of Object.entries(expect.overlay)) {
      if (probe[key] !== value) issues.push(`overlay ${key}=${probe[key]} != ${value}`);
    }
  }
  if (probe.docOverflow > 1) issues.push(`document overflow ${probe.docOverflow}px`);
  if (probe.mainOverflow > 1) issues.push(`main overflow ${probe.mainOverflow}px`);
  if (probe.duplicateIds?.length) issues.push(`duplicate ids: ${probe.duplicateIds.join(',')}`);
  if (probe.unnamedCount) issues.push(`unnamed controls: ${probe.unnamedCount}`);
  return issues;
}

const contrastPairs = {
  dark: [
    ['text/bg', 'text', 'bg', 4.5], ['text/surface', 'text', 'surface', 4.5],
    ['muted/bg', 'text-muted', 'bg', 4.5], ['muted/surface', 'text-muted', 'surface', 4.5],
    ['faint/bg', 'text-faint', 'bg', 4.5], ['faint/surface', 'text-faint', 'surface', 4.5],
    ['accent/bg', 'accent', 'bg', 3], ['accent/surface', 'accent', 'surface', 3],
    ['accent-ink/accent', 'accent-ink', 'accent', 4.5],
    ['accent-strong/bg', 'accent-strong', 'bg', 4.5], ['accent-strong/surface', 'accent-strong', 'surface', 4.5],
    ['info/surface', 'info', 'surface', 4.5], ['memory/surface', 'memory', 'surface', 4.5],
    ['warning/surface', 'warning', 'surface', 4.5], ['danger/surface', 'danger', 'surface', 4.5],
    ['success/surface', 'success', 'surface', 4.5], ['focus/bg', 'focus', 'bg', 3]
  ],
  light: [
    ['text/bg', 'text', 'bg', 4.5], ['text/surface', 'text', 'surface', 4.5],
    ['muted/bg', 'text-muted', 'bg', 4.5], ['muted/surface', 'text-muted', 'surface', 4.5],
    ['faint/bg', 'text-faint', 'bg', 4.5], ['faint/surface', 'text-faint', 'surface', 4.5],
    ['accent/bg', 'accent', 'bg', 3], ['accent/surface', 'accent', 'surface', 3],
    ['accent/on-muted', 'accent', 'surface-muted', 3],
    ['accent-strong/bg', 'accent-strong', 'bg', 4.5], ['accent-strong/surface', 'accent-strong', 'surface', 4.5],
    ['accent-strong/on-muted', 'accent-strong', 'surface-muted', 4.5],
    ['surface/accent-strong', 'surface', 'accent-strong', 4.5],
    ['info/surface', 'info', 'surface', 4.5], ['memory/surface', 'memory', 'surface', 4.5],
    ['warning/surface', 'warning', 'surface', 4.5], ['danger/surface', 'danger', 'surface', 4.5],
    ['success/surface', 'success', 'surface', 4.5], ['focus/bg', 'focus', 'bg', 3],
    ['border-strong/surface', 'border-strong', 'surface', 3]
  ]
};

function parseTokens(html) {
  const out = {};
  for (const theme of ['dark', 'light']) {
    const block = html.match(new RegExp(`html\\[data-theme="${theme}"\\]\\{([\\s\\S]*?)\\n\\}`));
    if (!block) continue;
    for (const m of block[1].matchAll(/--([\w-]+):\s*([^;]+);/g)) out[`${theme}:${m[1]}`] = m[2].trim();
  }
  return out;
}

function parseColor(value) {
  const v = value.trim();
  const hex = v.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (h.length === 4) h = h.split('').map(c => c + c).join('');
    if (h.length === 8 && h.slice(6) !== 'ff') return null;
    h = h.slice(0, 6);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = v.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = rgb[1].split(',').map(x => parseFloat(x.trim()));
    if (parts.length === 4 && parts[3] < 1) return null;
    return parts.slice(0, 3);
  }
  return null;
}

function luminance([r, g, b]) {
  const channel = c => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

function checkContrast() {
  const html = readFileSync(mockPath, 'utf8');
  const tokens = parseTokens(html);
  const rows = [];
  const failures = [];
  for (const [theme, pairs] of Object.entries(contrastPairs)) {
    for (const [name, fgToken, bgToken, min] of pairs) {
      const fg = parseColor(tokens[`${theme}:${fgToken}`] || '');
      const bg = parseColor(tokens[`${theme}:${bgToken}`] || '');
      if (!fg || !bg) {
        rows.push({ theme, name, ratio: null, min, pass: false, note: 'token missing or alpha' });
        failures.push(`${theme} ${name}: token ${!fg ? fgToken : bgToken} missing or transparent`);
        continue;
      }
      const value = Math.round(ratio(fg, bg) * 100) / 100;
      const pass = value >= min;
      rows.push({ theme, name, ratio: value, min, pass });
      if (!pass) failures.push(`${theme} ${name}: ${value} < ${min}`);
    }
  }
  return { rows, failures };
}

function checkCatalog() {
  const failures = [];
  if (!existsSync(catalogPath)) return { failures: ['screens.html missing'], links: 0 };
  const html = readFileSync(catalogPath, 'utf8');
  const links = (html.match(/class="go"/g) || []).length;
  const expected = screens.length * 4 + stateSurfaces.length * states.length;
  if (links !== expected) failures.push(`catalog links ${links} != ${expected}`);
  return { failures, links, expected };
}

async function pool(items, worker, limit) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

const started = Date.now();
console.log(`cases: ${selected.length} of ${cases.length} · concurrency ${CONCURRENCY} · chrome ${chrome}`);
let done = 0;
const results = await pool(selected, async entry => {
  const { error, stdout, stderr } = await runChrome(entry.url);
  let probe = null;
  try { probe = extractProbe(stdout); } catch (e) { probe = null; }
  const issues = check(entry, probe);
  if (!probe && error) issues.push(`chrome: ${String(error.message).slice(0, 160)} ${stderr.slice(-200)}`);
  done++;
  if (done % 20 === 0) process.stdout.write(`  ${done}/${selected.length}\n`);
  return { id: entry.id, group: entry.group, label: entry.label, url: entry.url, issues, probe };
}, CONCURRENCY);

const failed = results.filter(r => r.issues.length);
const warnings = results.filter(r => r.probe && r.probe.smallCount > 0);
const contrast = checkContrast();
const catalog = checkCatalog();

const report = {
  generatedAt: new Date().toISOString(),
  mock: MOCK,
  chrome,
  totals: { cases: results.length, passed: results.length - failed.length, failed: failed.length, warnings: warnings.length },
  contrast,
  catalog,
  failures: failed.map(r => ({ id: r.id, label: r.label, issues: r.issues, url: r.url, probe: r.probe })),
  warnings: warnings.map(r => ({ id: r.id, smallCount: r.probe.smallCount, samples: r.probe.small })),
  cases: results.map(r => ({ id: r.id, label: r.label, ok: !r.issues.length, kind: r.probe?.kind, h1: r.probe?.h1?.[0], smallCount: r.probe?.smallCount }))
};
writeFileSync(reportPath, JSON.stringify(report, null, 2));

console.log(`\nscreens: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed`);
if (failed.length) {
  console.log('\nFAILURES');
  for (const f of failed.slice(0, 30)) {
    console.log(`\n- ${f.id} (${f.label})`);
    for (const issue of f.issues.slice(0, 8)) console.log(`    ${issue}`);
  }
}
if (warnings.length) {
  const top = [...warnings].sort((a, b) => b.probe.smallCount - a.probe.smallCount).slice(0, 8);
  console.log(`\nsmall-target warnings: ${warnings.length} cases (see report.json)`);
  for (const w of top) console.log(`  ${w.id}: ${w.probe.smallCount} (${(w.probe.small || []).slice(0, 3).map(s => `${s.tag}:${s.name}:${s.w}x${s.h}`).join('; ')})`);
}
console.log(`\ncontrast: ${contrast.rows.filter(r => r.pass).length}/${contrast.rows.length} pairs pass`);
for (const f of contrast.failures) console.log(`  FAIL ${f}`);
console.log(`catalog: ${catalog.links}/${catalog.expected ?? '?'} links${catalog.failures.length ? ' · ' + catalog.failures.join('; ') : ''}`);
console.log(`\nreport: ${reportPath} · ${((Date.now() - started) / 1000).toFixed(1)}s`);

process.exit(failed.length || contrast.failures.length || catalog.failures.length ? 1 : 0);
