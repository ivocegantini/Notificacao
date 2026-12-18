/**
 * Resiliência quando o RabbitMQ está indisponível.
 *  - A04 Insecure Design: o servidor não pode aceitar/confirmar tarefas que
 *    não conseguiu enfileirar (sem "ack" falso ao cliente).
 *  - A09 Logging: a falha é registrada e há nova tentativa de conexão.
 *  - A10/A05: o erro não derruba o processo.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import amqp from 'amqplib';
import { criarCanalFalso, aguardarServidor, conectarCliente } from './helpers.js';

const estado = vi.hoisted(() => ({ httpServer: null, canal: null, reconectar: null }));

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
    connect: vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED rabbit-falso:5672'))
      .mockImplementation(async () => ({ createChannel: async () => estado.canal })),
  },
}));

let url;
let errorSpy;
let cliente;
const setTimeoutOriginal = globalThis.setTimeout;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  // Intercepta somente o agendamento da reconexão (5s) para controlá-lo no teste
  vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms, ...args) => {
    if (ms === 5000) {
      estado.reconectar = fn;
      return 0;
    }
    return setTimeoutOriginal(fn, ms, ...args);
  });
  estado.canal = criarCanalFalso(vi);
  await import('../server.js');
  url = await aguardarServidor(estado);
  await vi.waitFor(() => expect(estado.reconectar).toBeTypeOf('function'));
  cliente = await conectarCliente(url);
});

afterAll(() => {
  cliente?.disconnect();
  vi.mocked(globalThis.setTimeout).mockRestore();
  estado.httpServer?.closeAllConnections?.();
  estado.httpServer?.close();
});

describe('RabbitMQ indisponível', () => {
  it('A09 - registra o erro de conexão', () => {
    expect(errorSpy).toHaveBeenCalledWith('Erro ao conectar no RabbitMQ:', expect.any(Error));
  });

  it('agenda nova tentativa de conexão em 5 segundos', () => {
    expect(globalThis.setTimeout).toHaveBeenCalledWith(expect.any(Function), 5000);
  });

  it('o servidor HTTP continua respondendo (falha não derruba o processo)', async () => {
    const res = await fetch(`${url}/`);
    expect(res.status).toBe(200);
  });

  it('A04 - tarefa enviada sem canal não é publicada nem confirmada ao cliente', async () => {
    await expect(
      cliente.timeout(300).emitWithAck('enviar_tarefa', 'perdida', 'o'),
    ).rejects.toThrow();
    expect(estado.canal.sendToQueue).not.toHaveBeenCalled();
  });
});

describe('Reconexão', () => {
  it('reconecta com sucesso na próxima tentativa e volta a publicar', async () => {
    await estado.reconectar();
    expect(amqp.connect).toHaveBeenCalledTimes(2);
    expect(estado.canal.consume).toHaveBeenCalledWith('tarefas', expect.any(Function));

    await cliente.timeout(2000).emitWithAck('enviar_tarefa', 'depois-da-reconexao', 'o');
    expect(estado.canal.sendToQueue).toHaveBeenCalledTimes(1);
  });
});
