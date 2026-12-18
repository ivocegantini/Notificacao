/**
 * Testes de tempo real (Socket.IO) e da integração com o RabbitMQ (mockado),
 * guiados pelo OWASP Top 10 (2021):
 *  - A01 Broken Access Control  (falsificação de socketId, origem do WebSocket)
 *  - A03 Injection              (payloads maliciosos tratados como dados)
 *  - A04 Insecure Design        (limite de tamanho de mensagem)
 *  - A07 Identification and Authentication Failures
 *  - A08 Software and Data Integrity Failures (mensagens inválidas da fila)
 *  - A09 Security Logging and Monitoring
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach, beforeEach } from 'vitest';
import amqp from 'amqplib';
import {
  criarCanalFalso, aguardarServidor, conectarCliente, coletarNotificacoes,
  ORIGEM_MALICIOSA,
} from './helpers.js';

const estado = vi.hoisted(() => ({ httpServer: null, canal: null, io: null }));

// Captura a instância do Socket.IO criada pelo server.js (sem alterá-lo)
vi.mock('socket.io', async (importOriginal) => {
  const original = await importOriginal();
  class Server extends original.Server {
    constructor(...args) {
      super(...args);
      estado.io = this;
    }
  }
  return { ...original, Server };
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
let logSpy;
const clientes = [];

async function novoCliente(opcoes) {
  const c = await conectarCliente(url, opcoes);
  clientes.push(c);
  return c;
}

/** Simula o broker entregando uma mensagem à fila "tarefas". */
function entregarDaFila(conteudo) {
  const msg = { content: Buffer.from(conteudo), fields: {}, properties: {} };
  return { msg, promessa: estado.canal.consumidores.tarefas(msg) };
}

beforeAll(async () => {
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  estado.canal = criarCanalFalso(vi);
  await import('../server.js');
  url = await aguardarServidor(estado);
  await vi.waitFor(() => expect(estado.canal.consume).toHaveBeenCalled());
});

beforeEach(() => {
  estado.canal.sendToQueue.mockClear();
  estado.canal.ack.mockClear();
  vi.spyOn(Math, 'random').mockReturnValue(0); // 1 repetição => teste rápido
});

afterEach(() => {
  while (clientes.length) clientes.pop().disconnect();
  vi.mocked(Math.random).mockRestore();
});

afterAll(() => {
  estado.httpServer?.closeAllConnections?.();
  estado.httpServer?.close();
});

describe('Inicialização e conexão com o RabbitMQ', () => {
  it('conecta usando a RABBITMQ_URL do ambiente', () => {
    expect(amqp.connect).toHaveBeenCalledWith(process.env.RABBITMQ_URL);
  });

  it('declara as filas como duráveis (não perde mensagens em restart)', () => {
    expect(estado.canal.assertQueue).toHaveBeenCalledWith('notificacoes', { durable: true });
    expect(estado.canal.assertQueue).toHaveBeenCalledWith('tarefas', { durable: true });
  });

  it('consome a fila "tarefas"', () => {
    expect(estado.canal.consume).toHaveBeenCalledWith('tarefas', expect.any(Function));
  });

  it('A09 - registra em log a conexão com o broker sem expor credenciais', () => {
    const logs = logSpy.mock.calls.flat().map(String).join('\n');
    expect(logs).toContain('Conectado ao RabbitMQ com sucesso.');
    expect(logs).not.toContain('senha');
  });
});

