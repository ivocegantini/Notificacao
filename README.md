# 🔔 Sistema de Notificações

Projeto que processa tarefas de forma assíncrona e notifica os usuários **em tempo real** no navegador. Esse tipo de solução é comum em fintechs, marketplaces e redes sociais.

O usuário envia uma tarefa pela página, ela entra em uma fila do RabbitMQ e o servidor avisa todos os navegadores conectados sobre cada etapa do processamento.

> **Estado atual:** as notificações no sistema (em tempo real) estão funcionando. Os canais de **e-mail** e **push** fazem parte da proposta do projeto, mas ainda não foram implementados. O processamento das tarefas é simulado.

## ⚙️ Como funciona

```mermaid
sequenceDiagram
    participant C as Cliente (navegador)
    participant S as Servidor (Node.js)
    participant R as RabbitMQ (fila "tarefas")
    C->>S: enviar_tarefa (Socket.IO)
    S->>R: publica a tarefa
    R->>S: entrega a tarefa
    S-->>C: notificacoes: "Iniciando processamento"
    loop 1 a 5 vezes, com pausa de 1s
        S-->>C: notificacoes: "Processando"
    end
    S-->>C: notificacoes: "Finalizado processamento"
    S->>R: ack (confirma a mensagem)
```

- As notificações vão para **todos** os clientes conectados, não só para quem enviou a tarefa.
- A fila é durável e as mensagens são persistentes. A tarefa só sai da fila depois de processada.
- Se o RabbitMQ não estiver disponível quando o servidor inicia, ele tenta conectar de novo a cada 5 segundos.

## 🛠️ Tecnologias

| Tecnologia | Uso |
| --- | --- |
| [Node.js](https://nodejs.org/) + [Express](https://expressjs.com/) | Servidor |
| [Socket.IO](https://socket.io/) | Comunicação em tempo real |
| [RabbitMQ](https://www.rabbitmq.com/) | Fila de mensagens |
| [Vite](https://vite.dev/) | Servidor de desenvolvimento e build do cliente |
| [Vitest](https://vitest.dev/) | Testes |

## 📁 Estrutura

```text
├── cliente/             # Página web (Vite + socket.io-client)
├── server/              # Servidor Express + Socket.IO + RabbitMQ
├── scripts/             # Scripts auxiliares do Docker
└── docker-compose.yml   # RabbitMQ
```

## 🚀 Como iniciar

### Pré-requisitos

- Node.js 22 (testado com a versão 22.24) e npm
- Docker com Docker Compose

### 1. Suba o RabbitMQ

Na raiz do projeto:

```bash
docker compose up -d --wait
```

| Acesso | Endereço | Usuário / senha padrão |
| --- | --- | --- |
| AMQP | `localhost:5672` | loja / loja |
| Painel web | http://localhost:15672 | loja / loja |

Para usar outras credenciais, crie um `.env` na raiz com `RABBITMQ_DEFAULT_USER` e `RABBITMQ_DEFAULT_PASS` antes da primeira subida.

### 2. Configure as variáveis de ambiente

Os arquivos `.env` não são versionados, então é preciso criá-los.

`server/.env`:

```env
PORT=3300
ORIGIN=http://localhost:5173
RABBITMQ_URL=amqp://loja:loja@localhost:5672
```

`cliente/.env`:

```env
SOCKET_SERVER_URL=http://localhost:3300
```

| Variável | Descrição |
| --- | --- |
| `PORT` | Porta do servidor (padrão: `3000`) |
| `ORIGIN` | Origem permitida no CORS; aceita um único endereço (padrão: `http://localhost:5173`) |
| `RABBITMQ_URL` | Endereço do RabbitMQ, com usuário e senha |
| `SOCKET_SERVER_URL` | Endereço do servidor; a porta deve ser a mesma de `PORT` |

### 3. Inicie o servidor

```bash
cd server
npm install
npm run server
```

O terminal deve mostrar `Conectado ao RabbitMQ com sucesso.`

### 4. Inicie o cliente

Em outro terminal:

```bash
cd cliente
npm install
npm run dev
```

### 5. Teste

Abra http://localhost:5173 e clique em **Send**. As etapas do processamento aparecem na tela.

Para ver a notificação chegando a vários clientes, abra a página em mais de uma aba ou rode `npm run dev:2` (porta 5174) e `npm run dev:3` (porta 5175) em outros terminais. O servidor também tem uma página de teste própria em http://localhost:3300.

### Parando o ambiente

Encerre o servidor e o cliente com `Ctrl+C` e, na raiz, rode:

```bash
docker compose down      # mantém os dados do RabbitMQ
docker compose down -v   # apaga também os dados
```

## 🧪 Testes

Os testes não precisam do RabbitMQ no ar. Rode os comandos dentro de `server/` ou de `cliente/`:

```bash
npm test                # executa os testes
npm run test:watch      # executa a cada alteração
npm run test:coverage   # gera o relatório em coverage/
```

Os detalhes, incluindo as vulnerabilidades conhecidas, estão nos relatórios do [servidor](server/test/RELATORIO-TESTES.md) e do [cliente](cliente/test/RELATORIO-TESTES.md). O projeto ainda não tem autenticação, então leia-os antes de usá-lo em produção.
