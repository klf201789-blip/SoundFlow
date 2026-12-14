import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ensureBrowserPreviewFallback } from './utils/browserFallback';
import './index.css';

ensureBrowserPreviewFallback();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
