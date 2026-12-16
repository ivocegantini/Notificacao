// Executa o server/server.js REAL com um RabbitMQ falso em memória.
// Uso: node teste/reproduzir.mjs [atual|com-ack|sem-retries]
// "com-ack" aplica a correção só em memória; nenhum arquivo é alterado.
import { registerHooks, createRequire } from 'node:module';

const modo = process.argv[2] || 'atual';
process.env.PORT = process.env.PORTA_TESTE || '3999';
process.env.RABBITMQ_URL = 'amqp://falso';

const inicio = Date.now();
const envios = [];
let consumidor;
globalThis.__amqpFalso = {
  connect: async () => ({
    createChannel: async () => ({
      assertQueue: async () => {},
      consume: (_fila, fn) => { consumidor = fn; },
      ack: () => {},
      sendToQueue: (_fila, content) => {
        envios.push(((Date.now() - inicio) / 1000).toFixed(1) + 's');
        setImmediate(() => consumidor({ content }));
      },
    }),
  }),
};

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'amqplib') return { url: 'falso:amqplib', shortCircuit: true };
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === 'falso:amqplib') {
      return { format: 'module', source: 'export default globalThis.__amqpFalso', shortCircuit: true };
    }
    const r = next(url, ctx);
    if (modo === 'com-ack' && url.endsWith('/server/server.js')) {
      const antes = r.source.toString();
      const depois = antes
        .replace("'enviar_tarefa', (dados) => {", "'enviar_tarefa', (dados, clientOffset, ack) => {")
        .replace(/(persistent: true\s*\}\);)/, '$1\n ack();');
      if (!depois.includes('ack) =>') || !depois.includes(' ack();')) throw new Error('correção não aplicada');
      return { ...r, source: depois };
    }
    return r;
  },
});

const log = console.log;
console.log = () => {};
await import('../server/server.js');
const { io } = createRequire(new URL('../server/server.js', import.meta.url))('socket.io-client');

const opcoes = modo === 'sem-retries' ? {} : { ackTimeout: 10000, retries: 3 };
const socket = io(`http://localhost:${process.env.PORT}`, { auth: { serverOffset: 0 }, ...opcoes });
let iniciados = 0;
socket.on('notificacoes', (m) => { if (m.startsWith('Iniciando')) iniciados++; });
socket.on('connect', () => socket.emit('enviar_tarefa', 'tarefa', `${socket.id}-0`)); // UM único emit

setTimeout(() => {
  log(`[${modo}] 1 emit -> ${envios.length} envio(s) à fila em ${envios.join(', ')}; ${iniciados} processamento(s)`);
  process.exit(0);
}, 55000);
