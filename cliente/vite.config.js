import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    server: {
      proxy: {
        '/socket.io': {
          target: env.SOCKET_SERVER_URL,
          ws: true,
        },
      },
    },
  };
});