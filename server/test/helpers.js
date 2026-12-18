import { once } from 'node:events';
import { io as ioClient } from 'socket.io-client';

export const ORIGEM_PERMITIDA = 'http://localhost:5173';
export const ORIGEM_MALICIOSA = 'http://site-malicioso.example';

/**
 * Cria um canal AMQP falso que registra as chamadas e permite
 * simular a entrega de mensagens pelo broker.
 */
export function criarCanalFalso(vi) {
  const consumidores = {};
  const canal = {
    consumidores,
    assertQueue: vi.fn(async () => ({})),
    sendToQueue: vi.fn(() => true),
    ack: vi.fn(),
    consume: vi.fn(async (fila, cb) => {
      consumidores[fila] = cb;
      return { consumerTag: 'tag-teste' };
    }),
  };
  return canal;
}

/** Aguarda o http.Server capturado começar a escutar e devolve a URL base. */
export async function aguardarServidor(estado) {
  const { vi } = await import('vitest');
  await vi.waitFor(() => {
    if (!estado.httpServer) throw new Error('servidor ainda não criado');
  });
  if (!estado.httpServer.listening) await once(estado.httpServer, 'listening');
  const { port } = estado.httpServer.address();
  return `http://localhost:${port}`;
}

/** Conecta um cliente socket.io e aguarda a conexão. */
export async function conectarCliente(url, opcoes = {}) {
  const cliente = ioClient(url, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
    ...opcoes,
  });
  await new Promise((resolve, reject) => {
    cliente.once('connect', resolve);
    cliente.once('connect_error', reject);
  });
  return cliente;
}

/** Coleta as mensagens do evento "notificacoes" recebidas pelo cliente. */
export function coletarNotificacoes(cliente) {
  const recebidas = [];
  cliente.on('notificacoes', (msg, offset) => recebidas.push({ msg, offset }));
  return recebidas;
}
