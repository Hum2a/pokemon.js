import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const docsDir = fileURLToPath(new URL('..', import.meta.url));

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (!address || typeof address === 'string') {
        srv.close();
        reject(new Error('Could not allocate a local port.'));
        return;
      }
      const { port } = address;
      srv.close(() => resolve(port));
    });
  });
}

export interface DevServer {
  baseUrl: string;
  wsUrl: string;
  port: number;
  stop: () => Promise<void>;
}

export interface DevServerOptions {
  /** Extra Worker vars, passed as `wrangler dev --var KEY:VALUE`. */
  vars?: Record<string, string | number>;
}

/**
 * Starts a real local Cloudflare Worker (`wrangler dev`) with the Durable
 * Objects and assets configured in docs/wrangler.jsonc. Tests then talk to it
 * over real HTTP + WebSockets, exactly like the browser does.
 */
export async function startDevServer(options: DevServerOptions = {}): Promise<DevServer> {
  if (!existsSync(join(docsDir, 'dist', 'index.html'))) {
    throw new Error('docs/dist is missing. Run "npm run docs:build" before the battle tests.');
  }

  const wranglerPkg = require.resolve('wrangler/package.json');
  const wranglerBin = join(dirname(wranglerPkg), 'bin', 'wrangler.js');
  let port = await freePort();
  let inspectorPort = await freePort();
  while (inspectorPort === port) inspectorPort = await freePort();

  const persistDir = mkdtempSync(join(tmpdir(), 'pokemonjs-battle-test-'));
  let output = '';
  const varArgs = Object.entries(options.vars ?? {}).flatMap(([key, value]) => ['--var', `${key}:${value}`]);
  const child: ChildProcess = spawn(
    process.execPath,
    [
      wranglerBin,
      'dev',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--local',
      '--show-interactive-dev-session=false',
      '--log-level',
      'error',
      '--inspector-port',
      String(inspectorPort),
      '--persist-to',
      persistDir,
      ...varArgs,
    ],
    {
      cwd: docsDir,
      env: {
        ...process.env,
        CI: '1',
        WRANGLER_SEND_METRICS: 'false',
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        BROWSER: 'none',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    },
  );
  const append = (chunk: unknown) => {
    output = `${output}${String(chunk)}`.slice(-6000);
  };
  child.stdout?.on('data', append);
  child.stderr?.on('data', append);
  let exited: { code: number | null; signal: string | null } | null = null;
  const exitPromise = new Promise<void>((resolve) => {
    child.once('exit', (code, signal) => {
      exited = { code, signal };
      resolve();
    });
  });
  child.once('error', (err) => append(err));

  const baseUrl = `http://127.0.0.1:${port}`;
  const stop = async () => {
    if (exited) {
      rmSync(persistDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      return;
    }
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      try {
        process.kill(-child.pid!, 'SIGTERM');
      } catch {
        try {
          child.kill('SIGTERM');
        } catch {
          /* ignore */
        }
      }
    }
    await Promise.race([exitPromise, delay(5000)]);
    if (!exited) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else {
        try {
          process.kill(-child.pid!, 'SIGKILL');
        } catch {
          /* ignore */
        }
      }
      await Promise.race([exitPromise, delay(2000)]);
    }
    rmSync(persistDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };

  const deadline = Date.now() + 90000;
  let ready = false;
  while (Date.now() < deadline) {
    if (exited) {
      await stop();
      throw new Error(`wrangler dev exited before becoming ready:\n${output}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      /* not up yet */
    }
    await delay(200);
  }
  if (!ready) {
    await stop();
    throw new Error(`Timed out waiting for wrangler dev on port ${port}:\n${output}`);
  }

  return { baseUrl, wsUrl: `ws://127.0.0.1:${port}`, port, stop };
}
