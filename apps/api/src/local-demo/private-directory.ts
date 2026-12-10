import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export async function privateDemoDirectory() {
  const directory = join(homedir(), '.saas-platform', 'sprint-14-demo');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (process.platform === 'win32') {
    const identity = execFileSync(
      'whoami.exe',
      ['/user', '/fo', 'csv', '/nh'],
      { encoding: 'utf8' },
    );
    const sid = identity.match(/S-1-(?:\d+-)+\d+/)?.[0];
    if (!sid) throw new Error('Could not resolve the local Windows identity.');
    execFileSync('icacls.exe', [
      directory,
      '/inheritance:r',
      '/grant:r',
      '*' + sid + ':(OI)(CI)F',
    ]);
  }
  return directory;
}
