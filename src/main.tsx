import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DashboardGate } from './components/DashboardGate';
import { UpdateBanner } from './components/layout/UpdateBanner';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DashboardGate>
      <UpdateBanner />
      <App />
    </DashboardGate>
  </React.StrictMode>
);
