import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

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
        // The worker script itself must change on every build: a browser only
        // installs a new service worker when its bytes differ, and that
        // install is what updates an already-open app.
        if (existsSync('dist/sw.js')) {
          const sw = readFileSync('dist/sw.js', 'utf8');
          writeFileSync('dist/sw.js', sw.replace('__CW_BUILD__', buildStamp));
        }
        writeFileSync('dist/version.json', JSON.stringify({ build: buildStamp }));
      },
    },
  ],
  define: { __CW_BUILD__: JSON.stringify(buildStamp) },
  server: { host: '127.0.0.1', port: 5173 },
});
