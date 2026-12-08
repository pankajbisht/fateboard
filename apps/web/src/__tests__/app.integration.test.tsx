import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

// Mock heavy pages so mounting the router doesn't pull in large dependencies
vi.mock('@/components/pages/Editor/Editor.tsx', () => ({
    default: () => <div data-testid="editor-mock">Editor Page Mock</div>,
}));
vi.mock('@/components/pages/Setting/EditorSettingPage.tsx', () => ({
    default: () => <div data-testid="setting-mock">Setting Page Mock</div>,
}));
vi.mock('@/components/pages/NotFound/NotFoundPage.tsx', () => ({
    default: () => <div data-testid="notfound-mock">Not Found Mock</div>,
}));
vi.mock('@/components/pages/Command/CommandPalette.tsx', () => ({
    default: () => <div data-testid="command-mock">Command Palette Mock</div>,
}));

// Lightweight Fabric mock to avoid pulling in native canvas implementation
vi.mock('fabric', () => {
    class Canvas {
        node: unknown;
        constructor(node: unknown) {
            this.node = node;
        }
        toJSON() {
            return {};
        }
        on() {
            /* noop */
        }
        off() {
            /* noop */
        }
        dispose() {
            /* noop */
        }
        requestRenderAll() {
            /* noop */
        }
        renderAll() {
            /* noop */
        }
        getActiveObject() {
            return null;
        }
    }

    const PencilBrush = function () {};
    const CircleBrush = function () {};
    const SprayBrush = function () {};
    const PatternBrush = function () {};
    const Pattern = function () {};
    const EraserBrush = function () {};
    // the stamp brush engine and the layer blur extend / patch these when their modules load
    class FabricObject {
        static cacheProperties: string[] = [];
        render() {}
        _createBaseSVGMarkup() {
            return '';
        }
    }
    // … and so do the extra paints (installPaintStack)
    class Gradient {}
    class FabricText extends FabricObject {}
    class Line extends FabricObject {}
    class Path extends FabricObject {}
    // installShapeCaching changes the defaults of the simple shapes
    class Rect extends FabricObject {}
    class BaseBrush {}
    // RootLayout keeps images that cannot load as placeholders (installMissingImages)
    class FabricImage {
        static fromObject() {}
    }

    return {
        Canvas,
        Path, // arrowheads patch it (lib/canvas/solidArrowHeads)
        Rect,
        Circle: Rect,
        Ellipse: Rect,
        Triangle: Rect,
        Polygon: Rect,
        Polyline: Rect,
        // RootLayout applies the selection chrome to Fabric's defaults when it loads (BUG-209)
        InteractiveFabricObject: { ownDefaults: {} },
        PencilBrush,
        CircleBrush,
        SprayBrush,
        PatternBrush,
        Pattern,
        EraserBrush,
        FabricObject,
        FabricText,
        Gradient,
        Line,
        BaseBrush,
        FabricImage,
        classRegistry: { setClass() {} },
        fabric: { Canvas },
    };
});

import App from '@/App';
import { loadRootLayout } from '@/app/routes/appRoutes';

describe('App integration (single test)', () => {
    it('renders marketing site and navigates to editor when CTA clicked', async () => {
        render(<App />);

        // Marketing page content should be visible
        // pages are lazy-loaded chunks: wait for the landing page
        expect(await screen.findByText(/Draw the Fate/i)).toBeInTheDocument();
        // BUG-132: the hero says what the product is, in words people search for
        expect(screen.getByText(/free online whiteboard/i)).toBeInTheDocument();

        // the click loads the store chunk: cold, that alone can take the second findBy waits (BUG-296)
        await loadRootLayout();

        // Click the primary CTA to navigate to /draw
        const cta = screen.getByRole('link', { name: /Start Now/i });
        fireEvent.click(cta);

        // After navigation, the Editor mock should appear
        expect(await screen.findByTestId('editor-mock')).toBeInTheDocument();
    }, 20000);
});
