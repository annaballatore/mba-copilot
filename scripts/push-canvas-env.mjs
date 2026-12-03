#!/usr/bin/env node
// Send the Canvas settings from the local Canvas settings file to the linked Vercel project
// WITHOUT printing any value. Each value travels to the Vercel CLI on stdin only, like
// `npm run env:push`, so a coding agent can run this without the token entering its chat.
//
// Usage: node scripts/push-canvas-env.mjs [--env-file <file>] [--exclude "Python,Pre-MBA"]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { redact, vercelEnvAddArgs } from './env-push-lib.mjs';
import { planCanvasPush } from './canvas-env-lib.mjs';

const { values: options } = parseArgs({
  options: {
    'env-file': { type: 'string', default: '.env.canvas' },
    exclude: { type: 'string', default: '' },
  },
});

let envText;
try {
  envText = readFileSync(options['env-file'], 'utf8');
} catch {
  console.error(`Could not read ${options['env-file']}.`);
  process.exit(1);
}

const { values, problems } = planCanvasPush(envText, options.exclude);
if (problems.length > 0) {
  console.error(`Fix these in ${options['env-file']} first: ${problems.join('; ')}`);
  process.exit(1);
}

const environments = ['production', 'preview'];
const secrets = Object.values(values);

/** Run `npx vercel env add NAME …`, feeding the value on stdin. */
function pushOne(name) {
  return new Promise((resolve) => {
    const args = vercelEnvAddArgs(name, environments);
    // Windows can only launch npx.cmd through a shell. The command string is built from our
    // own constants; the value never appears in it.
    const child =
      process.platform === 'win32'
        ? spawn(['npx', ...args].join(' '), { shell: true })
        : spawn('npx', args);
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => resolve({ ok: false, output: error.message }));
    child.on('close', (code) => resolve({ ok: code === 0, output }));
    child.stdin.end(values[name]);
  });
}

let failed = 0;
for (const name of Object.keys(values)) {
  const { ok, output } = await pushOne(name);
  if (ok) {
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}: ${redact(output, secrets).trim()}`);
  }
}
console.log(
  failed === 0
    ? 'Canvas settings are on Vercel. Rebuild the site (npx vercel deploy --prod --yes) to use them.'
    : `${failed} setting(s) failed. See above.`,
);
process.exit(failed === 0 ? 0 : 1);
