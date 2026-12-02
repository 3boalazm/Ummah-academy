/**
 * WhatsApp number check for the booking form. No library: the full E.164 rules per country are far
 * larger than this form needs, so it rejects what is certainly wrong (too short, too long, junk, a
 * missing country code) and lets every plausible number through, in the clean international form
 * (+971502760242) the academy can message directly.
 *
 * `dial` is the dial code of the country picked in the same form ("+971", or "+" for "Other").
 * Accepted shapes, all for the same UAE number:
 *   +971 50 276 0242   00971502760242   050 276 0242   971502760242   (50) 276-0242
 */
export interface PhoneResult {
  ok: boolean;
  /** "+971502760242" when ok */
  e164?: string;
}

const MIN_TOTAL = 8; // shortest real international numbers are about 8 digits with the country code
const MAX_TOTAL = 15; // E.164 hard limit
const MIN_NATIONAL = 6;

export function checkPhone(raw: string, dial: string): PhoneResult {
  const text = String(raw ?? '').trim();
  // letters mean this is not a phone number (an extension marker like "ext" is not supported either)
  if (!text || /[a-z؀-ۿ]/i.test(text.replace(/[٠-٩۰-۹]/g, ''))) return { ok: false };
  // accept Arabic-Indic and Persian digits typed on a phone keyboard
  const latin = text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  let digits = latin.replace(/\D/g, '');
  const international = /^\s*(\+|00)/.test(latin);
  if (/^\s*00/.test(latin)) digits = digits.replace(/^00/, '');
  const cc = String(dial ?? '').replace(/\D/g, '');

  let all: string;
  if (international) {
    all = digits;
  } else if (cc && digits.startsWith(cc) && digits.length >= cc.length + MIN_NATIONAL) {
    all = digits; // "971502760242": the code is already there
  } else if (cc) {
    all = cc + digits.replace(/^0/, ''); // local form: drop the trunk "0", add the country's code
  } else {
    return { ok: false }; // country "Other" and no "+": we cannot guess the code
  }

  const national = cc && all.startsWith(cc) ? all.slice(cc.length) : all;
  if (all.length < MIN_TOTAL || all.length > MAX_TOTAL) return { ok: false };
  if (!international && national.length < MIN_NATIONAL) return { ok: false };
  if (/^(\d)\1+$/.test(national)) return { ok: false }; // 00000000, 11111111 …
  if (all.startsWith('0')) return { ok: false }; // no country code starts with 0
  return { ok: true, e164: `+${all}` };
}
