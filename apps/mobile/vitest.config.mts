import { defineConfig } from 'vitest/config';

// Only the pure modules in src/lib are unit tested (no React Native runtime needed).
export default defineConfig({ test: { include: ['src/lib/**/*.test.ts'] } });
