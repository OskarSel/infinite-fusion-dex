@echo off
echo Otwieram http://localhost:8000 (zamknij to okno, aby zatrzymac serwer)
start http://localhost:8000
python -m http.server 8000
