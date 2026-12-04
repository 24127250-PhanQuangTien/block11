import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/outfit/wght.css';
import '@fontsource-variable/open-sans/wght.css';
import App from './App.jsx';
import { applyTheme, getTheme } from './theme.js';
import './styles.css';

applyTheme(getTheme());

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
