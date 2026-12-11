import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  plugins: [sveltekit(), mode === 'test' && svelteTesting()],
  resolve: {
    // E2E runs against a local SQLite file. The web client only speaks http/ws,
    // so swap in the Node client (same API, also supports file:) for that mode only.
    alias: (mode === 'e2e' ? { '@libsql/client/web': '@libsql/client' } : {}) as Record<
      string,
      string
    >
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'jsdom',
    setupFiles: ['./vitest-setup.ts'],
    restoreMocks: true
  }
}));
