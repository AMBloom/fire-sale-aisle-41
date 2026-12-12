import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@app': fileURLToPath(new URL('./src/app', import.meta.url)),
      '@audio': fileURLToPath(new URL('./src/audio', import.meta.url)),
      '@game': fileURLToPath(new URL('./src/game', import.meta.url)),
      '@state': fileURLToPath(new URL('./src/state', import.meta.url)),
      '@util': fileURLToPath(new URL('./src/util', import.meta.url)),
    },
  },
  // Bind IPv4 loopback explicitly. Left to the default, Vite listens on whatever `localhost` resolves
  // to first, which on this machine was [::1] only, so http://127.0.0.1:3000 (and any browser that
  // resolves localhost to IPv4) got a refused connection.
  server: {
    host: '127.0.0.1',
    port: 3000,
  },
  preview: {
    host: '127.0.0.1',
  },
  build: {
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      output: {
        // Keep Phaser and Tone in separate long-cached vendor chunks.
        codeSplitting: {
          groups: [
            { name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ },
            {
              name: 'tone',
              test: /node_modules[\\/](tone|standardized-audio-context|automation-events)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
