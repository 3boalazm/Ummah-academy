# 41 · Hosting on Hostinger (site + portal)

Date: 2026-10-17. Both run on the same Hostinger Business plan.

| What | Where | How it runs |
|---|---|---|
| Marketing site (Astro, static) | `https://ummahacademy.net` → `public_html` | Plain files + `.htaccess` (LiteSpeed) |
| Operations portal (Node) | `https://portal.ummahacademy.net` | hPanel **Web App**, Node 20, entry `src/server.mjs` |
| Portal data | `domains/portal.ummahacademy.net/portal-data/` | `store.json`, `secret`, `rum.json`; **outside** the app folder, so redeploying code never touches it |
| Old WordPress files | `wp-old-backup/` (home, outside `public_html`) | Untouched backup |

## Site

```bash
PUBLIC_PORTAL_URL=https://portal.ummahacademy.net \
PUBLIC_RUM_ENDPOINT=https://portal.ummahacademy.net/api/rum \
npm run build:hostinger      # build + dist/.htaccess generated from vercel.json
npm run verify
```

Deploy: zip `dist/` (or only changed files), upload through hPanel → File Manager. The upload tool of the File Browser has no size limit; Claude's browser tool has 10 MB per call, so `node scripts/split-deploy.mjs` makes ≤8.5 MB parts.
Extract with **destination = home folder, folder name = `public_html`, "Overwrite existing files" ticked**: it merges over the live site. Then **hPanel → Dashboard → Cache → Clear cache**, otherwise the CDN keeps serving the old home page.
Without "Overwrite", the extractor answers `500`.

### Form e-mails

`build:hostinger` also publishes `server/hostinger/notify.php` as `/forms/notify.php` and points the trial booking, the teacher application and the placement test at it. Each submission becomes one plain-text e-mail to `info@ummahacademy.net`; a forwarder on that mailbox (hPanel → Emails → Forwarders, "keep a copy" on) delivers the second copy to the team's Gmail. Change who receives by editing that forwarder, not the code.

- No password or key: the script uses PHP `mail()` with the mailbox's own address as sender. `Reply-To` is the visitor's address when they gave one.
- Limits: 8 per visitor per hour; 200 requests and 60 anonymous level tests per day.
- The thank-you page says "received" only when the script accepted the request; otherwise the visitor is asked to send it on WhatsApp, as before.
- `npm run check:live` asks the script with a GET (sends nothing): `405` means it runs.
- This is independent of the portal board: that needs `PUBLIC_INTAKE_URL` and a portal that has `/api/intake` (see docs/40).

## Portal

First run only (operator, on your machine):

```bash
node portal/scripts/provision.mjs --out portal/.provision/store.json --credentials portal/.provision/credentials.txt
```

It writes one admin and the real course/plan catalogue, no demo data. The admin password and `PORTAL_SECRET` go to `credentials.txt` (never printed). Upload `store.json` and a file `secret` holding only the secret into `portal-data/`.

Archive: `tar -czf portal-app.tar.gz -C portal package.json package-lock.json src public`.
**Use `.tar.gz`.** Hostinger's detector rejected a Windows-made `.zip` of the same files with "Unsupported framework or invalid project structure".
Settings: Framework `Other`, Node 20.x, build `npm run build`, entry `src/server.mjs`.

Environment variables (no secrets in the panel):

| Variable | Value |
|---|---|
| `PORTAL_ENV` | `production` |
| `PORTAL_DATA` | `/home/u560780295/domains/portal.ummahacademy.net/portal-data/store.json` |
| `PORTAL_SECRET_FILE` | `/home/u560780295/domains/portal.ummahacademy.net/portal-data/secret` |
| `PORTAL_TRUST_PROXY` | `1` (rate limits count the visitor, not the host's proxy) |
| `PORTAL_RUM_ORIGINS` | optional; defaults to `https://ummahacademy.net,https://www.ummahacademy.net` |

The Node runtime sees only its own domain folder, not the rest of the home directory. Redeploy code: Websites → **Reupload** → *Upload new files* → *Save and redeploy*. **Give every archive a new file name** (e.g. `portal-app-<HHMMSS>.tar.gz`): re-uploading the same name once redeployed the old code. If the app will not start, **Runtime logs** says why; a missing secret prints a diagnostic with the paths it could see (never the secret).

## After the first deploy

1. Sign in as the admin and change the password from **My profile**. Delete `portal/.provision/credentials.txt`.
2. The performance screen fills as visitors browse; the first numbers appear after the first real visit.
3. Add one sentence about anonymous speed measurement to the privacy policy (legal review).

## Sign-up

`https://portal.ummahacademy.net/register/` is open to the public (parent for a child, or an adult 16+ for themselves). It creates the account, the family and a trial student, and one internal follow-up for the owner; it does not create an enrolment, subscription, lesson or a child login. Limits: 5 sign-ups per hour per address, 60 per day overall (`SIGNUP_DAILY_CAP`), honeypot field, terms/privacy consent recorded on the user. There is no email verification yet (no mail provider): a sign-up proves nothing about the address, so staff confirm by WhatsApp/phone before enrolling.