describe('Evento "enviar_tarefa" (Frontend -> RabbitMQ)', () => {
  it('publica a tarefa na fila com persistência e confirma (ack) ao cliente', async () => {
    const cliente = await novoCliente();
    const resposta = await cliente.timeout(2000).emitWithAck('enviar_tarefa', 'Tarefa 1', 'offset-1');
    expect(resposta).toBeUndefined();

    expect(estado.canal.sendToQueue).toHaveBeenCalledTimes(1);
    const [fila, buffer, opcoes] = estado.canal.sendToQueue.mock.calls[0];
    expect(fila).toBe('tarefas');
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(opcoes).toEqual({ persistent: true });
    expect(JSON.parse(buffer.toString())).toEqual({ socketId: cliente.id, dados: 'Tarefa 1' });
  });

  it('funciona mesmo sem callback de ack (ack opcional)', async () => {
    const cliente = await novoCliente();
    cliente.emit('enviar_tarefa', 'sem-ack');
    await vi.waitFor(() => expect(estado.canal.sendToQueue).toHaveBeenCalledTimes(1));
  });

  it('A01 - o socketId publicado é sempre o do servidor, não o enviado pelo cliente', async () => {
    const cliente = await novoCliente();
    const forjado = { socketId: 'id-de-outro-usuario', dados: 'x' };
    await cliente.timeout(2000).emitWithAck('enviar_tarefa', forjado, 'o');

    const payload = JSON.parse(estado.canal.sendToQueue.mock.calls[0][1].toString());
    expect(payload.socketId).toBe(cliente.id);
    expect(payload.socketId).not.toBe('id-de-outro-usuario');
    expect(payload.dados).toEqual(forjado); // fica encapsulado em "dados"
  });

  const payloadsMaliciosos = [
    ['XSS', '<script>alert(1)</script>'],
    ['XSS em atributo', '"><img src=x onerror=alert(1)>'],
    ['quebra de JSON', '","socketId":"hacker","x":"'],
    ['SQL injection', "1'; DROP TABLE usuarios; --"],
    ['NoSQL injection', { $gt: '' }],
    ['prototype pollution', JSON.parse('{"__proto__":{"admin":true}}')],
    ['caracteres de controle', 'linha1\r\nlinha2\u0000'],
    ['unicode', '🔔 ação çãõ'],
  ];

  it.each(payloadsMaliciosos)('A03 - payload de %s é serializado como dado, sem alterar a estrutura', async (_nome, dados) => {
    const cliente = await novoCliente();
    await cliente.timeout(2000).emitWithAck('enviar_tarefa', dados, 'o');

    const bruto = estado.canal.sendToQueue.mock.calls[0][1].toString();
    const payload = JSON.parse(bruto);
    expect(Object.keys(payload).sort()).toEqual(['dados', 'socketId']);
    expect(payload.socketId).toBe(cliente.id);
    expect(payload.dados).toEqual(JSON.parse(JSON.stringify(dados)));
    expect({}.admin).toBeUndefined();
  });

  it('A04 - mensagem acima do limite (1MB) derruba o socket e não chega à fila', async () => {
    const cliente = await novoCliente();
    const desconectou = new Promise((r) => cliente.once('disconnect', r));
    cliente.emit('enviar_tarefa', 'x'.repeat(1.5 * 1024 * 1024), 'o');
    await desconectou;
    expect(estado.canal.sendToQueue).not.toHaveBeenCalled();
  });
});

describe('Consumo da fila "tarefas" (RabbitMQ -> Frontend)', () => {
  it('emite início, progresso e fim do processamento e confirma a mensagem', async () => {
    const cliente = await novoCliente();
    const recebidas = coletarNotificacoes(cliente);

    const { msg, promessa } = entregarDaFila('{"id":1}');
    await promessa;

    await vi.waitFor(() => expect(recebidas).toHaveLength(4));
    expect(recebidas.map((r) => r.msg)).toEqual([
      'Iniciando processamento: {"id":1}',
      'Processando:{"id":1}',
      'Processando 1/1',
      'Finalizado processamento: {"id":1}',
    ]);
    expect(typeof recebidas[0].offset).toBe('number');
    expect(estado.canal.ack).toHaveBeenCalledWith(msg);
  });

  it('repete o processamento de 1 a 5 vezes conforme o sorteio', async () => {
    vi.mocked(Math.random).mockReturnValue(0.25); // floor(0.25*5)+1 = 2
    const cliente = await novoCliente();
    const recebidas = coletarNotificacoes(cliente);

    await entregarDaFila('tarefa').promessa;

    await vi.waitFor(() => expect(recebidas).toHaveLength(6));
    expect(recebidas.map((r) => r.msg)).toContain('Processando 2/2');
  });

  it('A08 - ignora mensagem nula (consumer cancelado pelo broker) sem quebrar', async () => {
    await expect(estado.canal.consumidores.tarefas(null)).resolves.toBeUndefined();
    expect(estado.canal.ack).not.toHaveBeenCalled();
  });

  it('A03 - conteúdo malicioso vindo da fila é repassado como texto puro', async () => {
    const cliente = await novoCliente();
    const recebidas = coletarNotificacoes(cliente);
    const xss = '<img src=x onerror=alert(1)>';

    await entregarDaFila(xss).promessa;

    await vi.waitFor(() => expect(recebidas.length).toBeGreaterThanOrEqual(4));
    recebidas.forEach((r) => expect(typeof r.msg).toBe('string'));
    expect(recebidas[0].msg).toBe(`Iniciando processamento: ${xss}`);
  });

  it('fluxo ponta a ponta: tarefa enviada pelo cliente volta como notificação', async () => {
    // O canal falso entrega na fila o que foi publicado
    estado.canal.sendToQueue.mockImplementationOnce((fila, buf) => {
      estado.canal.consumidores[fila]({ content: buf });
      return true;
    });
    const cliente = await novoCliente();
    const recebidas = coletarNotificacoes(cliente);

    await cliente.timeout(2000).emitWithAck('enviar_tarefa', 'E2E', 'o');

    await vi.waitFor(() => expect(recebidas.map((r) => r.msg).join('|')).toContain('Finalizado processamento'), { timeout: 5000 });
    expect(recebidas[0].msg).toContain('"dados":"E2E"');
  });
});

