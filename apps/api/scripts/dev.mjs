import { execSync, spawn } from 'node:child_process';

// Initial build so dist/main.js exists before starting node --watch
execSync('npx tsc -p tsconfig.build.json', { stdio: 'inherit' });

const tscWatch = spawn('npx', ['tsc', '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'], {
  stdio: 'inherit',
});

const nodeWatch = spawn('node', ['--watch', 'dist/main.js'], {
  stdio: 'inherit',
});

function shutdown(signal) {
  tscWatch.kill(signal);
  nodeWatch.kill(signal);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
