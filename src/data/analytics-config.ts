/**
 * Which cookie-based analytics, if any, this build ships. Read from the environment at build time:
 *   PUBLIC_GA_ID   → Google Analytics 4 directly (a "G-XXXXXXXXXX" measurement ID)
 *   PUBLIC_GTM_ID  → Google Tag Manager ("GTM-XXXXXXX"); configure GA4 inside GTM
 * Both run in Consent Mode v2 "basic" mode and nothing is requested before the visitor clicks Allow.
 * If both are set GTM wins: loading GA4 twice would count every visit twice.
 * Plausible (PUBLIC_PLAUSIBLE_DOMAIN) is cookieless and needs no consent, so it is not handled here.
 */
const env = import.meta.env;

const read = (name: string, pattern: RegExp): string => {
  const raw = String(env[name] ?? '').trim();
  if (raw && !pattern.test(raw)) console.warn(`[analytics] Ignoring invalid ${name} "${raw}"`);
  return pattern.test(raw) ? raw : '';
};

export const GTM_ID = read('PUBLIC_GTM_ID', /^GTM-[A-Z0-9]+$/);
const gaId = read('PUBLIC_GA_ID', /^G-[A-Z0-9]{6,}$/);
if (gaId && GTM_ID) console.warn('[analytics] PUBLIC_GA_ID ignored because PUBLIC_GTM_ID is set (GTM wins)');
export const GA_ID = GTM_ID ? '' : gaId;

/** true when a consent banner and the footer's "Privacy choices" link must exist */
export const CONSENT_ANALYTICS = Boolean(GTM_ID || GA_ID);
