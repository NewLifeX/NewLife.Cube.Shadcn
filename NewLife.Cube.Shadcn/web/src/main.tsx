import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { extractTokenFromHash } from '@newlifex/cube';
import App from './App';
import { api } from './api';
import './index.css';

// SSO 回跳：令牌在 #token= 片段中，渲染前写入 TokenManager 并清理地址栏
const ssoToken = extractTokenFromHash();
if (ssoToken) {
  api.tokenManager.setToken(ssoToken);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  window.setTimeout(() => {
    if (window.location.hash.includes('token=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, 0);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
