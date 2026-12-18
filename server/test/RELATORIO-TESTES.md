# Relatório de testes e cobertura — server

Gerado em 18/12/2026 com Vitest 5.1.2 e cobertura V8.

## Como executar

```bash
cd server
npm install
npm test               # executa os testes
npm run test:coverage  # executa os testes e gera o relatório de cobertura
```

O relatório de cobertura fica em `server/coverage/`:

- `coverage/index.html`: relatório navegável, linha a linha (abra no navegador)
- `coverage/lcov.info`: para Sonar, Codecov e ferramentas parecidas
- `coverage/coverage-summary.json`: resumo para máquinas e CI

Se a cobertura ficar abaixo de **80%** em linhas, statements, funções ou
branches, o comando falha (`thresholds` em `test/vitest.config.js`).

## Resultado da cobertura

| Arquivo   | Statements     | Branches     | Funções        | Linhas         |
|-----------|----------------|--------------|----------------|----------------|
| server.js | 100% (53/53)   | 100% (8/8)   | 100% (11/11)   | 100% (51/51)   |

**Testes:** 63, sendo 54 que passam e 9 `it.fails` que marcam vulnerabilidades conhecidas.

## Estratégia

- O `server.js` não foi alterado. Os testes o importam com mocks:
  - `amqplib` vira um canal falso que registra `sendToQueue` e `ack` e permite entregar mensagens à fila `tarefas`;
  - `node:http` é envolvido para obter a porta aleatória (`PORT=0`);
  - `socket.io` é envolvido para inspecionar as salas.
- Cada arquivo de teste roda em processo isolado (`pool: 'forks'`).
- Os clientes Socket.IO reais (`socket.io-client`) conectam no servidor de teste.
- O `.env` real nunca é usado: `test/setup.js` define um ambiente controlado.

| Arquivo | Escopo |
|---|---|
| `server.http.test.js` | Rotas HTTP, CORS, path traversal, limites de corpo e cabeçalhos |
| `server.socket.test.js` | `enviar_tarefa`, consumo da fila, salas, logs, payloads maliciosos |
| `server.rabbitmq-falha.test.js` | RabbitMQ fora do ar, sem ack falso, reconexão |
| `server.producao.test.js` | `NODE_ENV=production`, sem vazamento de stack trace |
| `server.config-padrao.test.js` | Valores padrão de `PORT` e `ORIGIN` |

## Mapeamento OWASP Top 10 (2021)

| Categoria | O que é verificado |
|---|---|
| A01 Broken Access Control | CORS restrito à origem configurada, nunca `*` (HTTP, preflight e handshake do socket.io). `server.js`, `.env`, `package.json` e `node_modules` não ficam expostos, mesmo com `../` e `%2e%2e`. O `socketId` publicado na fila não pode ser forjado pelo cliente. |
| A03 Injection | Payloads de XSS, quebra de JSON, SQL e NoSQL injection, caracteres de controle e unicode ficam encapsulados em `dados`, e a estrutura do JSON se mantém. Conteúdo malicioso vindo da fila é repassado como texto. |
| A04 Insecure Design | Corpo JSON acima de 100kb recebe 413. Mensagem socket acima de 1MB derruba o socket e não chega à fila. Sem RabbitMQ, a tarefa não é publicada nem confirmada ao cliente. |
| A05 Security Misconfiguration | JSON malformado recebe 400. Em produção, nenhum stack trace ou caminho interno vaza. Os padrões são seguros sem `.env`. |
| A08 Data Integrity Failures | Mensagem nula da fila (consumer cancelado) é ignorada sem `ack` e sem quebrar o servidor. Tentativa de prototype pollution via JSON não tem efeito. Filas são duráveis e mensagens persistentes. |
| A09 Logging & Monitoring | Conexão, erro de broker, conexão e desconexão de clientes ficam registradas. A URL do RabbitMQ (com senha) não é logada. |

## Vulnerabilidades conhecidas (testes `it.fails`)

Estes testes descrevem o comportamento seguro esperado e hoje falham, por isso
estão marcados com `it.fails` e a suíte continua verde. Quando o código for
corrigido, o Vitest acusa o teste e basta remover o `.fails`.

| Teste | Categoria | Recomendação |
|---|---|---|
| Expõe `X-Powered-By: Express` | A05 | `app.disable('x-powered-by')` ou `helmet` |
| Sem `X-Content-Type-Options`, `Content-Security-Policy` e `X-Frame-Options` | A05 | Usar `helmet()` |
| Stack trace exposto em erro de JSON fora de produção | A05 | Sempre rodar com `NODE_ENV=production` e usar um handler de erro próprio |
| Socket.IO aceita conexão sem autenticação | A07 | Middleware `io.use()` que valide um token (JWT ou sessão) |
| WebSocket aceita qualquer `Origin` (CSWSH) | A01 | Validar `origin` com `allowRequest` no `new Server()` |
| `entrar_sala` permite entrar na sala de qualquer usuário (IDOR) | A01 | Derivar o `userId` do token autenticado, não do cliente |
| `enviar_tarefa` aceita `null` ou tipos arbitrários | A04 | Validar o schema do payload (ex.: `zod`) antes de publicar |

Outros pontos observados que não viraram teste:

- **Sem rate limiting.** Um cliente pode inundar a fila `tarefas`. Sugestão: limitar eventos por socket.
- **`ORIGIN` com várias origens não funciona.** O `.env.exemple` traz `ORIGIN='http://localhost:5173', 'http://localhost:5174', ...`, mas o código usa `[ORIGIN]`, então a lista vira uma única string e nenhuma origem é aceita. Sugestão: `ORIGIN.split(',').map(s => s.trim())`.
- **Notificações vão para todos os clientes.** O `io.emit` envia o conteúdo de qualquer tarefa a todos os conectados, o que vaza dados entre usuários (A01). Sugestão: `io.to(socketId)` ou `io.to('user_<id>')`.
- **Muitos dados nos logs.** O `console.log` registra a mensagem AMQP completa e os dados do usuário. Sugestão: logs estruturados e sem dados sensíveis.
