import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative assets keep the same build working at a domain root (Freebuff
  // Sites) and under a GitHub Pages project path such as /cornerwork/.
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
});
