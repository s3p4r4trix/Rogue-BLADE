#!/usr/bin/env node
import { spawn, execSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const DEFAULT_PORT = 4299;
const DEFAULT_RUN_ID = 'default';
const EVIDENCE_ROOT = '/tmp/rogue-blade-verify-evidence';

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    }
  }
  return { command, flags };
}

function getStatePath(runId) {
  return `/tmp/rogue-blade-verify-${runId}.json`;
}

function getEvidenceDir(runId) {
  return path.join(EVIDENCE_ROOT, runId);
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isPortListening(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(1000);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => {
      resolve(false);
    });
  });
}

function getGitSha() {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

async function fetchAppHtml(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
  const html = await response.text();
  return { status: response.status, html };
}

function isAppReadyHtml(status, html) {
  return status === 200 && html.includes('<title>RogueBlade</title>') && html.includes('<app-root>');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function killPidOrGroup(pid, signal) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // Already exited
    }
  }
}

async function cmdServe(flags) {
  const port = Number(flags.port || DEFAULT_PORT);
  const runId = String(flags['run-id'] || DEFAULT_RUN_ID);
  const statePath = getStatePath(runId);
  const evidenceDir = getEvidenceDir(runId);
  const url = `http://127.0.0.1:${port}`;

  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error(`[verify-ctl] Invalid port: ${flags.port}`);
    process.exit(1);
  }

  if (await isPortListening(port)) {
    console.error(`[verify-ctl] Port 127.0.0.1:${port} is already in use. Refusing to double-drive.`);
    process.exit(1);
  }

  mkdirSync(evidenceDir, { recursive: true });
  const gitSha = getGitSha();

  const child = spawn('npx', ['ng', 'serve', '--host', '127.0.0.1', '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true
  });

  let recentOutput = '';
  child.stdout.on('data', (chunk) => {
    recentOutput = (recentOutput + chunk.toString()).slice(-4000);
  });
  child.stderr.on('data', (chunk) => {
    recentOutput = (recentOutput + chunk.toString()).slice(-4000);
  });

  let childExited = false;
  child.on('exit', (code) => {
    childExited = true;
    if (!existsSync(statePath)) {
      console.error(`[verify-ctl] ng serve exited prematurely (code=${code}):\n${recentOutput}`);
    }
  });

  const cleanupOnSignal = () => {
    killPidOrGroup(child.pid, 'SIGTERM');
    if (existsSync(statePath)) {
      try {
        unlinkSync(statePath);
      } catch {
        // Ignore
      }
    }
    process.exit(0);
  };

  process.on('SIGTERM', cleanupOnSignal);
  process.on('SIGINT', cleanupOnSignal);

  const deadline = Date.now() + 45000;
  let ready = false;
  while (Date.now() < deadline && !childExited) {
    try {
      const { status, html } = await fetchAppHtml(url);
      if (isAppReadyHtml(status, html)) {
        ready = true;
        break;
      }
    } catch {
      // Server still compiling
    }
    await sleep(500);
  }

  if (!ready) {
    killPidOrGroup(child.pid, 'SIGKILL');
    console.error(`[verify-ctl] Timed out waiting for ${url} to become ready.\n${recentOutput}`);
    process.exit(1);
  }

  const state = {
    runId,
    wrapperPid: process.pid,
    serverPid: child.pid,
    port,
    url,
    gitSha,
    evidenceDir,
    startedAt: new Date().toISOString()
  };
  writeFileSync(statePath, JSON.stringify(state, null, 2));

  console.log(
    `[verify-ctl] READY ${url} runId=${runId} wrapperPid=${process.pid} serverPid=${child.pid} evidenceDir=${evidenceDir}`
  );

  // Keep wrapper alive until signaled
  await new Promise(() => {});
}

async function cmdDoctor(flags) {
  const runId = String(flags['run-id'] || DEFAULT_RUN_ID);
  const statePath = getStatePath(runId);

  if (!existsSync(statePath)) {
    console.error(JSON.stringify({ ok: false, error: `Missing state file: ${statePath}` }, null, 2));
    process.exit(1);
  }

  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  const wrapperAlive = isPidAlive(state.wrapperPid);
  const serverAlive = isPidAlive(state.serverPid);
  const currentGitSha = getGitSha();
  const gitShaMatches = currentGitSha === state.gitSha;
  const evidenceExists = existsSync(state.evidenceDir);

  let httpStatus = 0;
  let htmlValid = false;
  let fetchError = null;
  try {
    const res = await fetchAppHtml(state.url);
    httpStatus = res.status;
    htmlValid = isAppReadyHtml(res.status, res.html);
  } catch (err) {
    fetchError = err instanceof Error ? err.message : String(err);
  }

  const ok = wrapperAlive && serverAlive && gitShaMatches && evidenceExists && htmlValid;
  const report = {
    ok,
    runId: state.runId,
    url: state.url,
    port: state.port,
    wrapperPid: state.wrapperPid,
    wrapperAlive,
    serverPid: state.serverPid,
    serverAlive,
    gitSha: state.gitSha,
    currentGitSha,
    gitShaMatches,
    httpStatus,
    htmlValid,
    fetchError,
    evidenceDir: state.evidenceDir,
    evidenceExists
  };

  console.log(JSON.stringify(report, null, 2));
  process.exit(ok ? 0 : 1);
}

