@echo off
title Piyasa yapici - bu pencereyi kapatma
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js kurulu degil. https://nodejs.org adresinden kur, sonra bu dosyayi yeniden ac.
  pause
  exit /b 1
)
node -e "process.exit(+process.versions.node.split('.')[0]<24?1:0)"
if errorlevel 1 (
  echo Node.js surumu eski. 24 ya da ustu gerekli: https://nodejs.org
  pause
  exit /b 1
)
start "" http://localhost:4175
node piyasa-yapici\gozcu.js
pause
