/**
 * Testes do cliente (src/main.js) guiados pelo OWASP Top 10 (2021):
 *  - A03 Injection: notificações do servidor nunca são interpretadas como HTML (XSS)
 *  - A04 Insecure Design: validação mínima da entrada antes de enviar
 *  - A05 Security Misconfiguration: URL do servidor vinda do ambiente, timeouts/retries
 *  - A08 Data Integrity: dados do servidor são tratados como texto
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const URL_SERVIDOR = 'http://localhost:3300';

const socketFalso = vi.hoisted(() => ({
  id: 'socket-abc',
  auth: null,
  handlers: {},
  emit: null,
  on: null,
}));

vi.mock('socket.io-client', () => ({
  io: vi.fn((_url, opcoes) => {
    socketFalso.auth = opcoes.auth;
    socketFalso.handlers = {};
    socketFalso.emit = vi.fn();
    socketFalso.on = vi.fn((evento, cb) => { socketFalso.handlers[evento] = cb; });
    return socketFalso;
  }),
}));

const htmlIndex = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8');

async function carregarApp() {
  vi.resetModules();
  // Usa o <body> real do index.html (sem o <script>, que é importado abaixo)
  const corpo = htmlIndex.match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, '');
  document.body.innerHTML = corpo;
  const { io } = await import('socket.io-client');
  await import('../src/main.js');
  return {
    io,
    form: document.getElementById('form'),
    input: document.getElementById('input'),
    messages: document.getElementById('messages'),
  };
}

function enviar(form) {
  const evento = new Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(evento);
  return evento;
}

function receber(msg, offset = 1) {
  socketFalso.handlers.notificacoes(msg, offset);
}

beforeEach(() => {
  vi.stubEnv('SOCKET_SERVER_URL', URL_SERVIDOR);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  window.scrollTo = vi.fn();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Inicialização da conexão', () => {
  it('conecta na URL definida pela variável de ambiente SOCKET_SERVER_URL', async () => {
    const { io } = await carregarApp();
    expect(io).toHaveBeenLastCalledWith(URL_SERVIDOR, expect.any(Object));
  });

  it('A05 - configura timeout de ack e número limitado de tentativas', async () => {
    const { io } = await carregarApp();
    const opcoes = io.mock.lastCall[1];
    expect(opcoes.ackTimeout).toBe(10000);
    expect(opcoes.retries).toBe(3);
    expect(opcoes.auth).toEqual({ serverOffset: 0 });
  });

  it('A02/A07 - não envia credenciais ou segredos no handshake', async () => {
    const { io } = await carregarApp();
    const opcoes = JSON.stringify(io.mock.lastCall[1]).toLowerCase();
    expect(opcoes).not.toMatch(/password|senha|secret|token/);
  });

  it('registra o listener de "notificacoes"', async () => {
    await carregarApp();
    expect(socketFalso.on).toHaveBeenCalledWith('notificacoes', expect.any(Function));
  });
});

describe('Envio de tarefas (formulário)', () => {
  it('impede o envio padrão do formulário (sem recarregar a página / vazar dados na URL)', async () => {
    const { form } = await carregarApp();
    const evento = enviar(form);
    expect(evento.defaultPrevented).toBe(true);
  });

  it('emite "enviar_tarefa" com o valor e um clientOffset único', async () => {
    const { form, input } = await carregarApp();
    input.value = 'Tarefa A';
    enviar(form);
    input.value = 'Tarefa B';
    enviar(form);

    expect(socketFalso.emit).toHaveBeenNthCalledWith(1, 'enviar_tarefa', 'Tarefa A', 'socket-abc-0');
    expect(socketFalso.emit).toHaveBeenNthCalledWith(2, 'enviar_tarefa', 'Tarefa B', 'socket-abc-1');
  });

  it('A04 - não envia nada quando o campo está vazio', async () => {
    const { form, input } = await carregarApp();
    input.value = '';
    enviar(form);
    expect(socketFalso.emit).not.toHaveBeenCalled();
  });

  it('A03 - envia entrada maliciosa apenas como string (sem avaliá-la)', async () => {
    const { form, input } = await carregarApp();
    const ataque = '<img src=x onerror="window.__xss=1">';
    input.value = ataque;
    enviar(form);
    expect(socketFalso.emit).toHaveBeenCalledWith('enviar_tarefa', ataque, expect.any(String));
    expect(typeof socketFalso.emit.mock.calls[0][1]).toBe('string');
    expect(window.__xss).toBeUndefined();
  });

  it('o valor padrão do index.html é enviado como texto', async () => {
    const { form } = await carregarApp();
    enviar(form);
    expect(socketFalso.emit).toHaveBeenCalledWith(
      'enviar_tarefa', "{'processo':'Tarefa 1','id':1}", 'socket-abc-0',
    );
  });
});

describe('Recebimento de notificações', () => {
  it('adiciona a notificação na lista, rola a página e atualiza o serverOffset', async () => {
    const { messages } = await carregarApp();
    receber('Iniciando processamento: x', 1700000000000);

    const itens = messages.querySelectorAll('li');
    expect(itens).toHaveLength(1);
    expect(itens[0].textContent).toBe('Iniciando processamento: x');
    expect(window.scrollTo).toHaveBeenCalledWith(0, document.body.scrollHeight);
    expect(socketFalso.auth.serverOffset).toBe(1700000000000);
  });

  const ataquesXss = [
    '<script>window.__xss=1</script>',
    '<img src=x onerror="window.__xss=1">',
    '<svg onload="window.__xss=1"></svg>',
    '"><iframe src="javascript:window.__xss=1"></iframe>',
    '<a href="javascript:alert(1)">clique</a>',
  ];

  it.each(ataquesXss)('A03 - XSS "%s" é exibido como texto, sem criar elementos', async (ataque) => {
    const { messages } = await carregarApp();
    receber(ataque);

    const li = messages.querySelector('li');
    expect(li.textContent).toBe(ataque);
    expect(li.children).toHaveLength(0);
    expect(messages.querySelector('script, img, svg, iframe, a')).toBeNull();
    expect(window.__xss).toBeUndefined();
  });

  it('A08 - mensagens não-string do servidor são convertidas em texto inofensivo', async () => {
    const { messages } = await carregarApp();
    receber({ toString: () => '<b>obj</b>' });
    receber(12345);
    receber(null);

    const itens = [...messages.querySelectorAll('li')];
    expect(itens).toHaveLength(3);
    expect(itens[0].textContent).toBe('<b>obj</b>');
    expect(itens[1].textContent).toBe('12345');
    expect(itens[2].textContent).toBe('');
    expect(messages.querySelector('b')).toBeNull();
  });

  it('A04 - suporta grande volume de notificações sem lançar erros', async () => {
    const { messages } = await carregarApp();
    for (let i = 0; i < 500; i++) receber(`msg ${i}`, i);
    expect(messages.children).toHaveLength(500);
    expect(socketFalso.auth.serverOffset).toBe(499);
  });
});

describe('index.html', () => {
  it('A05 - campo de entrada com autocomplete desligado', () => {
    expect(htmlIndex).toMatch(/id="input"[^>]*autocomplete="off"/);
  });

  it('não carrega scripts de terceiros (somente o módulo local)', () => {
    const srcs = [...htmlIndex.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    expect(srcs).toEqual(['/src/main.js']);
  });

  it.fails('[VULN A05] deveria definir Content-Security-Policy', () => {
    expect(htmlIndex).toMatch(/Content-Security-Policy/i);
  });
});
