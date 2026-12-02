/**
 * Vendor-neutral analytics shim. Pushes events to window.dataLayer (GTM), sends them to
 * Google Analytics 4 when it is loaded directly (PUBLIC_GA_ID, after consent) and forwards to
 * Plausible if present. Never send names, phone numbers or free-text notes — only categorical
 * values. Event dictionary: docs/03-audit/analytics.md.
 * Loaders (Plausible / GA4 / GTM + consent) live in src/components/Analytics.astro.
 */
type Props = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    /** set by Analytics.astro to the measurement ID while GA4 is loaded AND the visitor allowed it */
    __uaGa?: string;
    plausible?: (event: string, opts?: { props?: Props }) => void;
  }
}

export function track(event: string, props: Props = {}): void {
  try {
    // every event carries the page language, so funnels can be split by locale (en/ar/de/fr/it)
    const all: Props = { page_lang: document.documentElement.lang || undefined, ...props };
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event, ...all });
    // direct GA4 only reads gtag() calls (a plain dataLayer object is ignored); with GTM __uaGa is never set
    if (window.__uaGa && window.gtag) {
      const params = Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
      window.gtag('event', event, params);
    }
    window.plausible?.(event, { props: all });
    if (import.meta.env.DEV) console.debug('[track]', event, all);
  } catch {
    /* never break the page for analytics */
  }
}
