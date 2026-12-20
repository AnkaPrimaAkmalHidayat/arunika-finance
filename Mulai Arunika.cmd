@echo off
setlocal
cd /d "%~dp0"
title Arunika - Keuangan Perusahaan
set "PYTHONDONTWRITEBYTECODE=1"
python -c "import flask" >nul 2>&1
if errorlevel 1 (
  echo Python dan Flask diperlukan. Lihat PANDUAN.md untuk instalasi.
  pause
  exit /b 1
)
echo Biarkan jendela ini terbuka selama menggunakan Arunika.
echo Jika server sudah aktif, buka http://127.0.0.1:8765/
python -B app.py --open
if errorlevel 1 pause
endlocal
