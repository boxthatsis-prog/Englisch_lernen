import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['tests/einheit/**/*.test.ts'], testTimeout: 30_000 } });
