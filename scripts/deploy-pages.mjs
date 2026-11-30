import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: 'inherit', ...options });
}

function readConfig(key) {
  const result = spawnSync('git', ['config', key], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : '';
}

run(npm, ['run', 'build']);

let remote;
try {
  remote = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
} catch {
  console.error('No git origin remote. Create the GitHub repository and add it as origin first.');
  process.exit(1);
}

const workdir = mkdtempSync(join(tmpdir(), 'cornerwork-pages-'));

try {
  const clone = spawnSync('git', ['clone', '--depth', '1', '--branch', 'gh-pages', remote, workdir], {
    stdio: 'ignore',
  });
  if (clone.status !== 0) {
    run('git', ['init', '-b', 'gh-pages', workdir]);
    run('git', ['-C', workdir, 'remote', 'add', 'origin', remote]);
  }

  // A Pages branch should contain only the built app, never the source tree.
  // assets/ is kept: a phone still holding the previous index.html in its
  // HTTP cache must find the hashed files that document asks for, or it shows
  // a blank app until the cache expires.
  for (const entry of readdirSync(workdir)) {
    if (entry === '.git' || entry === 'assets') continue;
    rmSync(join(workdir, entry), { recursive: true, force: true });
  }

  for (const entry of readdirSync('dist')) {
    cpSync(join('dist', entry), join(workdir, entry), { recursive: true });
  }
  writeFileSync(join(workdir, '.nojekyll'), '');

  run('git', ['-C', workdir, 'add', '-A']);
  const changed = spawnSync('git', ['-C', workdir, 'diff', '--cached', '--quiet']).status !== 0;
  if (!changed) {
    console.log('No build changes to deploy.');
  } else {
    const name = readConfig('user.name') || 'Rakso8080';
    const email = readConfig('user.email') || 'rakso8080@gmail.com';
    run('git', [
      '-C', workdir,
      '-c', `user.name=${name}`,
      '-c', `user.email=${email}`,
      '-c', 'commit.gpgsign=false',
      'commit',
      '-m', `Deploy CORNERWORK ${new Date().toISOString()}`,
    ]);
    run('git', ['-C', workdir, 'push', 'origin', 'HEAD:gh-pages']);
    console.log('Deployed the built app to the gh-pages branch.');
  }
} finally {
  rmSync(workdir, { recursive: true, force: true });
}