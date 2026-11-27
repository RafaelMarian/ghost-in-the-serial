/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  // For GitHub Pages under /<repo>/, set base: '/GhostInTheSerial/'
  base: './',
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
