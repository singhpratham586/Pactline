@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto node_missing
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=16)?0:1)"
if errorlevel 1 goto node_missing
if not exist "node_modules\next\dist\bin\next" (
  echo Installing the dependencies listed in pnpm-lock.yaml...
  call npx --yes pnpm@10.11.0 install --frozen-lockfile
  if errorlevel 1 goto problem
)
node scripts/launch.mjs
if errorlevel 1 goto problem
exit /b 0
:node_missing
echo Install Node.js 22.16 or later, then start Pactline again.
pause
exit /b 1
:problem
echo Check the error above. Setup and troubleshooting are in README.md.
pause
exit /b 1
