/**
 * Testes HTTP do server.js guiados pelo OWASP Top 10 (2021):
 *  - A01 Broken Access Control  (CORS, path traversal, arquivos sensíveis)
 *  - A04 Insecure Design        (limite de tamanho do corpo)
 *  - A05 Security Misconfiguration (cabeçalhos, tratamento de erro)
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { criarCanalFalso, aguardarServidor, ORIGEM_PERMITIDA, ORIGEM_MALICIOSA } from './helpers.js';

const estado = vi.hoisted(() => ({ httpServer: null, canal: null }));

vi.mock('node:http', async (importOriginal) => {
  const original = await importOriginal();
  const createServer = (...args) => {
    estado.httpServer = original.createServer(...args);
    return estado.httpServer;
  };
  return { ...original, default: { ...original, createServer }, createServer };
});

vi.mock('amqplib', () => ({
  default: {
    connect: vi.fn(async () => ({ createChannel: async () => estado.canal })),
  },
}));

let url;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  estado.canal = criarCanalFalso(vi);
  await import('../server.js');
  url = await aguardarServidor(estado);
});

afterAll(() => {
  estado.httpServer?.closeAllConnections?.();
  estado.httpServer?.close();
});

describe('GET / (página do servidor)', () => {
  it('serve o index.html com content-type HTML', async () => {
    const res = await request(url).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Socket.IO chat Server');
  });

  it('responde 404 para rotas inexistentes', async () => {
    const res = await request(url).get('/rota-que-nao-existe');
    expect(res.status).toBe(404);
  });

  it('não aceita métodos não mapeados na raiz (ex.: DELETE)', async () => {
    const res = await request(url).delete('/');
    expect(res.status).toBe(404);
  });
});

describe('A01 - Controle de acesso: CORS', () => {
  it('libera CORS somente para a origem configurada', async () => {
    const res = await request(url).get('/').set('Origin', ORIGEM_PERMITIDA);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGEM_PERMITIDA);
  });

  it('não envia Access-Control-Allow-Origin para origem não permitida', async () => {
    const res = await request(url).get('/').set('Origin', ORIGEM_MALICIOSA);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('nunca usa curinga "*" no CORS', async () => {
    const res = await request(url).get('/').set('Origin', ORIGEM_MALICIOSA);
    expect(res.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('preflight (OPTIONS) de origem maliciosa não recebe permissão', async () => {
    const res = await request(url)
      .options('/')
      .set('Origin', ORIGEM_MALICIOSA)
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('preflight (OPTIONS) de origem permitida é aceito', async () => {
    const res = await request(url)
      .options('/')
      .set('Origin', ORIGEM_PERMITIDA)
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGEM_PERMITIDA);
  });

  it('handshake HTTP do socket.io respeita o CORS (origem permitida)', async () => {
    const res = await request(url)
      .get('/socket.io/?EIO=4&transport=polling')
      .set('Origin', ORIGEM_PERMITIDA);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGEM_PERMITIDA);
  });

  it('handshake HTTP do socket.io não libera origem maliciosa', async () => {
    const res = await request(url)
      .get('/socket.io/?EIO=4&transport=polling')
      .set('Origin', ORIGEM_MALICIOSA);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('A01 - Controle de acesso: arquivos sensíveis e path traversal', () => {
  const caminhos = [
    '/server.js',
    '/.env',
    '/package.json',
    '/../server.js',
    '/%2e%2e/server.js',
    '/..%2f.env',
    '/index.html/../.env',
    '/node_modules/express/package.json',
  ];

  it.each(caminhos)('não expõe "%s"', async (caminho) => {
    const res = await request(url).get(caminho);
    expect(res.status).toBe(404);
    expect(res.text).not.toMatch(/RABBITMQ_URL|amqplib|"dependencies"/);
  });
});

describe('A04/A05 - Tratamento de entrada e erros', () => {
  it('rejeita JSON malformado com 400', async () => {
    const res = await request(url)
      .post('/')
      .set('Content-Type', 'application/json')
      .send('{"a": ');
    expect(res.status).toBe(400);
  });

  it('rejeita corpo JSON acima do limite (100kb) com 413 — mitiga DoS', async () => {
    const grande = JSON.stringify({ dados: 'x'.repeat(200 * 1024) });
    const res = await request(url)
      .post('/')
      .set('Content-Type', 'application/json')
      .send(grande);
    expect(res.status).toBe(413);
  });

  it('tentativa de prototype pollution via JSON não contamina Object.prototype', async () => {
    await request(url)
      .post('/')
      .set('Content-Type', 'application/json')
      .send('{"__proto__": {"poluido": true}, "constructor": {"prototype": {"poluido2": true}}}');
    expect({}.poluido).toBeUndefined();
    expect({}.poluido2).toBeUndefined();
  });
});

/*
 * Vulnerabilidades conhecidas (it.fails):
 * estes testes descrevem o comportamento SEGURO esperado. Hoje eles falham
 * (por isso marcados com it.fails e a suíte continua verde). Quando o código
 * for corrigido, o Vitest avisará para remover o ".fails".
 */
describe('A05 - Configuração insegura (vulnerabilidades conhecidas)', () => {
  it.fails('[VULN] não deveria expor o cabeçalho X-Powered-By', async () => {
    const res = await request(url).get('/');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it.fails('[VULN] deveria enviar X-Content-Type-Options: nosniff', async () => {
    const res = await request(url).get('/');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it.fails('[VULN] deveria enviar Content-Security-Policy', async () => {
    const res = await request(url).get('/');
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it.fails('[VULN] deveria impedir clickjacking (X-Frame-Options / frame-ancestors)', async () => {
    const res = await request(url).get('/');
    expect(res.headers['x-frame-options']).toBeDefined();
  });

  it.fails('[VULN] fora de produção, erro de JSON não deveria vazar stack trace', async () => {
    const res = await request(url)
      .post('/')
      .set('Content-Type', 'application/json')
      .send('{"a": ');
    expect(res.text).not.toMatch(/node_modules|at .*\(/);
  });
});
