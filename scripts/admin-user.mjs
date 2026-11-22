#!/usr/bin/env node
/* Admin-Konto fir de Worker uleeën (Passwuert gëtt nëmmen hei lokal verschlësselt).
 *
 *   node scripts/admin-user.mjs <benotzernumm>
 *
 * Freet d'Passwuert (mindestens 12 Zeechen) an dréckt eng Zeil aus, déi an de
 * Secret ADMIN_USERS vum Worker kënnt, z. B.
 *   {"comite":"pbkdf2$100000$…","nave":"pbkdf2$100000$…"}
 * Setzen:  cd worker && npx wrangler secret put ADMIN_USERS
 */
import { hashPassword } from '../worker/index.js';
import readline from 'node:readline';

const user = (process.argv[2] || '').trim().toLowerCase();
if (!/^[a-z0-9._-]{3,40}$/.test(user)) {
  console.error('Benotzung: node scripts/admin-user.mjs <benotzernumm>   (3–40 Zeechen: a-z 0-9 . _ -)');
  process.exit(1);
}
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
rl._writeToOutput = (s) => { if (!rl.stdoutMuted) rl.output.write(s); };
rl.question('Passwuert (mindestens 12 Zeechen): ', async (pass) => {
  rl.close();
  process.stdout.write('\n');
  if (pass.length < 12) { console.error('Ze kuerz.'); process.exit(1); }
  const h = await hashPassword(pass);
  console.log('\nFir ADMIN_USERS (bei e puer Konten mat Komma hannereneen an engem Objet):');
  console.log(JSON.stringify({ [user]: h }));
});
rl.stdoutMuted = true;
