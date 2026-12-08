import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const src = (p: string) => fileURLToPath(new URL(`../packages/pokemon.js/src/${p}`, import.meta.url));

// The docs use the package straight from source so the site always matches the code.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@hum2a\/pokemon\.js$/, replacement: src('index.ts') },
      { find: /^@hum2a\/pokemon\.js\/(learnsets|teams|calc|battle)$/, replacement: src('$1.ts') },
    ],
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
