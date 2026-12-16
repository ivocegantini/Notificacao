#!/usr/bin/env bash
# Primeira subida: cria os containers (RabbitMQ e MariaDB) e aguarda ficarem saudáveis.
# Em volume novo, o MariaDB executa o database.sql automaticamente.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose up -d --wait
echo
echo "Ambiente no ar."
echo "  MariaDB:  localhost:3306 (root/root ou notificacao/notificacao)"
echo "  RabbitMQ: http://localhost:15672"
