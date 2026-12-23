import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'
import { sharedWorker } from '../../scripts/vitest/shared-worker.mjs'

export default defineConfig({
  plugins: [
    react(),
    sharedWorker({
      inline: [
        // The browser database the chat cache specs fill, and its library.
        'dexie',
        'fake-indexeddb',
        // Sentry's browser build and what it measures with, which
        // tests/inp-harness.ts runs for real.
        'web-vitals',
        /\/@sentry\/[\w-]+\/(build|dist)\/.*\besm\//,
      ],
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    alias: {
      '@': path.resolve(__dirname, './')
    },
    include: ['**/*.spec.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/visual/**']
  },
})
