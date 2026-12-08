@echo off
if not exist .env (
  echo First copy .env.example to .env and set ADMIN_PASSWORD and SESSION_SECRET.
  pause
  exit /b 1
)
if not exist node_modules call npm install
npm start
