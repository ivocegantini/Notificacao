# Relatório de testes e cobertura — cliente

Gerado em 18/12/2026 com Vitest 5.1.2, jsdom e cobertura V8.

## Como executar

```bash
cd cliente
npm install
npm test               # executa os testes
npm run test:coverage  # executa os testes e gera o relatório de cobertura
```

O relatório de cobertura fica em `cliente/coverage/`:

- `coverage/index.html`: relatório navegável (abra no navegador)
- `coverage/lcov.info`: para Sonar, Codecov e ferramentas parecidas
- `coverage/coverage-summary.json`: resumo para máquinas e CI

Se a cobertura ficar abaixo de **80%** em qualquer métrica, o comando falha
(`thresholds` em `test/vitest.config.js`).

## Resultado da cobertura

| Arquivo     | Statements   | Branches   | Funções    | Linhas       |
|-------------|--------------|------------|------------|--------------|
| src/main.js | 100% (19/19) | 100% (2/2) | 100% (2/2) | 100% (19/19) |

**Testes:** 24, sendo 23 que passam e 1 `it.fails` que marca uma vulnerabilidade conhecida.

O `vite.config.js` tem testes próprios (`test/vite.config.test.js`), mas o
Vitest exclui arquivos de configuração do Vite da instrumentação de cobertura.

## Estratégia

- O `src/main.js` não foi alterado.
- O `socket.io-client` é mockado: um socket falso registra `emit` e `on`, e o teste dispara o evento `notificacoes`.
- O DOM vem do `<body>` real do `index.html`, carregado no jsdom.
- O módulo é reimportado a cada teste (`vi.resetModules`) para que cada teste comece do zero.

| Arquivo | Escopo |
|---|---|
| `main.test.js` | Conexão, envio de tarefas, recebimento de notificações, XSS, `index.html` |
| `vite.config.test.js` | Proxy `/socket.io` com destino vindo do ambiente |

## Mapeamento OWASP Top 10 (2021)

| Categoria | O que é verificado |
|---|---|
| A02/A07 | O handshake e a configuração não carregam senhas, tokens ou segredos. |
| A03 Injection (XSS) | Cinco vetores de XSS (`<script>`, `onerror`, `<svg onload>`, `<iframe javascript:>`, `<a href=javascript:>`) recebidos do servidor são exibidos como texto via `textContent`, sem criar elementos nem executar código. A entrada do usuário é enviada como string, sem `eval`. |
| A04 Insecure Design | Campo vazio não é enviado. Um `clientOffset` único é gerado por envio. 500 notificações seguidas não quebram a página. |
| A05 Security Misconfiguration | A URL do servidor vem do ambiente. `ackTimeout` e `retries` têm limite. O submit padrão é impedido, então os dados não vão para a URL. O input tem `autocomplete="off"`. Não há scripts de terceiros. O proxy do Vite expõe apenas `/socket.io`. |
| A08 Data Integrity | Valores não-string do servidor (objeto, número, `null`) viram texto inofensivo. |

## Vulnerabilidades conhecidas (testes `it.fails`)

| Teste | Categoria | Recomendação |
|---|---|---|
| `index.html` sem Content-Security-Policy | A05 | Adicionar `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' ws: wss:">` ou enviar o CSP como cabeçalho |

Outro ponto observado: `import.meta.env.SOCKET_SERVER_URL` só é exposto pelo
Vite com o prefixo `VITE_` (ou com `envPrefix`). No build atual o valor chega
`undefined` e o socket conecta na própria origem, via proxy.
