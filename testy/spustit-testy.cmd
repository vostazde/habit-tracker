@echo off
rem ==============================================================
rem  Habit tracker - testy pravidel (app/pravidla.js) v prohlizeci
rem  Spusti maly webovy server nad celou slozkou projektu (port 8010)
rem  a otevre stranku s testy. Ukonceni: zavrit toto okno.
rem ==============================================================

cd /d "%~dp0.."

start "" /b powershell -NoProfile -Command "Start-Sleep 2; Start-Process 'http://localhost:8010/testy/pravidla.html'"

echo Testy bezi na http://localhost:8010/testy/pravidla.html  (zavrenim okna server vypnes)
python -m http.server 8010 --bind 127.0.0.1
