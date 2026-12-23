/**
 * Validation script for Hackathon Hunters.
 * Checks required files, JSON configs, JS syntax, data.js schema + DATA_META,
 * local HTML asset references, and DOM ID alignment between app.js and index.html.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const errors = [];

function checkFileExists(relPath) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push(`Missing required file: ${relPath}`);
    return false;
  }
  return true;
}

// 1. Validate required files
['index.html', 'styles.css', 'app.js', 'data.js', 'lily_updater.js', 'vercel.json', 'package.json', 'assets/logo.jpg', 'assets/banner.jpg', 'LICENSE'].forEach(checkFileExists);

// 2. Validate JSON files
for (const jsonFile of ['package.json', 'vercel.json']) {
  try {
    JSON.parse(fs.readFileSync(path.join(root, jsonFile), 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${jsonFile}: ${err.message}`);
  }
}

// 3. Validate JS syntax
for (const jsFile of ['app.js', 'data.js', 'lily_updater.js']) {
  try {
    execFileSync(process.execPath, ['--check', path.join(root, jsFile)]);
  } catch (err) {
    errors.push(`Syntax error in ${jsFile}: ${err.message}`);
  }
}

// 4. Validate data.js contents, DATA_META, and schema
try {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'data.js'), 'utf8'), ctx);
  const events = ctx.window.HACKATHONS_DATA;
  const ticker = ctx.window.LIVE_TICKER_UPDATES;
  const meta = ctx.window.DATA_META;

  if (!Array.isArray(events) || events.length === 0) {
    errors.push('data.js: window.HACKATHONS_DATA must be a non-empty array');
  } else {
    const seenIds = new Set();
    for (const h of events) {
      if (!h.id || typeof h.id !== 'string') errors.push('data.js: event missing string id');
      if (seenIds.has(h.id)) errors.push(`data.js: duplicate event id "${h.id}"`);
      seenIds.add(h.id);

      for (const field of ['title', 'organizer', 'status', 'mode', 'currency', 'registrationUrl']) {
        if (!h[field]) errors.push(`data.js: event "${h.id}" missing "${field}"`);
      }

      if (typeof h.totalPrizePool !== 'number' || Number.isNaN(h.totalPrizePool) || h.totalPrizePool < 0) {
        errors.push(`data.js: event "${h.id}" has invalid totalPrizePool`);
      }

      const deadline = new Date(h.timelines?.submissionDeadline || '');
      if (Number.isNaN(deadline.getTime())) {
        errors.push(`data.js: event "${h.id}" has invalid timelines.submissionDeadline`);
      }

      try {
        const parsed = new URL(h.registrationUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          errors.push(`data.js: event "${h.id}" registrationUrl must be http/https`);
        }
      } catch {
        errors.push(`data.js: event "${h.id}" has invalid registrationUrl "${h.registrationUrl}"`);
      }
    }

    if (meta) {
      if (meta.totalCount !== events.length) {
        errors.push(`data.js: DATA_META.totalCount (${meta.totalCount}) does not match HACKATHONS_DATA.length (${events.length})`);
      }
      if (!meta.lastUpdated || Number.isNaN(new Date(meta.lastUpdated).getTime())) {
        errors.push('data.js: DATA_META.lastUpdated is missing or invalid');
      }
    }
  }

  if (!Array.isArray(ticker) || ticker.length === 0) {
    errors.push('data.js: window.LIVE_TICKER_UPDATES must be a non-empty array');
  }
} catch (err) {
  errors.push(`Failed to evaluate data.js: ${err.message}`);
}

// 5. Verify local asset/script references in index.html
try {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const attrRegex = /(?:href|src)="([^"]+)"/g;
  let match;
  while ((match = attrRegex.exec(html)) !== null) {
    const ref = match[1];
    if (ref === '#' || ref === './' || ref.startsWith('http://') || ref.startsWith('https://') || ref.startsWith('data:')) continue;
    const cleanRef = ref.split('?')[0].split('#')[0];
    if (cleanRef && !fs.existsSync(path.join(root, cleanRef))) {
      errors.push(`index.html references missing local file: "${cleanRef}"`);
    }
  }

  // 6. Verify every getElementById(...) in app.js exists in index.html
  const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const idRegex = /getElementById\(['"]([^'"]+)['"]\)/g;
  let idMatch;
  while ((idMatch = idRegex.exec(appJs)) !== null) {
    const id = idMatch[1];
    if (!html.includes(`id="${id}"`)) {
      errors.push(`app.js references missing DOM id "${id}" in index.html`);
    }
  }
} catch (err) {
  errors.push(`Failed to inspect index.html/app.js: ${err.message}`);
}

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const err of errors) console.error(' -', err);
  process.exit(1);
}

console.log('All validation checks passed.');
