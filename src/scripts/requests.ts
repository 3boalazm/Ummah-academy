/**
 * Sends one website request (trial booking, teacher application, placement result) to every receiver
 * this build was given: the e-mail script on the host (`data-mail`, PUBLIC_MAIL_ENDPOINT) and the
 * operations portal intake (`data-endpoint`, PUBLIC_INTAKE_URL). Each is optional and independent.
 */

/** The receivers written on a form or app root. */
export function receivers(el: HTMLElement): string[] {
  return [el.dataset.mail, el.dataset.endpoint].filter((url): url is string => Boolean(url));
}

/**
 * True when at least one receiver accepted the request. Never throws. `keepalive` lets it finish when
 * the page moves on (mail app, WhatsApp, thank-you page).
 */
export async function sendRequest(urls: string[], body: unknown): Promise<boolean> {
  const json = JSON.stringify(body);
  const accepted = await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-ua-request': '1' },
          body: json,
          keepalive: true,
          signal: AbortSignal.timeout?.(12_000),
        });
        return res.ok;
      } catch {
        return false;
      }
    }),
  );
  return accepted.includes(true);
}
