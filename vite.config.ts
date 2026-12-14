import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// What every page needs, in one file: compresses better than a dozen small ones.
const SHARED =
  /node_modules\/(svelte|@sveltejs)\/|src\/lib\/(selection\/|form|utils|constants|components\/(Button|Icon|Input|Meta)\.)/;

export default defineConfig(({ mode, isSsrBuild }) => ({
  plugins: [sveltekit(), mode === 'test' && svelteTesting()],
  resolve: {
    // E2E runs against a local SQLite file. The web client only speaks http/ws,
    // so swap in the Node client (same API, also supports file:) for that mode only.
    alias: (mode === 'e2e'
      ? {
          '@libsql/client/web': fileURLToPath(
            new URL('./e2e/helpers/server-db-client.ts', import.meta.url)
          )
        }
      : {}) as Record<string, string>
  },
  build: {
    rollupOptions: {
      output: isSsrBuild ? {} : { manualChunks: (id) => (SHARED.test(id) ? 'shared' : undefined) }
    }
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'jsdom',
    setupFiles: ['./vitest-setup.ts'],
    // the tests with hundreds of random time zone cases take 6 s on GitHub's machines (default: 5 s)
    testTimeout: 30_000,
    restoreMocks: true
  }
}));
