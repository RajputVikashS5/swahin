#!/usr/bin/env node
/**
 * Safe Backend Dev Runner
 * - Starts the backend server in the background
 * - Writes the process ID to backend/.pid
 * - Exits cleanly when called with --stop
 * - Exits with error if already running
 */
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PID_FILE = path.join(ROOT, 'backend', '.dev.pid');
const PORT = process.env.PORT || 3000;

function readPid() {
  try {
    return parseInt(fs.readFileSync(PID_FILE, 'utf8').trim(), 10);
  } catch {
    return null;
  }
}

function isProcessRunning(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function isPortAvailable() {
  try {
    const { execSync } = require('child_process');
    const output = execSync(`netstat -ano | findstr :${PORT} | findstr LISTENING`, { encoding: 'utf8' });
    return output.trim() === '';
  } catch {
    return true; // assume available if netstat fails
  }
}

function writePid(pid) {
  fs.writeFileSync(PID_FILE, String(pid), 'utf8');
}

function clearPid() {
  try {
    fs.unlinkSync(PID_FILE);
  } catch {}
}

async function main() {
  const mode = process.argv[2] || 'start';

  if (mode === 'stop') {
    const pid = readPid();
    if (pid && isProcessRunning(pid)) {
      process.kill(pid, 'SIGTERM');
      clearPid();
      console.log(`[backend-dev] Stopped backend (PID ${pid})`);
    } else {
      console.log('[backend-dev] No running backend process found.');
      clearPid();
    }
    return;
  }

  if (mode === 'status') {
    const pid = readPid();
    if (pid && isProcessRunning(pid)) {
      console.log(`[backend-dev] Backend is running (PID ${pid})`);
    } else {
      console.log('[backend-dev] Backend is not running.');
    }
    return;
  }

  // Default: start
  const pid = readPid();
  if (pid && isProcessRunning(pid)) {
    console.error(`[backend-dev] Backend is already running (PID ${pid}). Use "node dev/backend.mjs stop" first.`);
    process.exit(1);
  }

  // Check port availability
  const portFree = await isPortAvailable();
  if (!portFree) {
    console.error(`[backend-dev] Port ${PORT} is in use by another process. Investigate before starting.`);
    process.exit(1);
  }

  const backendDir = path.join(ROOT, 'backend');
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir,
    stdio: 'inherit',
    detached: true
  });

  writePid(child.pid);
  console.log(`[backend-dev] Started backend on port ${PORT} (PID ${child.pid})`);
  console.log(`[backend-dev] Use "node dev/backend.mjs stop" to stop it.`);
  console.log(`[backend-dev] Use "node dev/backend.mjs status" to check.`);

  // Exit without keeping the parent process alive
  process.exit(0);
}

main().catch(e => {
  console.error(e.message);
  process.exit(1);
});