@echo off
setlocal
cd /d "%~dp0"

where git >nul 2>nul
if errorlevel 1 (
  echo Git is not installed. Install Git for Windows or push via GitHub Desktop.
  pause
  exit /b 1
)

if not exist ".git" (
  echo ERROR: This folder does not contain a .git repository.
  echo Make sure you copied the extracted files directly into your cloned ddenko398-lgtm.github.io folder.
  pause
  exit /b 1
)

for /f "delims=" %%i in ('git config user.name') do set GIT_NAME=%%i
if "%GIT_NAME%"=="" (
  git config user.name "ddenko398-lgtm"
)

for /f "delims=" %%i in ('git config user.email') do set GIT_EMAIL=%%i
if "%GIT_EMAIL%"=="" (
  git config user.email "undergroundmethods1@gmail.com"
)

echo Pulling any apps published from the website...
git pull --rebase --autostash origin main
if errorlevel 1 (
  echo Pull failed. Resolve any conflict and try again.
  pause
  exit /b 1
)

echo Staging site updates...
git add -A
git status --short

git diff --cached --quiet
if errorlevel 1 (
  git commit -m "Update site"
  if errorlevel 1 (
    echo Commit failed. See error message above.
    pause
    exit /b 1
  )
  git push origin main
  if errorlevel 1 (
    echo Push failed. See error message above.
    pause
    exit /b 1
  )
  echo Pushed! Check the Actions tab on GitHub - site updates in ~40 sec.
) else (
  echo Nothing changed in this folder to push.
  echo Make sure extracted files were placed directly here, not in a subfolder.
)

pause
