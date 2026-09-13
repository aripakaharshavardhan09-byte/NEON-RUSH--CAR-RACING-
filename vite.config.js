import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  root: 'client',
  publicDir: 'assets',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'client/index.html'),
        player: resolve(__dirname, 'client/player.html')
      }
    }
  },
  server: {
    port: 3000,
    host: '0.0.0.0'
  }
});
