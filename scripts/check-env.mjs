// Stops a production build that would ship a broken forms setup. Run before `astro build`:
//   npm run build:hostinger   (calls this first)   ·   node scripts/check-env.mjs
//
// PUBLIC_* values are baked into the pages at build time, so a wrong one cannot be fixed on the
// server afterwards. The case that bit us: .env.example used to default PUBLIC_INTAKE_URL to
// http://localhost:8787/api/intake — copy that to .env and every visitor's browser would try to POST
// the booking form to *their own* localhost, fail silently and fall back to WhatsApp.
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
// same precedence Astro uses: .env files, then real environment variables on top
const env = { ...loadEnv('production', root, 'PUBLIC_'), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('PUBLIC_'))) };

const problems = [];
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0|.*\.localhost|.*\.test)$/i;

/** @param {string} name  @param {{https?: boolean}} [opts] */
function checkUrl(name, { https = true } = {}) {
  const raw = (env[name] ?? '').trim();
  if (!raw) return;
  let u;
  try {
    u = new URL(raw);
  } catch {
    problems.push(`${name}="${raw}" is not a valid URL`);
    return;
  }
  if (LOCAL.test(u.hostname)) problems.push(`${name}="${raw}" points at a local address — visitors' browsers would call their own machine`);
  else if (https && u.protocol !== 'https:') problems.push(`${name}="${raw}" is not https — browsers block it from an https page (mixed content)`);
}

checkUrl('PUBLIC_INTAKE_URL');
checkUrl('PUBLIC_LEAD_ENDPOINT');
checkUrl('PUBLIC_PORTAL_URL');
checkUrl('PUBLIC_RUM_ENDPOINT');

const ga = (env.PUBLIC_GA_ID ?? '').trim();
if (ga && !/^G-[A-Z0-9]{6,}$/.test(ga)) problems.push(`PUBLIC_GA_ID="${ga}" is not a GA4 measurement ID (expected G-XXXXXXXXXX)`);
if (/^G-TEST/i.test(ga)) problems.push(`PUBLIC_GA_ID="${ga}" is a test value`);
const gtm = (env.PUBLIC_GTM_ID ?? '').trim();
if (gtm && !/^GTM-[A-Z0-9]+$/.test(gtm)) problems.push(`PUBLIC_GTM_ID="${gtm}" is not a Tag Manager ID (expected GTM-XXXXXXX)`);

// the form e-mail script is on the same host, so a path is normal; anything else must be a real https URL
const mail = (env.PUBLIC_MAIL_ENDPOINT ?? '').trim();
if (mail && !/^\/(?!\/)/.test(mail)) checkUrl('PUBLIC_MAIL_ENDPOINT');

const intake = (env.PUBLIC_INTAKE_URL || env.PUBLIC_LEAD_ENDPOINT || '').trim();
console.log(mail ? `[check-env] website forms are e-mailed via ${mail}` : '[check-env] no PUBLIC_MAIL_ENDPOINT: website forms are not e-mailed');
console.log(
  intake
    ? `[check-env] website forms are recorded on the portal via ${intake}`
    : '[check-env] no PUBLIC_INTAKE_URL: nothing is recorded on the portal board',
);
if (ga || gtm) console.log(`[check-env] analytics: ${ga ? `GA4 ${ga}` : ''}${ga && gtm ? ' + ' : ''}${gtm ? `GTM ${gtm}` : ''}${ga && gtm ? ' (GTM wins, GA4 ignored)' : ''}`);

if (problems.length) {
  console.error('\n[check-env] build stopped:\n' + problems.map((p) => '  ✗ ' + p).join('\n') + '\n');
  process.exit(1);
}
