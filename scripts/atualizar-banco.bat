@echo off
REM Recria o banco do zero a partir do database.sql.
REM ATENCAO: apaga todos os dados do MariaDB. O RabbitMQ nao e afetado.
setlocal
cd /d "%~dp0.."

if /i "%~1"=="-y" goto executar
set /p RESPOSTA=Isso vai APAGAR todos os dados do MariaDB. Continuar? [s/N] 
if /i not "%RESPOSTA%"=="s" (
  echo Cancelado.
  exit /b 1
)

:executar
docker compose rm -s -f mariadb
docker volume rm notificacao_mariadb_data >nul 2>&1
docker compose up -d --wait mariadb
if errorlevel 1 exit /b 1

echo.
echo Banco recriado a partir do database.sql.
