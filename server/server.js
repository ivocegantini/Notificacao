import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Server } from 'socket.io';
import amqp from 'amqplib';

const RABBITMQ_URL = process.env.RABBITMQ_URL;
const QUEUE_TO_SOCKET = 'notificacoes'; // RabbitMQ -> Frontend
const QUEUE_FROM_SOCKET = 'tarefas';    // Frontend -> RabbitMQ
const PORT = process.env.PORT || 3000;
const ORIGIN = process.env.ORIGIN || 'http://localhost:5173';

let channel;

const app = express();

app.use(cors({
  origin: [ORIGIN],
}));

const __dirname = dirname(fileURLToPath(import.meta.url));

app.use(express.json());

app.get('/', (req, res) => {
  res.sendFile(join(__dirname, 'index.html'));
});

const server = createServer(app);

const io = new Server(server, {
  connectionStateRecovery: {},
  cors: {
    origin: [ORIGIN],
  },
});

// Função que processa UMA mensagem (o que estava dentro do consume)
async function processarMensagem(msg) {
  io.emit('notificacoes', 'Processando:' + msg.content.toString());
}

// Novo processamento: roda N vezes (aleatório) com pausa de 1s
async function processarAleatorio(msg) {
  const vezes = Math.floor(Math.random() * 5) + 1; // 1 a 5 vezes
  for (let i = 0; i < vezes; i++) {
    await processarMensagem(msg);
    io.emit('notificacoes', `Processando ${i + 1}/${vezes}`);
    await new Promise(r => setTimeout(r, 1000));
  }
}

async function conectarRabbitMQ() {
  try {
    const connection = await amqp.connect(RABBITMQ_URL);
    channel = await connection.createChannel();

    // Garante que as filas existam
    await channel.assertQueue(QUEUE_TO_SOCKET, { durable: true });
    await channel.assertQueue(QUEUE_FROM_SOCKET, { durable: true });

    console.log('Conectado ao RabbitMQ com sucesso.');

    // 1. CONSUMIR DO RABBITMQ E ENVIAR PARA O SOCKET.IO
    channel.consume(QUEUE_FROM_SOCKET, async (msg) => {
      console.log('Mensagem recebida do RabbitMQ:', msg);
      if (msg !== null) {

        const conteudo = msg.content.toString();

        io.emit('notificacoes', "Iniciando processamento: " + conteudo, Date.now());

        await processarAleatorio(msg);

        // Envia para todos os clientes conectados (ou use io.to(room).emit)
        io.emit('notificacoes', "Finalizado processamento: " + conteudo, Date.now());

        // Confirma o processamento da mensagem
        channel.ack(msg);
      }
    });

  } catch (error) {
    console.error('Erro ao conectar no RabbitMQ:', error);
    // Tenta reconectar após 5 segundos em caso de queda
    setTimeout(conectarRabbitMQ, 5000);
  }
}

io.on('connection', (socket) => {
  console.log(`Cliente conectado: ${socket.id}`);

  socket.on('entrar_sala', (userId) => {
    socket.join(`user_${userId}`);
  });

  // Recebe evento do navegador e joga na fila
  socket.on('enviar_tarefa', (dados, clientOffset, ack) => {
    if (channel) {
      // Processamento da tafera vai aqui
      console.log('Recebido do Socket.IO:', dados);

      // Envia para o RabbitMQ
      const payload = JSON.stringify({
        socketId: socket.id,
        dados
      });
      console.log('Enviando para o RabbitMQ:', payload);
      channel.sendToQueue(QUEUE_FROM_SOCKET, Buffer.from(payload), {
        persistent: true
      });
      ack?.();
    }
  });

  socket.on('disconnect', () => {
    console.log(`Cliente desconectado: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`server running at http://localhost:${PORT}`);
  conectarRabbitMQ();
});
