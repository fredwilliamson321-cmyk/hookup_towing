@echo off
setlocal

echo.
echo Hook Up Towing - clean local start
echo ==================================

if not exist package.json (
  echo ERROR: package.json was not found. Open this BAT file from the project folder.
  pause
  exit /b 1
)

if not exist .env.local (
  echo.
  echo IMPORTANT: .env.local is missing.
  echo Create .env.local first and add:
  echo NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
  echo NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
  echo SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
  echo.
  pause
  exit /b 1
)

echo Removing old Next.js cache...
if exist .next rmdir /s /q .next

echo Installing dependencies...
npm install
if errorlevel 1 pause & exit /b 1

echo Starting local server...
npm run dev
pause
