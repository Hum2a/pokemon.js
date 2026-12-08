#!/usr/bin/env node
/**
 * Publish packages that Changesets has versioned but npm does not have yet.
 *
 * Trusted publishing (OIDC) is the path we try first. npm skips OIDC when
 * NPM_TOKEN or NODE_AUTH_TOKEN is set, so those are removed for the first
 * attempt. If that attempt fails with an authentication error and NPM_TOKEN
 * is present, we retry with the token. See docs/RELEASING.md.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const token = (process.env.NPM_TOKEN || '').trim();

function publish(env) {
  const result = spawnSync('npm', ['exec', '--', 'changeset', 'publish'], {
    env,
    encoding: 'utf8',
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) console.error(result.error.message);
  return {
    code: result.status ?? 1,
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
  };
}

const base = { ...process.env, NPM_CONFIG_PROVENANCE: 'true', CI: 'true' };
delete base.NPM_TOKEN;
delete base.NODE_AUTH_TOKEN;

console.log('Publishing with npm trusted publishing (OIDC).');
const oidc = publish(base);
if (oidc.code === 0) process.exit(0);

const authFailure = /npm error code E(NEEDAUTH|401|403|OTP|404)|trusted publisher|ENEEDAUTH|You must be logged in|not logged in/i.test(oidc.output);
if (!token || !authFailure) {
  console.error(
    token
      ? 'Publish failed before authentication was the problem. Not retrying with NPM_TOKEN.'
      : 'Trusted publishing failed and NPM_TOKEN is not set. The package has to exist on npm before a trusted publisher can be attached. See docs/RELEASING.md.',
  );
  process.exit(oidc.code || 1);
}

console.log('Trusted publishing was not accepted. Retrying with the NPM_TOKEN secret.');
console.log('Remove NPM_TOKEN after the trusted publisher is configured, or npm will keep using the token and skip OIDC.');
appendFileSync(join(homedir(), '.npmrc'), `\n//registry.npmjs.org/:_authToken=${token}\n`);
const withToken = publish({ ...base, NODE_AUTH_TOKEN: token, NPM_TOKEN: token });
process.exit(withToken.code === 0 ? 0 : withToken.code || 1);
