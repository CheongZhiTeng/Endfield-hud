@echo off
setlocal
cd /d "%~dp0" || exit /b 1
echo Endfield HUD Phase 9 - Desktop Chrome and Node.js 24 required
echo Use your primary display at native resolution, 100%% scale, Chrome acceleration ON.
echo 1. 1080p 60 Hz  quick CSS + WebGL2
echo 2. 1440p 120 Hz quick CSS + WebGL2
echo 3. 1080p 60 Hz  full four-renderer test (over 3 hours)
echo 4. 1440p 120 Hz full four-renderer test (over 3 hours)
echo 5. 4K 60 Hz     CSS stress (over 30 minutes)
choice /C 12345 /M "Select test"
set "pick=%errorlevel%"
if %pick% GTR 5 goto failed
if %pick% LSS 1 goto failed
set "width=1920"
if "%pick%"=="2" set "width=2560"
if "%pick%"=="4" set "width=2560"
if "%pick%"=="5" set "width=3840"
set "suite=quick"
set "modes=--pair --layers --trace --raw"
if %pick% GEQ 3 set "suite=full"
if %pick% GEQ 3 set "modes=--compare --layers --trace --raw"
if "%pick%"=="5" set "suite=stress"
if "%pick%"=="5" set "modes=--renderer=css"
node -e "process.exit(process.versions.node.split('.')[0]==='24'?0:1)"
if errorlevel 1 goto failed
if not exist node_modules\vite\package.json (
  call npm ci --ignore-scripts --include=dev --no-audit --no-fund
  if errorlevel 1 goto failed
)
:filename
set "result=GPU-%width%-%suite%-%RANDOM%.json"
if exist "%result%" goto filename
echo Results will be saved to %result%
node benchmark.mjs --hardware --width=%width% --suite=%suite% %modes% --json=%result%
if errorlevel 1 goto failed
echo Sampling finished. Review %result% alongside actual presentation data.
pause
exit /b 0
:failed
echo Check the log above and GPU-README.md before retrying.
pause
exit /b 1
