import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const port = Number(process.env.PORT) || 5173;
// When PORT is provided (e.g. by worca) a busy port must fail loudly instead of
// silently moving to another one.
const strictPort = Boolean(process.env.PORT);

export default defineConfig({
  plugins: [tailwindcss()],
  server: { port, strictPort },
  preview: { port, strictPort },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
