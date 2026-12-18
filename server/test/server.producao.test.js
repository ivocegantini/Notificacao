/**
 * A05 - Security Misconfiguration: em produção (NODE_ENV=production) o
 * Express não deve vazar stack traces nem caminhos internos.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { criarCanalFalso, aguardarServidor } from './helpers.js';

const estado = vi.hoisted(() => {
  process.env.NODE_ENV = 'production';
  return { httpServer: null, canal: null };
});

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
  estado.canal = criarCanalFalso(vi);
  await import('../server.js');
  url = await aguardarServidor(estado);
});

afterAll(() => {
  estado.httpServer?.closeAllConnections?.();
  estado.httpServer?.close();
});

describe('A05 - Produção não vaza detalhes internos', () => {
  it('JSON malformado retorna 400 sem stack trace', async () => {
    const res = await request(url)
      .post('/')
      .set('Content-Type', 'application/json')
      .send('{"a": ');
    expect(res.status).toBe(400);
    expect(res.text).not.toMatch(/node_modules/);
    expect(res.text).not.toMatch(/at .*\(/);
    expect(res.text).not.toMatch(/SyntaxError/);
  });

  it('404 não revela caminhos do sistema de arquivos', async () => {
    const res = await request(url).get('/nao-existe');
    expect(res.status).toBe(404);
    expect(res.text).not.toContain(process.cwd());
  });
});
