@echo off
rem ==============================================================
rem  Habit tracker - spusteni appky na tomto PC (faze 3, bez GitHubu)
rem  1) spusti maly webovy server (Python) nad slozkou app
rem  2) za 2 s otevre appku v prohlizeci: http://localhost:8000
rem  Ukonceni: zavrit toto okno (nebo Ctrl+C).
rem ==============================================================

cd /d "%~dp0app"

rem Prohlizec otevrit az s malym zpozdenim, aby server uz bezel
start "" /b powershell -NoProfile -Command "Start-Sleep 2; Start-Process 'http://localhost:8000/'"

echo Appka bezi na http://localhost:8000  (toto okno nechej otevrene, zavrenim appku vypnes)
python -m http.server 8000 --bind 127.0.0.1
