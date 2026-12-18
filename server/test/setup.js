// Ambiente controlado para os testes: nunca usa o .env real do projeto
// (dotenv não sobrescreve variáveis já definidas).
process.env.PORT = '0'; // porta aleatória livre
process.env.ORIGIN = 'http://localhost:5173';
process.env.RABBITMQ_URL = 'amqp://usuario:senha@rabbit-falso:5672';
