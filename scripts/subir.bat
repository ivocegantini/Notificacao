@echo off
REM Primeira subida: cria os containers (RabbitMQ e MariaDB) e aguarda ficarem saudaveis.
REM Em volume novo, o MariaDB executa o database.sql automaticamente.
setlocal
cd /d "%~dp0.."

docker compose up -d --wait
if errorlevel 1 exit /b 1

echo.
echo Ambiente no ar.
echo   MariaDB:  localhost:3306 (root/root ou notificacao/notificacao)
echo   RabbitMQ: http://localhost:15672
