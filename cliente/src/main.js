import { io } from 'socket.io-client';

const SERVER_URL = import.meta.env.SOCKET_SERVER_URL;

let counter = 0;

const socket = io(SERVER_URL, {
  auth: {
    serverOffset: 0
  },
  ackTimeout: 10000,
  retries: 3,
});

const form = document.getElementById('form');
const input = document.getElementById('input');
const messages = document.getElementById('messages');

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (input.value) {
    const clientOffset = `${socket.id}-${counter++}`;    
    console.log('Enviando para o servidor:', input.value, clientOffset);
    socket.emit('enviar_tarefa', input.value, clientOffset);    
  }
});

socket.on('notificacoes', (msg, serverOffset) => {
  const item = document.createElement('li');
  console.log('Mensagem recebida do servidor:', msg, 'Server Offset:', serverOffset);
  item.textContent = msg;
  messages.appendChild(item);
  window.scrollTo(0, document.body.scrollHeight);
  socket.auth.serverOffset = serverOffset;
});