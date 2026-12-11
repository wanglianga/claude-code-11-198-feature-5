import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// 纯静态构建：dist/ 可整体交给任意静态主机（Nginx / OSS / CDN）。
// 三个公开入口：
//   index.html        根入口，本题 A/B 更正对读（记者默认落地页）
//   compare.html      对读别名入口（同一 CompareApp）
//   publication.html  已冻结的主任务单版公开记录
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        compare: resolve(__dirname, 'compare.html'),
        publication: resolve(__dirname, 'publication.html'),
      },
    },
  },
});
