import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFileSync } from 'node:fs';

const buildStamp = new Date().toISOString();

export default defineConfig({
  // Relative assets keep the same build working at a domain root (Freebuff
  // Sites) and under a GitHub Pages project path such as /cornerwork/.
  base: './',
  plugins: [
    react(),
    {
      // version.json lets an already-installed app notice a newer build.
      name: 'cornerwork-version',
      apply: 'build',
      closeBundle() {
        writeFileSync('dist/version.json', JSON.stringify({ build: buildStamp }));
      },
    },
  ],
  define: { __CW_BUILD__: JSON.stringify(buildStamp) },
  server: { host: '127.0.0.1', port: 5173 },
});
