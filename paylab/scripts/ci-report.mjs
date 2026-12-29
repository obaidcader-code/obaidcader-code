// Builds a Markdown job summary and an SVG results card from the unit (JUnit) and Playwright (JSON) reports.
// Usage: node scripts/ci-report.mjs [--svg path/to/card.svg]
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const CATEGORIES = [
  { key: 'unit', label: 'Unit', color: '#22d3ee' },
  { key: 'api', label: 'API', color: '#a78bfa' },
  { key: 'e2e', label: 'UI · desktop + mobile', color: '#f472b6' },
  { key: 'a11y', label: 'Accessibility', color: '#34d399' },
  { key: 'visual', label: 'Visual', color: '#fbbf24' },
];

const counts = Object.fromEntries(CATEGORIES.map(({ key }) => [key, { passed: 0, failed: 0, flaky: 0, skipped: 0 }]));
const failures = [];
let durationMs = 0;

if (existsSync('results/unit.xml')) {
  const xml = readFileSync('results/unit.xml', 'utf8');
  for (const [, body] of xml.matchAll(/<testcase\b[^>]*?(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    if (body?.includes('<failure')) counts.unit.failed++;
    else if (body?.includes('<skipped')) counts.unit.skipped++;
    else counts.unit.passed++;
  }
  for (const [, time] of xml.matchAll(/<testsuite\b[^>]*\btime="([\d.]+)"/g)) durationMs += Number(time) * 1000;
}

if (existsSync('results/playwright.json')) {
  const report = JSON.parse(readFileSync('results/playwright.json', 'utf8'));
  durationMs += report.stats?.duration ?? 0;
  const walk = (suite, titles = []) => {
    for (const child of suite.suites ?? []) walk(child, child.title ? [...titles, child.title] : titles);
    for (const spec of suite.specs ?? []) {
      const key = spec.file.split('/')[0];
      if (!counts[key]) continue;
      for (const test of spec.tests) {
        if (test.status === 'expected') counts[key].passed++;
        else if (test.status === 'flaky') counts[key].flaky++;
        else if (test.status === 'skipped') counts[key].skipped++;
        else {
          counts[key].failed++;
          failures.push(`[${test.projectName}] ${[...titles.slice(1), spec.title].join(' › ')}`);
        }
      }
    }
  };
  for (const suite of report.suites ?? []) walk(suite, [suite.title]);
}

const total = (field) => CATEGORIES.reduce((sum, { key }) => sum + counts[key][field], 0);
const passed = total('passed') + total('flaky');
const failed = total('failed');
const ran = passed + failed;
const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const seconds = Math.round(durationMs / 1000);

const markdown = [
  `## ${failed ? '❌' : '✅'} PayLab: ${passed}/${ran} tests passed`,
  '',
  '| Suite | Passed | Failed | Flaky | Skipped |',
  '|---|---:|---:|---:|---:|',
  ...CATEGORIES.map(({ key, label }) => {
    const c = counts[key];
    return `| ${label} | ${c.passed + c.flaky} | ${c.failed} | ${c.flaky} | ${c.skipped} |`;
  }),
  '',
  `Total run time: ${seconds}s`,
  ...(failures.length ? ['', '### Failures', '', ...failures.map((f) => `- ${f}`)] : []),
  '',
].join('\n');

if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
else console.log(markdown);

const svgIndex = process.argv.indexOf('--svg');
if (svgIndex !== -1 && ran > 0) {
  const statusColor = failed ? '#f87171' : '#34d399';
  const statusText = failed ? `${failed} failing` : 'All passing';
  const tileWidth = 156;
  const tiles = CATEGORIES.map(({ key, label, color }, i) => {
    const c = counts[key];
    const x = 30 + i * (tileWidth + 12);
    const delay = (0.1 + i * 0.2).toFixed(2);
    const failedLine = c.failed
      ? `<text x="${x + tileWidth / 2}" y="170" text-anchor="middle" class="fail">${c.failed} failed</text>`
      : '';
    return `
  <g opacity="0">
    <animate attributeName="opacity" from="0" to="1" begin="${delay}s" dur="0.6s" fill="freeze"/>
    <animateTransform attributeName="transform" type="translate" from="0 12" to="0 0" begin="${delay}s" dur="0.6s" fill="freeze"/>
    <rect x="${x}" y="72" width="${tileWidth}" height="110" rx="12" class="tile" stroke="${color}"/>
    <text x="${x + tileWidth / 2}" y="124" text-anchor="middle" class="num" fill="${color}">${c.passed + c.flaky}</text>
    <text x="${x + tileWidth / 2}" y="152" text-anchor="middle" class="label">${label}</text>${failedLine}
  </g>`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 230" width="900" height="230" role="img" aria-label="PayLab test results: ${passed} of ${ran} tests passed on ${date}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
  </defs>
  <style>
    .title { font: 600 18px 'Segoe UI', Helvetica, Arial, sans-serif; fill: #e2e8f0; }
    .sub { font: 400 13px 'Segoe UI', Helvetica, Arial, sans-serif; fill: #94a3b8; }
    .status { font: 700 14px 'Segoe UI', Helvetica, Arial, sans-serif; }
    .num { font: 700 36px 'Segoe UI', Helvetica, Arial, sans-serif; }
    .label { font: 500 13px 'Segoe UI', Helvetica, Arial, sans-serif; fill: #cbd5e1; }
    .fail { font: 600 12px 'Segoe UI', Helvetica, Arial, sans-serif; fill: #f87171; }
    .tile { fill: #ffffff; fill-opacity: 0.05; stroke-opacity: 0.6; stroke-width: 1.5; }
  </style>
  <rect width="900" height="230" rx="18" fill="url(#bg)"/>
  <text x="30" y="40" class="title">PayLab test results</text>
  <circle cx="${Math.round(858 - statusText.length * 7)}" cy="35" r="6" fill="${statusColor}">
    <animate attributeName="opacity" values="1;0.35;1" dur="2s" repeatCount="indefinite"/>
  </circle>
  <text x="870" y="40" text-anchor="end" class="status" fill="${statusColor}">${statusText}</text>
  <text x="30" y="60" class="sub">${passed} of ${ran} tests passed · ${seconds}s · last run ${date}</text>${tiles}
  <text x="450" y="212" text-anchor="middle" class="sub">Node test runner · Playwright · axe-core · GitHub Actions</text>
</svg>
`;
  writeFileSync(process.argv[svgIndex + 1], svg);
}
