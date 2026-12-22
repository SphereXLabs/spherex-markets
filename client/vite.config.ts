import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const root = path.resolve(import.meta.dirname, '..');

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, root, 'PORT'), ...process.env };
  return {
    // GitHub Pages serves the project from a sub-path. An absolute base is
    // required either way, otherwise deep links load assets from the wrong folder.
    base: process.env.VITE_BASE || '/',
    plugins: [react()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ }],
          },
        },
      },
    },
    server: {
      port: 5173,
      fs: { allow: [root] },
      proxy: { '/api': { target: `http://localhost:${env.PORT || 3001}` } },
    },
  };
});
