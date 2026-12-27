import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({ base: './', plugins: [react()], build: { chunkSizeWarningLimit: 700 }, server: { proxy: { '/api': 'http://127.0.0.1:4280' } }, test: { testTimeout: 20_000, hookTimeout: 30_000 } })
