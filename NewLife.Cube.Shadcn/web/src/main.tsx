import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { api } from './api';
import { parseSsoLoginFragment, rememberLoginSession, revokeRefreshSession } from './lib/tokenRefresh';
import './index.css';

// SSO 回跳：访问令牌与刷新令牌在 hash 片段中，渲染前写入登录态并清理地址栏
const ssoLogin = parseSsoLoginFragment(window.location.hash);
if (ssoLogin) {
  api.tokenManager.setToken(ssoLogin.accessToken);
  if (ssoLogin.refreshToken && ssoLogin.userName) {
    rememberLoginSession(true, ssoLogin.userName, ssoLogin.refreshToken);
  } else {
    revokeRefreshSession();
  }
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
