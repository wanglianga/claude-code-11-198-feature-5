import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import CompareApp from './CompareApp';
import './compare.css';

// 根入口 index.html：本题（feature-5）的公开 A/B 更正对读。
// 单版公开记录主入口迁移到 publication.html（src/publication.tsx → App）。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CompareApp />
  </StrictMode>,
);
