/**
 * A05 - Security Misconfiguration: sem variáveis de ambiente, o servidor deve
 * usar padrões seguros (CORS restrito a uma origem local, nunca "*").
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { criarCanalFalso, aguardarServidor, ORIGEM_MALICIOSA } from './helpers.js';

const estado = vi.hoisted(() => {
  delete process.env.PORT;
  delete process.env.ORIGIN;
  return { httpServer: null, canal: null, portaSolicitada: undefined };
});

// Impede que o .env real do projeto seja carregado neste teste
vi.mock('dotenv/config', () => ({}));

vi.mock('node:http', async (importOriginal) => {
  const original = await importOriginal();
  const createServer = (...args) => {
    const s = original.createServer(...args);
    const listenOriginal = s.listen.bind(s);
    // Registra a porta pedida e escuta numa porta livre para não conflitar
    s.listen = (porta, ...resto) => {
      estado.portaSolicitada = porta;
      return listenOriginal(0, ...resto);
    };
    estado.httpServer = s;
    return s;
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

describe('Configuração padrão (sem variáveis de ambiente)', () => {
  it('usa a porta 3000 por padrão', () => {
    expect(estado.portaSolicitada).toBe(3000);
  });

  it('CORS padrão libera apenas http://localhost:5173', async () => {
    const ok = await request(url).get('/').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const bloqueado = await request(url).get('/').set('Origin', ORIGEM_MALICIOSA);
    expect(bloqueado.headers['access-control-allow-origin']).toBeUndefined();
  });
});
