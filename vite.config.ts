import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, projectRoot, 'VITE_')
  const colorNameVariant = env.VITE_COLOR_NAME_LIST === 'full' ? 'full' : 'bestof'
  const colorNameList = fileURLToPath(
    new URL(
      colorNameVariant === 'full'
        ? './node_modules/color-name-list/dist/colornames.esm.js'
        : './node_modules/color-name-list/dist/colornames.bestof.esm.js',
      import.meta.url,
    ),
  )

  return {
    base: './',
    plugins: [react()],
    resolve: {
      alias: {
        '@color-name-list': colorNameList,
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      clearMocks: true,
      restoreMocks: true,
    },
  }
})
