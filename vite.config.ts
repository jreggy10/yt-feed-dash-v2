import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Served under mvp.jreggy.com/yt/ and <slug>.here.now/ — relative URLs work on both.
  base: './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
  },
});
