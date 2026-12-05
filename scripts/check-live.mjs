// Smoke test for the DEPLOYED site — run after every upload:
//   node scripts/check-live.mjs                      → https://ummahacademy.net, expects this checkout's HEAD
//   node scripts/check-live.mjs https://staging.example.com --expect=7a6b5e6
//
// Answers, in one command: is the live site on the commit I think it is (version.json), do the key pages
// answer 200 with the right canonical / language / robots, do the old WordPress URLs still 301, are the
// security headers there, and are the booking forms wired to a server or WhatsApp-only?
// Exit code 1 when anything FAILs (WARN and INFO never fail the run).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const origin = (args.find((a) => /^https?:\/\//.test(a)) ?? 'https://ummahacademy.net').replace(/\/$/, '');
const expectArg = args.find((a) => a.startsWith('--expect='))?.slice('--expect='.length);
const root = fileURLToPath(new URL('..', import.meta.url));

const results = { pass: 0, fail: 0, warn: 0 };
const say = (kind, msg) => {
  results[kind.toLowerCase()] = (results[kind.toLowerCase()] ?? 0) + 1;
  console.log(`${kind.padEnd(4)}  ${msg}`);
};
const pass = (m) => say('PASS', m);
const fail = (m) => say('FAIL', m);
const warn = (m) => say('WARN', m);
const info = (m) => console.log(`INFO  ${m}`);

/** true when the commits differ only in files that cannot change the built site (docs, QA, checkers) */
const NOT_BUILT = [':(exclude)docs', ':(exclude)*.md', ':(exclude)qa', ':(exclude)scripts/check-*.mjs', ':(exclude)scripts/test-units.mjs'];
const nothingNewToDeploy = (live, head) => {
  try {
    execFileSync('git', ['diff', '--quiet', live, head, '--', '.', ...NOT_BUILT], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false; // real differences, or the live commit is unknown here
  }
};

const get = (path, opts = {}) => fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'ummah-check-live/1', ...opts.headers } });

// ── 1. which commit is live?
let wantCommit = expectArg;
if (!wantCommit) {
  try {
    wantCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    wantCommit = '';
  }
}
try {
  const res = await get(`/version.json?t=${Date.now()}`);
  if (res.status !== 200) {
    fail(`/version.json answered ${res.status}: the live build predates the fingerprint, or the upload is incomplete`);
  } else {
    const v = await res.json();
    info(`live build: ${v.short} on ${v.branch}, built ${v.builtAt}${v.dirty ? ', WITH uncommitted changes' : ''}`);
    if (v.dirty) warn('the live site was built with uncommitted changes: it contains something that is not in git');
    if (!wantCommit) warn('could not read the local commit to compare with');
    else if (v.commit === wantCommit || v.commit.startsWith(wantCommit) || wantCommit.startsWith(v.short)) pass(`live site is on the expected commit ${v.short}`);
    else if (nothingNewToDeploy(v.commit, wantCommit)) pass(`live site is on ${v.short}; ${wantCommit.slice(0, 7)} differs only in docs or checks, nothing to deploy`);
    else fail(`live site is on ${v.short} but expected ${wantCommit.slice(0, 7)}: deploy missing, partial, or cached`);
  }
} catch (e) {
  fail(`could not reach ${origin}: ${e.message}`);
  process.exit(1);
}

// ── 2. key pages: status, language, canonical, robots, hreflang
const PAGES = ['/', '/courses/', '/teachers/', '/pricing/', '/contact/', '/placement-test/', '/about/', '/faq/', '/blog/', '/resources/', '/family-portal/', '/tilawa/', '/privacy-policy/', '/accessibility/', '/ar/', '/ar/courses/', '/ar/pricing/', '/ar/contact/', '/de/', '/de/pricing/', '/fr/', '/fr/contact/', '/it/', '/it/teachers/'];
const LANG_OF = (p) => (p.match(/^\/(ar|de|fr|it)\//) ?? [, 'en'])[1];
const htmlOf = new Map();
let bad = 0;
async function checkPage(p) {
  try {
    const res = await get(p);
    if (res.status !== 200) return fail(`${p} answered ${res.status}`), bad++;
    const html = await res.text();
    htmlOf.set(p, html);
    const problems = [];
    const lang = html.match(/<html[^>]*\blang="([^"]+)"/i)?.[1];
    if (lang !== LANG_OF(p)) problems.push(`lang="${lang}" (expected ${LANG_OF(p)})`);
    if (!/<title>[^<]{5,}/i.test(html)) problems.push('empty <title>');
    const canon = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i)?.[1] ?? html.match(/<link[^>]+href="([^"]+)"[^>]+rel="canonical"/i)?.[1];
    if (!canon) problems.push('no canonical');
    else if (canon !== `https://ummahacademy.net${p}`) problems.push(`canonical ${canon}`);
    if (/<meta[^>]+name="robots"[^>]+noindex/i.test(html)) problems.push('noindex on a public page');
    if (!/hreflang=/i.test(html)) problems.push('no hreflang alternates');
    if (problems.length) (fail(`${p}: ${problems.join('; ')}`), bad++);
  } catch (e) {
    fail(`${p}: ${e.message}`);
    bad++;
  }
}
for (let i = 0; i < PAGES.length; i += 6) await Promise.all(PAGES.slice(i, i + 6).map(checkPage));
if (!bad) pass(`${PAGES.length} key pages: 200, right language, canonical, indexable, hreflang`);

