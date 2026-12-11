/**
 * Public tunnel for local PaperFlow / PDFTailor.
 *
 * Exposes http://localhost:4200 (Angular + /api proxy → :4000) via Cloudflare
 * Quick Tunnel so both frontend and API are reachable on one public URL.
 *
 * Prerequisites:
 *   1. API running on :4000  →  npm run dev:api
 *   2. Web running on :4200  →  npm run dev:web  (or npm run serve:prod)
 *   3. cloudflared on PATH   →  https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/
 *
 * Usage:
 *   npm run tunnel
 *   npm run tunnel -- --port 4200
 *   npm run tunnel -- --skip-checks
 */

import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import process from 'node:process';

const args = process.argv.slice(2);
const skipChecks = args.includes('--skip-checks');
const portFlagIndex = args.indexOf('--port');
const PORT = portFlagIndex >= 0 && args[portFlagIndex + 1]
  ? Number(args[portFlagIndex + 1])
  : Number(process.env.TUNNEL_PORT || 4200);
const LOCAL_ORIGIN = `http://localhost:${PORT}`;
const API_HEALTH = 'http://127.0.0.1:4000/api/v1/health';

function printUsageBanner() {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║  PDFTailor public tunnel (Cloudflare Quick Tunnel)       ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log(`  Target:  ${LOCAL_ORIGIN}  (web + /api → :4000)`);
  console.log('  Tip:     Keep `npm run dev` (or serve:prod) running first.');
  console.log('');
}

function requestJson(url, { method = 'GET', timeoutMs = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode || 0, body, headers: res.headers });
      });
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timed out requesting ${url}`));
    });
    req.on('error', reject);
    req.end();
  });
}

async function ensureLocalStack() {
  console.log('Checking local stack…');

  try {
    const web = await requestJson(LOCAL_ORIGIN);
    if (web.status < 200 || web.status >= 500) {
      throw new Error(`Web responded with HTTP ${web.status}`);
    }
    console.log(`  ✓ Web  ${LOCAL_ORIGIN}  →  HTTP ${web.status}`);
  } catch (err) {
    console.error(`  ✗ Web  ${LOCAL_ORIGIN} is not reachable.`);
    console.error(`    ${err.message}`);
    console.error('    Start it with:  npm run dev   (or npm run dev:web)');
    process.exit(1);
  }

  try {
    const health = await requestJson(API_HEALTH);
    if (health.status !== 200) {
      throw new Error(`Health endpoint returned HTTP ${health.status}`);
    }
    let libre = null;
    try {
      libre = JSON.parse(health.body)?.data?.libreOfficeAvailable;
    } catch {
      // ignore parse issues — status 200 is enough to proceed
    }
    const libreNote = typeof libre === 'boolean' ? ` · libreOfficeAvailable=${libre}` : '';
    console.log(`  ✓ API  ${API_HEALTH}  →  HTTP 200${libreNote}`);
  } catch (err) {
    console.error(`  ✗ API  ${API_HEALTH} is not reachable.`);
    console.error(`    ${err.message}`);
    console.error('    Start it with:  npm run dev   (or npm run dev:api)');
    process.exit(1);
  }

  console.log('');
}

function resolveCloudflared() {
  const candidates = process.platform === 'win32'
    ? ['cloudflared.exe', 'cloudflared']
    : ['cloudflared'];

  for (const bin of candidates) {
    try {
      execFileSync(bin, ['--version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

function startTunnel(bin) {
  const tunnelArgs = [
    'tunnel',
    '--url', LOCAL_ORIGIN,
    '--http-host-header', `localhost:${PORT}`
  ];

  console.log(`Starting: ${bin} ${tunnelArgs.join(' ')}`);
  console.log('Waiting for public URL… (Ctrl+C to stop)\n');

  const child = spawn(bin, tunnelArgs, {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32'
  });

  let announcedUrl = null;

  const maybeAnnounce = (chunk) => {
    const text = chunk.toString();
    process.stdout.write(text);

    if (announcedUrl) return;
    const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (!match) return;

    announcedUrl = match[0];
    console.log('');
    console.log('────────────────────────────────────────────────────────');
    console.log(`  Public URL:  ${announcedUrl}`);
    console.log(`  Health:      ${announcedUrl}/api/v1/health`);
    console.log('────────────────────────────────────────────────────────');
    console.log('  Share the Public URL. Frontend and /api share this host.');
    console.log('');
  };

  child.stdout.on('data', maybeAnnounce);
  child.stderr.on('data', maybeAnnounce);

  child.on('error', (err) => {
    console.error(`Failed to start cloudflared: ${err.message}`);
    process.exit(1);
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      console.log(`\nTunnel stopped (${signal}).`);
      process.exit(0);
    }
    process.exit(code ?? 1);
  });

  const shutdown = () => {
    try { child.kill('SIGINT'); } catch { /* ignore */ }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

async function main() {
  printUsageBanner();

  if (!skipChecks) {
    await ensureLocalStack();
  } else {
    console.log('Skipping local health checks (--skip-checks).\n');
  }

  const bin = resolveCloudflared();
  if (!bin) {
    console.error('cloudflared was not found on PATH.');
    console.error('Install: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/');
    console.error('Windows: winget install Cloudflare.cloudflared');
    process.exit(1);
  }

  startTunnel(bin);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
