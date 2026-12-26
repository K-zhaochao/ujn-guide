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
    // Material 即时导航会同步 <head>，丢弃只由 import() 注入的样式。
    // 将组件样式合并为各页共享的一份 CSS，脚本仍按需加载。
    cssCodeSplit: false,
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
