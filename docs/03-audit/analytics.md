# Audit · Analytics & growth

## 1. State in v1

- A vendor-neutral `track()` shim exists (dataLayer + Plausible) and fires CTA, WhatsApp, placement and form events.
- **Missing:** attribution (UTM/referrer), wizard step events, pricing interactions, language switch, scroll depth, and any defined KPI targets.

## 2. Funnel definition

| Stage | Event(s) | Definition |
|---|---|---|
| Visit | page view | Any session |
| Engaged | `router_select`, `track_card_click`, `scroll_75` | Showed intent beyond the hero |
| Intent | `trial_cta_click`, `placement_start`, `whatsapp_click` | Clicked a conversion path |
| Booking started | `booking_step` (step=1 interaction) | First wizard interaction |
| Booking submitted | `booking_submit` (received=true/false) | Wizard completed |
| Hand-off | `trial_whatsapp_handoff` | Pressed "Send on WhatsApp" on thank-you |
| Confirmed trial | *(offline: CRM)* | Staff confirmed teacher and time |
| Paid | *(offline: billing)* | First paid month |

**North-star:** confirmed trials per week (not form clicks).

## 3. Event dictionary (implemented in v2)

| Event | Properties (no PII) |
|---|---|
| `router_select` | `audience` = child \| self, `goal` |
| `trial_cta_click` | `location` (data-track or path) |
| `whatsapp_click` | `location` |
| `booking_step` | `step` = 1–2, `direction` = next \| back (the form has two steps since 2026-12) |
| `booking_error` | `step`, `fields` |
| `booking_submit` | `course`, `learner`, `received` |
| `trial_whatsapp_handoff` | `received` |
| `placement_start` / `placement_result` | `track`, `level` |
| `placement_contact` | `track`, `level`, `received` — the visitor left a name and WhatsApp on the result screen |
| `meet_teacher` | click on "Book with …" in the home "Meet your teachers" row (`data-track`) |
| `plan_finder_change` | `minutes`, `per_week` |
| `language_switch` | `to` |
| `blog_filter` | `topic` |
| `resource_download` *(Phase 3)* | `resource` = worksheet id |
| `resource_filter` *(WP-gap cut)* | `filter` = all \\| tajweed \\| arabic \\| hifz \\| kids |
| `search_open` / `search_query` | `q` = first 40 chars of the query (no PII) |
| `consent_update` *(Phase 3, GTM only)* | `analytics` = granted |
| `language_hint` *(Phase 4)* | `action` = accept \| dismiss, `to` = offered language |

*Phase 4:* **every** event also carries `page_lang` (`en`, `ar`, `de`, `fr` or `it`, from `<html lang>`), so each funnel step can be split by language. `language_switch` fires from the header menu, the phone sheet, the footer row and the article "Also available in" chips. The hint fires `language_hint` instead.

**Attribution:** on the first page view, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `gclid`/`fbclid` presence, the referrer and the landing path are stored in `localStorage` (`ua:attr`, first-touch) and attached to the lead webhook payload. They are never added to the WhatsApp text.

### Switching Plausible on

The code is ready: `src/components/Analytics.astro` loads Plausible when the build has `PUBLIC_PLAUSIBLE_DOMAIN` (the CSP already allows `plausible.io`; there is no cookie and no banner). Steps, in this order:

1. Create the site in Plausible with the domain `ummahacademy.net` (the account owner does this).
2. In Plausible → Site settings → **Goals** → add these *custom events*: `trial_cta_click`, `whatsapp_click`, `booking_submit`, `placement_result`, `placement_contact`, `trial_whatsapp_handoff`.
3. Put `PUBLIC_PLAUSIBLE_DOMAIN=ummahacademy.net` in the git-ignored `.env.production`, rebuild, deploy.
4. Update the cookies paragraph of the privacy policy so it says the site counts visits with a cookieless tool (no personal data, no cross-site tracking).
5. Check: visit the live site, open Plausible → Realtime.

Funnel to watch in Plausible: visits → `trial_cta_click` → `booking_submit` → `trial_whatsapp_handoff`; and `placement_result` → `placement_contact`.

## 4. Targets (first 90 days after launch; to calibrate)

| KPI | Baseline | Target |
|---|---|---|
| Visit → booking submitted | unknown (no tracking on WordPress) | 3–5% |
| Booking started → submitted | unknown | ≥ 55% |
| Placement start → result | unknown | ≥ 70% (no gate) |
| Submitted → confirmed trial | unknown (CRM) | ≥ 60% |

## 5. Experiment backlog (after baseline exists)

1. Hero headline: "The Qur'an, taught the way it was transmitted" vs a benefit-led variant ("Read the Qur'an correctly — with a scholar, 1-on-1").
2. Router on/off (measures segment routing value).
3. Booking: 3-step wizard vs single page.
4. Sticky mobile bar vs none.
5. Pricing default: 30 vs 60 minutes pre-selected.

## 6. Tooling recommendation

- **Plausible** (cookieless; no consent banner needed in most jurisdictions) **or** GA4 with Consent Mode v2 (requires a banner). GA4 can be loaded directly with `PUBLIC_GA_ID=G-XXXXXXXXXX` (no Tag Manager) or through GTM with `PUBLIC_GTM_ID`; every `track()` event reaches GA4 either way, as an event with the same name and `page_lang`. Direct GA4 turns off Google signals and ad personalisation, and sends nothing before the visitor clicks Allow. Set only one of the two.
- **Microsoft Clarity** for session replay and heatmaps, with masking on.
- Tie the lead webhook into a CRM (HubSpot free, Pipedrive or a Google Sheet to start) so "confirmed trial" and "paid" can be joined back to attribution.
