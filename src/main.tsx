import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installVitePreloadErrorHandler } from './services/lazyWithRetry';

installVitePreloadErrorHandler();

createRoot(document.getElementById('root')!).render(<App />);
