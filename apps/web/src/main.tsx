import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { redirectLegacyHashUrl } from './app/seo/legacyHashUrl';
import { preloadRoute } from './app/routes/appRoutes';

redirectLegacyHashUrl(); // old /#/draw links → /draw, before the router reads the URL
preloadRoute(window.location.pathname); // layout + page chunks in parallel (BUG-209)

createRoot(document.getElementById('fateboard')!).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
