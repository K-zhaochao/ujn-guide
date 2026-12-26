import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// 组件按页面拆分，动态导入相对于入口解析，兼容独立域名和 Pages 子目录。
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  publicDir: false,
  plugins: [vue()],
  build: {
    target: 'es2022',
    manifest: true,
    license: { fileName: 'LICENSES.txt' },
    modulePreload: { polyfill: false },
    outDir: '../.cache/campus-ui',
    emptyOutDir: true,
    rolldownOptions: {
      // 入口由页面脚本 import()，必须保留其对外暴露的挂载函数。
      preserveEntrySignatures: 'strict',
      input: { campus: fileURLToPath(new URL('src/main.js', import.meta.url)) },
      output: {
        entryFileNames: '[name]-[hash].js',
        chunkFileNames: '[name]-[hash].js',
        assetFileNames: '[name]-[hash][extname]',
      },
    },
  },
});