// ── 3. a missing page must be a real 404 (not a soft 200)
try {
  const res = await get('/this-page-does-not-exist-check-live/');
  if (res.status === 404) pass('unknown URL answers a real 404');
  else fail(`unknown URL answered ${res.status} (soft 404?)`);
} catch (e) {
  fail(`404 probe: ${e.message}`);
}

// ── 4. old WordPress URLs still redirect (301)
const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const olds = cfg.redirects.filter((r) => !r.source.includes(':')).slice(0, 8);
let redirectsBad = 0;
for (const r of olds) {
  const src = r.source.replace(/\{\/\}\?$/, '/');
  try {
    const res = await get(src);
    const loc = res.headers.get('location') ?? '';
    if (res.status === 301 && loc.endsWith(r.destination)) continue;
    redirectsBad++;
    fail(`${src} → ${res.status} ${loc || '(no Location)'} (expected 301 → ${r.destination})`);
  } catch (e) {
    redirectsBad++;
    fail(`${src}: ${e.message}`);
  }
}
if (!redirectsBad) pass(`${olds.length} old URLs redirect with 301`);

// ── 5. supporting files + security headers
for (const p of ['/robots.txt', '/sitemap-index.xml', '/manifest.webmanifest', '/sw.js', '/llms.txt']) {
  try {
    const res = await get(p);
    res.status === 200 ? pass(`${p} 200`) : fail(`${p} answered ${res.status}`);
  } catch (e) {
    fail(`${p}: ${e.message}`);
  }
}
try {
  const res = await get('/');
  const need = ['content-security-policy', 'x-content-type-options', 'strict-transport-security', 'referrer-policy'];
  const missing = need.filter((h) => !res.headers.get(h));
  missing.length ? fail(`missing security headers on /: ${missing.join(', ')}`) : pass('security headers present (CSP, nosniff, HSTS, referrer-policy)');
} catch (e) {
  fail(`headers: ${e.message}`);
}

// ── 6. forms and analytics, read off the served HTML
const contact = htmlOf.get('/contact/') ?? '';
// an empty value is rendered as a bare `data-endpoint` / `data-mail` attribute
const formTag = contact.match(/<form[^>]*\bdata-booking\b[^>]*>/i)?.[0];
const attr = (name) => formTag?.match(new RegExp(`\\b${name}(?:="([^"]*)")?`))?.[1] ?? '';
const endpoint = attr('data-endpoint');
const mail = attr('data-mail');
if (formTag === undefined) warn('/contact/ has no booking form markup to inspect');
else {
  const local = [endpoint, mail].find((url) => /localhost|127\.0\.0\.1/.test(url));
  if (local) fail(`booking form posts to ${local}: a local address (rebuild with a real URL)`);
  if (!endpoint && !mail) warn('booking form has no server endpoint: requests exist only as WhatsApp messages (nothing is recorded if the visitor does not send it)');
  if (endpoint && !local) pass(`booking form posts to ${endpoint}`);
  if (!endpoint && mail) warn('booking form is e-mailed but not recorded on the portal board (no PUBLIC_INTAKE_URL)');
  if (mail.startsWith('/')) {
    // a GET sends nothing: a working script refuses it with 405; the PHP source coming back means PHP is not running
    try {
      const res = await get(`${mail}?t=${Date.now()}`);
      const body = await res.text();
      if (body.includes('<?php')) fail(`${mail} is served as source code: PHP is not running there`);
      else if (res.status === 405) pass(`form e-mail script answers at ${mail}`);
      else fail(`form e-mail script ${mail} answered ${res.status} to a GET (expected 405)`);
    } catch (e) {
      fail(`${mail}: ${e.message}`);
    }
  }
}
const home = htmlOf.get('/') ?? '';
// Vercel Web Analytics exists only on Vercel; anywhere else its script is a 404 on every page view.
// Pass --vercel when checking a Vercel deployment, where it is expected.
if (!args.includes('--vercel')) {
  if (/_vercel\/insights/.test(home)) fail('the home page still loads /_vercel/insights/script.js, which 404s on this host (build on Vercel only: VERCEL=1)');
  else pass('no Vercel-only script on this host');
}
const ga = home.match(/G-[A-Z0-9]{8,}/)?.[0];
const gtm = home.match(/GTM-[A-Z0-9]{4,}/)?.[0];
info(`analytics in the home page: ${ga ? `GA4 ${ga}` : gtm ? `GTM ${gtm}` : 'none (consent banner and Google tags are off)'}`);

console.log(`\n${results.pass} passed · ${results.fail} failed · ${results.warn} warnings  (${origin})`);
process.exit(results.fail ? 1 : 0);
