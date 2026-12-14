// Single-command dev runner: starts the backend API and the frontend dev server
// together and keeps them alive. Ctrl+C shuts both down.
//
//   backend  -> node backend/server.js            (http://localhost:3000)
//   frontend -> vite (React SPA) in frontend/     (http://localhost:5173, proxies /api to backend)
//
// Uses only Node's built-in child_process — no extra packages required.
const { spawn } = require('child_process');
const path = require('path');

const root = __dirname;

const tasks = [
  { name: 'backend',  cwd: path.join(root, 'backend'),  args: ['server.js'] },
  { name: 'frontend', cwd: path.join(root, 'frontend'), args: ['node_modules/vite/bin/vite.js'] }
];

const children = [];

function start(task) {
  const child = spawn(process.execPath, task.args, {
    cwd: task.cwd,
    env: process.env,
    stdio: 'inherit'
  });
  children.push(child);
  child.on('exit', (code) => {
    console.log(`[dev] ${task.name} exited (code ${code}) — stopping the others.`);
    stop(code || 0);
  });
}

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  children.forEach((c) => c.kill());
  process.exit(code);
}

tasks.forEach(start);

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
