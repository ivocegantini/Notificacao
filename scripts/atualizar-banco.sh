#!/usr/bin/env bash
# Recria o banco do zero a partir do database.sql.
# ATENÇÃO: apaga todos os dados do MariaDB. O RabbitMQ não é afetado.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${1:-}" != "-y" ]]; then
  read -r -p "Isso vai APAGAR todos os dados do MariaDB. Continuar? [s/N] " resposta
  [[ "$resposta" =~ ^[sS]$ ]] || { echo "Cancelado."; exit 1; }
fi

docker compose rm -s -f mariadb
docker volume rm notificacao_mariadb_data 2>/dev/null || true
docker compose up -d --wait mariadb
echo
echo "Banco recriado a partir do database.sql."
