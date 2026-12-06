@echo off
title Preview Tampilan Android - Inventori MAN 4 Sukabumi
cd /d "%~dp0app\src\main\assets\www"

echo.
echo Menjalankan preview tampilan Android di http://127.0.0.1:8088 ...
echo (Tips: tekan F12 lalu Ctrl+Shift+M di Chrome untuk melihat ukuran layar HP)
echo.

python -c "import sys" >nul 2>nul
if %errorlevel%==0 (
    start "" "http://127.0.0.1:8088"
    python -m http.server 8088 --bind 127.0.0.1
    goto :end
)

py -3 -c "import sys" >nul 2>nul
if %errorlevel%==0 (
    start "" "http://127.0.0.1:8088"
    py -3 -m http.server 8088 --bind 127.0.0.1
    goto :end
)

start "" "%~dp0app\src\main\assets\www\index.html"

:end
echo.
pause
