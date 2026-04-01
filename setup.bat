@echo off
echo.
echo  ╔══════════════════════════════════════╗
echo  ║     TCGPlayer Lister — Setup         ║
echo  ╚══════════════════════════════════════╝
echo.

:: Check for Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
  echo [ERROR] Node.js not found. Download it from https://nodejs.org
  pause
  exit /b 1
)

echo [1/3] Installing dependencies...
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] npm install failed
  pause
  exit /b 1
)

:: Create .env from example if it doesn't exist
if not exist .env (
  echo [2/3] Creating .env from .env.example...
  copy .env.example .env
  echo.
  echo  ┌─────────────────────────────────────────────────┐
  echo  │  IMPORTANT: Edit .env and add your API keys!    │
  echo  │                                                 │
  echo  │  1. ANTHROPIC_API_KEY  → console.anthropic.com  │
  echo  │  2. TCGPLAYER_PUBLIC_KEY + TCGPLAYER_PRIVATE_KEY │
  echo  │     → developer.tcgplayer.com                  │
  echo  └─────────────────────────────────────────────────┘
  echo.
  echo Opening .env in Notepad...
  start notepad .env
) else (
  echo [2/3] .env already exists — skipping.
)

echo [3/3] Setup complete!
echo.
echo  To start the app:
echo    npm start
echo.
echo  Then open:  http://localhost:3001
echo.
pause
