import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // relative asset paths: the build also works from a sub-path behind a reverse proxy
  base: './',
  server: { port: 5173, open: false },
});
