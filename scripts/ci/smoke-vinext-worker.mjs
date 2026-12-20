import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

const PORT = Number(process.env.VINEXT_SMOKE_PORT || 4173);
const HOST = '127.0.0.1';
const BASE_URL = `http://${HOST}:${PORT}`;
const D1_DATABASE_ID = '3f932444-6b5e-4fe4-b7a0-a0a36c96327b';
const STARTUP_TIMEOUT_MS = 45_000;

function resolveBin(name) {
  const ext = process.platform === 'win32' ? '.cmd' : '';
  return path.resolve(process.cwd(), 'node_modules', '.bin', `${name}${ext}`);
}

function resolveSpawn(command, args) {
  if (process.platform === 'win32') {
    return {
      bin: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/c', command, ...args],
    };
  }
  return { bin: command, args };
}

function runCommand(command, args, label) {
  const target = resolveSpawn(command, args);
  const result = spawnSync(target.bin, target.args, {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: process.env,
  });
  if (result.error) {
    throw new Error(`${label} failed to spawn: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} exited with code ${result.status}`);
  }
}

function terminateTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

async function waitForHealth(child, logs) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`vite preview exited early with code ${child.exitCode}\n${logs.join('')}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.status === 200) return;
    } catch {
      // Server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${BASE_URL}/api/health after ${STARTUP_TIMEOUT_MS}ms\n${logs.join('')}`);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`workerd smoke assertion failed: ${message}`);
  }
}

async function runAssertions() {
  // 1. /api/health (executes real D1 SELECT 1 inside workerd)
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert(healthRes.status === 200, `/api/health expected 200, got ${healthRes.status}`);
  const healthJson = await healthRes.json();
  assert(healthJson?.status === 'ok', `/api/health expected { status: "ok" }, got ${JSON.stringify(healthJson)}`);
  const cacheControl = healthRes.headers.get('cache-control') || '';
  assert(cacheControl.includes('no-store'), `/api/health missing no-store cache-control (got "${cacheControl}")`);

  // 2. Homepage (exercises VINEXT_KV_CACHE + D1 SSR queries)
  const homeRes = await fetch(`${BASE_URL}/`);
  assert(homeRes.status === 200, `/ expected 200, got ${homeRes.status}`);
  const homeHtml = await homeRes.text();
  assert(homeHtml.includes('<main'), '/ HTML missing <main landmark');

  // 3. Courses catalog page
  const coursesRes = await fetch(`${BASE_URL}/courses`);
  assert(coursesRes.status === 200, `/courses expected 200, got ${coursesRes.status}`);
  const coursesHtml = await coursesRes.text();
  assert(coursesHtml.includes('<main'), '/courses HTML missing <main landmark');

  // 4. Login page
  const loginRes = await fetch(`${BASE_URL}/login`);
  assert(loginRes.status === 200, `/login expected 200, got ${loginRes.status}`);
  const loginHtml = await loginRes.text();
  assert(loginHtml.includes('type="email"') && loginHtml.includes('type="password"'), '/login missing email/password inputs');

  // 5. Unauthenticated /admin redirects to /login?error=unauthorized
  const adminRes = await fetch(`${BASE_URL}/admin`, { redirect: 'manual' });
  assert(
    [302, 303, 307, 308].includes(adminRes.status),
    `/admin expected redirect status, got ${adminRes.status}`,
  );
  const adminLocation = adminRes.headers.get('location') || '';
  assert(
    adminLocation.includes('/login?error=unauthorized'),
    `/admin redirect location expected /login?error=unauthorized, got "${adminLocation}"`,
  );

  // 6. /api/courses JSON contract
  const apiCoursesRes = await fetch(`${BASE_URL}/api/courses`);
  assert(apiCoursesRes.status === 200, `/api/courses expected 200, got ${apiCoursesRes.status}`);
  const apiCoursesJson = await apiCoursesRes.json();
  assert(Array.isArray(apiCoursesJson?.courses), '/api/courses missing courses array');
  assert(
    apiCoursesJson?.pagination && typeof apiCoursesJson.pagination === 'object',
    '/api/courses missing pagination object',
  );

  // 7. /api/bundles JSON contract
  const apiBundlesRes = await fetch(`${BASE_URL}/api/bundles`);
  assert(apiBundlesRes.status === 200, `/api/bundles expected 200, got ${apiBundlesRes.status}`);
  const apiBundlesJson = await apiBundlesRes.json();
  assert(Array.isArray(apiBundlesJson?.bundles), '/api/bundles missing bundles array');

  // 8. /sitemap.xml XML contract
  const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`);
  assert(sitemapRes.status === 200, `/sitemap.xml expected 200, got ${sitemapRes.status}`);
  const sitemapXml = await sitemapRes.text();
  assert(sitemapXml.includes('<urlset'), '/sitemap.xml missing <urlset root element');

  console.log('Cloudflare Workers (workerd) smoke passed: /api/health, /, /courses, /login, /admin redirect, /api/courses, /api/bundles, /sitemap.xml');
}

async function main() {
  console.log('Applying drizzle-d1 migrations to local Cloudflare Miniflare D1 state...');
  runCommand(
    resolveBin('cf'),
    ['d1', 'migrations', 'apply', D1_DATABASE_ID, '--dir', 'drizzle-d1', '--local'],
    'cf d1 migrations apply --local',
  );

  const logs = [];
  const preview = resolveSpawn(
    resolveBin('vite'),
    ['preview', '--host', HOST, '--port', String(PORT), '--strictPort'],
  );
  const child = spawn(preview.bin, preview.args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      AUTH_SECRET: process.env.AUTH_SECRET || 'ci-workerd-smoke-secret-placeholder',
      NEXTAUTH_URL: BASE_URL,
      NEXT_PUBLIC_APP_URL: BASE_URL,
    },
  });

  child.stdout?.on('data', (chunk) => logs.push(chunk.toString()));
  child.stderr?.on('data', (chunk) => logs.push(chunk.toString()));

  try {
    await waitForHealth(child, logs);
    await runAssertions();
  } catch (error) {
    console.error('workerd preview logs:\n' + logs.join(''));
    throw error;
  } finally {
    terminateTree(child);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