function cmdRecordEvidence(flags) {
  const runId = String(flags['run-id'] || DEFAULT_RUN_ID);
  const feature = String(flags.feature || '');
  const entry = String(flags.entry || '');
  const summary = String(flags.summary || '');
  const screenshot = flags.screenshot ? String(flags.screenshot) : null;
  const viewport = flags.viewport ? String(flags.viewport) : null;

  if (!feature || !entry || !summary) {
    console.error(
      '[verify-ctl] record-evidence requires --feature, --entry, and --summary.'
    );
    process.exit(1);
  }

  const evidenceDir = getEvidenceDir(runId);
  mkdirSync(evidenceDir, { recursive: true });

  let copiedScreenshot = null;
  if (screenshot && existsSync(screenshot)) {
    const baseName = `${feature}-${Date.now()}${path.extname(screenshot) || '.png'}`;
    const dest = path.join(evidenceDir, baseName);
    copyFileSync(screenshot, dest);
    copiedScreenshot = dest;
  }

  const proofPath = path.join(evidenceDir, 'proof.json');
  let records = [];
  if (existsSync(proofPath)) {
    try {
      records = JSON.parse(readFileSync(proofPath, 'utf8'));
      if (!Array.isArray(records)) records = [];
    } catch {
      records = [];
    }
  }

  const record = {
    recordedAt: new Date().toISOString(),
    runId,
    feature,
    entryPoint: entry,
    viewport,
    summary,
    screenshot: copiedScreenshot
  };
  records.push(record);
  writeFileSync(proofPath, JSON.stringify(records, null, 2));

  console.log(JSON.stringify({ proofPath, copiedScreenshot, record }, null, 2));
}

async function cmdStop(flags) {
  const runId = String(flags['run-id'] || DEFAULT_RUN_ID);
  const statePath = getStatePath(runId);

  if (!existsSync(statePath)) {
    console.log(
      JSON.stringify({ stopped: false, message: `No active state file at ${statePath}` }, null, 2)
    );
    return;
  }

  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  killPidOrGroup(state.serverPid, 'SIGTERM');
  if (isPidAlive(state.wrapperPid) && state.wrapperPid !== process.pid) {
    try {
      process.kill(state.wrapperPid, 'SIGTERM');
    } catch {
      // Already exited
    }
  }

  const waitDeadline = Date.now() + 5000;
  while (Date.now() < waitDeadline) {
    if (!isPidAlive(state.serverPid) && !isPidAlive(state.wrapperPid)) break;
    await sleep(200);
  }

  if (isPidAlive(state.serverPid)) {
    killPidOrGroup(state.serverPid, 'SIGKILL');
  }
  if (isPidAlive(state.wrapperPid) && state.wrapperPid !== process.pid) {
    try {
      process.kill(state.wrapperPid, 'SIGKILL');
    } catch {
      // Ignore
    }
  }

  try {
    unlinkSync(statePath);
  } catch {
    // Ignore
  }

  const evidenceFiles = existsSync(state.evidenceDir) ? readdirSync(state.evidenceDir) : [];
  console.log(
    JSON.stringify(
      {
        stopped: true,
        runId,
        removedStateFile: statePath,
        evidenceDir: state.evidenceDir,
        survivingEvidenceFiles: evidenceFiles
      },
      null,
      2
    )
  );
}

const { command, flags } = parseArgs(process.argv.slice(2));

switch (command) {
  case 'serve':
    await cmdServe(flags);
    break;
  case 'doctor':
    await cmdDoctor(flags);
    break;
  case 'record-evidence':
    cmdRecordEvidence(flags);
    break;
  case 'stop':
    await cmdStop(flags);
    break;
  default:
    console.error(
      'Usage: verify-ctl.mjs <serve|doctor|record-evidence|stop> [--port 4299] [--run-id default]'
    );
    process.exit(1);
}
