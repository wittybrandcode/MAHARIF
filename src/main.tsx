import { createRoot } from 'react-dom/client';
import './index.css';
import { StudioBootGateway } from './components/StudioBootGateway';
import { installVitePreloadErrorHandler } from './services/lazyWithRetry';
import { initPlatformBridge } from './services/platformBridge';

installVitePreloadErrorHandler();
initPlatformBridge();

(window as Window & { __MAHARIF_MOUNTED__?: boolean }).__MAHARIF_MOUNTED__ = true;
createRoot(document.getElementById('root')!).render(<StudioBootGateway />);
