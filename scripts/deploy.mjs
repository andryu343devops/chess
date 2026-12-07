import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const indexHtml = path.join(distDir, 'index.html');

if (!existsSync(indexHtml)) {
  console.log('dist/index.html not found — running build first...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const buildRes = spawnSync(npmCmd, ['run', 'build'], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  if (buildRes.status !== 0) {
    process.exit(buildRes.status ?? 1);
  }
}

const originUrl = execFileSync('git', ['remote', 'get-url', 'origin'], {
  cwd: rootDir,
  encoding: 'utf8',
}).trim();

if (!originUrl) {
  throw new Error('Could not resolve git origin remote URL.');
}

const tempDir = mkdtempSync(path.join(os.tmpdir(), 'chess-gh-pages-'));

try {
  console.log(`Copying dist/ to ${tempDir}...`);
  cpSync(distDir, tempDir, { recursive: true });

  const git = (args) => {
    execFileSync('git', args, { cwd: tempDir, stdio: 'inherit' });
  };

  git(['init', '-b', 'gh-pages']);
  git(['add', '-A']);
  git(['commit', '-m', 'Deploy chess app']);
  git(['push', '--force', originUrl, 'gh-pages:gh-pages']);

  console.log('\nSuccessfully deployed to gh-pages branch.');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
