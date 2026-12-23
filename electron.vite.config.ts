import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
    main: {
        plugins: [externalizeDepsPlugin()],
        build: {
            rollupOptions: {
                // matteWorker は人物切り分けを動かす別プロセスの入口（utilityProcess.fork で起動）
                input: {
                    index: resolve('src/main/index.ts'),
                    matteWorker: resolve('src/main/matteWorker.ts')
                }
            }
        }
    },
    preload: {
        plugins: [externalizeDepsPlugin()]
    },
    renderer: {
        base: './',
        resolve: {
            alias: {
                '@renderer': resolve('src/renderer/src')
            }
        },
        plugins: [react()]
    }
})