describe('Salas e ciclo de vida da conexão', () => {
  it('entrar_sala coloca o socket na sala user_<id>', async () => {
    const cliente = await novoCliente();
    cliente.emit('entrar_sala', 42);
    await vi.waitFor(() => {
      const sala = estado.io.sockets.adapter.rooms.get('user_42');
      expect(sala?.has(cliente.id)).toBe(true);
    });
  });

  it('A03 - id de sala malicioso fica restrito ao prefixo user_ (sem acesso a salas de sistema)', async () => {
    const cliente = await novoCliente();
    const outro = await novoCliente();
    cliente.emit('entrar_sala', outro.id); // tenta entrar na sala privada do outro socket
    await vi.waitFor(() => {
      expect(estado.io.sockets.adapter.rooms.get(`user_${outro.id}`)?.has(cliente.id)).toBe(true);
    });
    expect(estado.io.sockets.adapter.rooms.get(outro.id).has(cliente.id)).toBe(false);
  });

  it('A09 - registra conexão e desconexão de clientes', async () => {
    const cliente = await novoCliente();
    const id = cliente.id;
    cliente.disconnect();
    await vi.waitFor(() => {
      const logs = logSpy.mock.calls.map((c) => c.join(' '));
      expect(logs).toContain(`Cliente conectado: ${id}`);
      expect(logs).toContain(`Cliente desconectado: ${id}`);
    });
  });
});

describe('Vulnerabilidades conhecidas (it.fails: passam enquanto a falha existir)', () => {
  /** true se a conexão foi recusada pelo servidor */
  async function conexaoRecusada(opcoes) {
    try {
      const c = await novoCliente(opcoes);
      c.disconnect();
      return false;
    } catch {
      return true;
    }
  }

  it.fails('[VULN A07] deveria recusar conexão socket.io sem autenticação', async () => {
    expect(await conexaoRecusada({ auth: {} })).toBe(true);
  });

  it.fails('[VULN A01] deveria recusar WebSocket de origem não permitida (CSWSH)', async () => {
    expect(await conexaoRecusada({ extraHeaders: { origin: ORIGEM_MALICIOSA } })).toBe(true);
  });

  it.fails('[VULN A01] entrar_sala não deveria permitir entrar na sala de outro usuário (IDOR)', async () => {
    const atacante = await novoCliente();
    atacante.emit('entrar_sala', 'id-da-vitima');
    await new Promise((r) => setTimeout(r, 200));
    expect(estado.io.sockets.adapter.rooms.get('user_id-da-vitima')?.has(atacante.id)).not.toBe(true);
  });

  it.fails('[VULN A04] deveria rejeitar tarefa que não seja texto/objeto válido', async () => {
    const cliente = await novoCliente();
    await cliente.timeout(2000).emitWithAck('enviar_tarefa', null, 'o');
    expect(estado.canal.sendToQueue).not.toHaveBeenCalled();
  });
});
