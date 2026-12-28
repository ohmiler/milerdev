const { spawn } = require('node:child_process');
const { config } = require('dotenv');

config({ path: '.env.local', override: true, quiet: true });

const child = spawn(
  process.execPath,
  [require.resolve('next/dist/bin/next'), 'dev'],
  {
    cwd: process.cwd(),
    env: process.env,
    stdio: 'inherit',
  },
);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}

child.once('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  }

  process.exit(code ?? 1);
});
