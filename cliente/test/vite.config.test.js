/**
 * Testes do vite.config.js
 *  - A05 Security Misconfiguration: o destino do proxy vem do ambiente
 *    (nenhum endereço fixo no código) e só o caminho /socket.io é repassado.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import criarConfig from '../vite.config.js';

let dirTemp;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  if (dirTemp) rmSync(dirTemp, { recursive: true, force: true });
  dirTemp = undefined;
});

describe('vite.config.js', () => {
  it('cria proxy /socket.io com suporte a WebSocket apontando para SOCKET_SERVER_URL', () => {
    vi.stubEnv('SOCKET_SERVER_URL', 'http://servidor-teste:3300');
    const config = criarConfig({ mode: 'test', command: 'serve' });
    expect(config.server.proxy['/socket.io']).toEqual({
      target: 'http://servidor-teste:3300',
      ws: true,
    });
  });

  it('lê SOCKET_SERVER_URL do arquivo .env do modo', () => {
    dirTemp = mkdtempSync(join(tmpdir(), 'vite-cfg-'));
    writeFileSync(join(dirTemp, '.env.staging'), 'SOCKET_SERVER_URL=http://staging:4000\n');
    vi.spyOn(process, 'cwd').mockReturnValue(dirTemp);
    const config = criarConfig({ mode: 'staging', command: 'serve' });
    expect(config.server.proxy['/socket.io'].target).toBe('http://staging:4000');
  });

  it('repassa somente o caminho /socket.io (não expõe outras rotas do backend)', () => {
    vi.stubEnv('SOCKET_SERVER_URL', 'http://x');
    const config = criarConfig({ mode: 'test', command: 'serve' });
    expect(Object.keys(config.server.proxy)).toEqual(['/socket.io']);
  });

  it('não define segredos/credenciais na configuração', () => {
    vi.stubEnv('SOCKET_SERVER_URL', 'http://x');
    const texto = JSON.stringify(criarConfig({ mode: 'test', command: 'serve' })).toLowerCase();
    expect(texto).not.toMatch(/password|senha|secret|token/);
  });
});
