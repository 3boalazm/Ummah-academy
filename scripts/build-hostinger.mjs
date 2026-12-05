// The production build for Hostinger:  npm run build:hostinger
//   checks → Astro build → dist/.htaccess → the script that e-mails the website forms.
//
// Hostinger runs PHP next to the static files, so the forms are pointed at server/hostinger/notify.php
// (published as /forms/notify.php). Other hosts use plain `npm run build` and get neither.
// PUBLIC_MAIL_ENDPOINT="" in the environment builds a Hostinger site without form e-mails.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = '/forms/notify.php';
process.env.PUBLIC_MAIL_ENDPOINT ??= SCRIPT;

const run = (command) => {
  const { status } = spawnSync(command, { cwd: root, stdio: 'inherit', shell: true });
  if (status !== 0) process.exit(status ?? 1);
};
run('node scripts/check-env.mjs');
run('npm run build');
run('node scripts/build-htaccess.mjs');

mkdirSync(new URL('../dist/forms/', import.meta.url), { recursive: true });
copyFileSync(new URL('../server/hostinger/notify.php', import.meta.url), new URL(`../dist${SCRIPT}`, import.meta.url));
console.log(`[hostinger] form e-mail script → dist${SCRIPT}`);
