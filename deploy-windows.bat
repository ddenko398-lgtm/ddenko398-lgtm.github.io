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
  echo This folder is not connected to Git yet.
  echo Run: git init ^&^& git branch -M main ^&^& git remote add origin https://github.com/ddenko398-lgtm/ddenko398-lgtm.github.io.git
  pause
  exit /b 1
)

echo Pulling any apps published from the website...
git pull --rebase --autostash origin main
if errorlevel 1 (
  echo Pull failed. Resolve any conflict and try again.
  pause
  exit /b 1
)

echo Staging and pushing site updates to GitHub...
git add -A
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "Update site"
  git push origin main
  if errorlevel 1 (
    echo Push failed.
    pause
    exit /b 1
  )
  echo Pushed! GitHub Actions is now building and deploying your site (~40 sec).
) else (
  echo Nothing changed to push.
)

pause
