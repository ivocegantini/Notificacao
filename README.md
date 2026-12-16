# 🔔 Sistema de Notificações

Sistema de envio de notificações em múltiplos canais, um tipo de solução muito usada em:

- Fintechs
- Marketplaces
- Redes sociais

## 📌 Sobre o projeto

O sistema envia notificações por:

- **E-mail**
- **Push**
- **Notificações no sistema** (em tempo real)

## 🛠️ Tecnologias

| Tecnologia | Uso |
| --- | --- |
| [Node.js](https://nodejs.org/) | Runtime da aplicação |
| [RabbitMQ](https://www.rabbitmq.com/) | Fila de mensagens |
| [Redis](https://redis.io/) | Cache e armazenamento em memória |
| [MariaDB](https://mariadb.org/) | Banco de dados relacional |
| [Socket.io](https://socket.io/) | Comunicação em tempo real |

## 🐳 Infraestrutura (Docker Compose)

O arquivo [`docker-compose.yml`](docker-compose.yml) sobe dois RabbitMQ (**loja** e **matrix**) e um banco **MariaDB**.

| Serviço | Imagem | AMQP / Conexão | Painel web | Usuário / senha padrão |
| --- | --- | --- | --- | --- |
| `rabbitmq-loja` | rabbitmq:4-management | `localhost:5672` | http://localhost:15672 | loja / loja |
| `rabbitmq-matrix` | rabbitmq:4-management | `localhost:5673` | http://localhost:15673 | matrix / matrix |
| `mariadb` | mariadb:11 | `localhost:3306` | — | notificacao / notificacao (root: root), banco `notificacao` |

- Cada RabbitMQ usa portas diferentes no host para não haver conflito.
- Os dados ficam em volumes nomeados, então persistem entre reinicializações.
- Todos os serviços têm healthcheck.
- As credenciais podem ser alteradas num arquivo `.env` (já ignorado pelo Git), sem editar o compose:

```env
RABBITMQ_LOJA_USER=loja
RABBITMQ_LOJA_PASS=loja
RABBITMQ_MATRIX_USER=matrix
RABBITMQ_MATRIX_PASS=matrix
MARIADB_ROOT_PASSWORD=root
MARIADB_DATABASE=notificacao
MARIADB_USER=notificacao
MARIADB_PASSWORD=notificacao
```

### Subindo os serviços

```bash
docker compose up -d
```

### Conectando com o `amqplib`

```js
amqp.connect('amqp://loja:loja@localhost:5672')     // loja
amqp.connect('amqp://matrix:matrix@localhost:5673') // matrix
```
