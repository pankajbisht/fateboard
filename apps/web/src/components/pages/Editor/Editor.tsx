/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '@store';
import { useBoardMode } from '@hooks/useBoardMode';
import { usePreventPageZoom } from '@hooks/useTouchGestures';
import { useBoardFiles } from '@hooks/board/useBoardFiles';
import { Header } from '@/components/organisms/header/index.ts';
import EditorTemplate from '@/components/templates/Editor.template.tsx';
import { DockRoot } from '@/components/organisms/DockRoot.tsx';
import { Footer } from '@/components/organisms/footer/index.ts';
import { ContextMenu } from '@/components/organisms/ContextMenu.tsx';
import { TabTakenOverlay } from '@/components/organisms/TabTakenOverlay';
import { DistractionFreeExit } from '@/components/molecules/DistractionFree';
import editorsidebarconfig from '@/components/organisms/editorsidebar/editorsidebar.config.tsx';
// ONE board for both modes (replaces CanvasBoardFreeHand + the old CanvasBoard)
import { CanvasBoard } from '@/components/organisms/board/index.ts';
import type { EditorTool } from '@/components/organisms/editorsidebar/editorsidebar.type.ts';
import { EditorSidebar } from '@/components/organisms/editorsidebar/index.ts';
import { TimelineDock } from '@/components/organisms/animation/TimelineDock';

// full-screen workspace, loaded the first time it opens
const CharacterStudio = lazy(() => import('@/components/organisms/character/CharacterStudio'));
import type { CanvasPreset } from '@/components/organisms/board/board.type';
import { SIDE_PANEL_WIDTH, SIDE_RAIL_WIDTH } from '@/components/organisms/sidebar/sidebar.const';
import { SEO_ROUTES } from '@/app/seo/routes';
import { PATHS } from '@/app/routes/paths';

/**
 * The page's one level-one heading, for screen readers (BUG-247): the same words as the static SEO
 * fallback it replaces, so crawlers that run JavaScript read the same heading.
 */
const EDITOR_HEADING = SEO_ROUTES.find((r) => r.path === PATHS.draw)?.heading ?? 'Fateboard editor';

export type EditorPageProps = {
    onToolChange?: (tool: EditorTool) => void;
};

// ============================================================
// Editor page
// ============================================================

export default function EditorPage({ onToolChange }: EditorPageProps = {}) {
    const canvas = useStore((state) => state.canvas);
    usePreventPageZoom(); // a pinch zooms the board (useTouchGestures), never the page
    useBoardFiles(); // Ctrl+V of an outside picture, files dropped on the editor
    const distractionFree = useStore((state) => state.distractionFree);
    const activeTool = useStore((state) => state.activeTool);
    const setActiveTool = useStore((state) => state.setActiveTool);
    const characterStudioOpen = useStore((state) => state.characterStudioOpen);

    // The store is the single source of truth for the canvas size
    // (before: a second useState here that nothing else could see).
    const selectedPreset = useStore((s) => s.selectedPreset) as CanvasPreset;
    const setSelectedPreset = useStore((s) => s.setSelectedPreset);

    // Settings > Freehand ON = whiteboard, OFF = design (DECISIONS Q3, BUG-015)
    const isWhiteboard = useBoardMode() === 'whiteboard';

    // a link from Help can name the panel to open: /draw?panel=layers
    const [searchParams] = useSearchParams();
    // the Draw panel merged into Brush (2026-11-28): old ?panel=draw links open Brush
    const linkedParam = searchParams.get('panel');
    const linkedPanel = linkedParam === 'draw' ? 'brush' : linkedParam;

    const appliedCanvasRef = useRef<typeof canvas>(null);
    const linkedDrawDone = useRef(false);

    const handlePresetSelect = useCallback(
        (preset: CanvasPreset) => {
            setSelectedPreset(preset);
        },
        [setSelectedPreset],
    );

    // Give the sidebar config the wiring. The panel prop is `onSelectPreset`; `onPresetSelect` is
    // passed too so either naming in the config works. A plain array config is returned unchanged.
    const sidebarItems = useMemo(() => {
        const cfg: any = editorsidebarconfig;
        return typeof cfg === 'function'
            ? cfg({
                  selectedPreset,
                  onSelectPreset: handlePresetSelect,
                  onPresetSelect: handlePresetSelect,
              })
            : cfg;
    }, [selectedPreset, handlePresetSelect]);

    // Apply the current tool to a newly created Fabric canvas (the board recreates the canvas when
    // the mode switches). Normal tool changes are handled by the store's setActiveTool.
    useEffect(() => {
        if (!canvas) {
            appliedCanvasRef.current = null;
            return;
        }

        if (appliedCanvasRef.current === canvas) return;

        appliedCanvasRef.current = canvas;
        setActiveTool(activeTool);
    }, [canvas, activeTool, setActiveTool]);

    // /draw?panel=brush (or the old ?panel=draw) arrives ready to draw, ?panel=text ready to click and type.
    useEffect(() => {
        if (!canvas || linkedDrawDone.current) return;
        if (linkedPanel !== 'brush' && linkedPanel !== 'text') return;
        linkedDrawDone.current = true;
        setActiveTool(linkedPanel === 'text' ? 'text' : 'draw');
    }, [canvas, linkedPanel, setActiveTool]);

    // The brush slice owns canvas.freeDrawingBrush and re-applies it on every setting change (BUG-021).

    const handleToolChange = useCallback(
        (tool: EditorTool) => {
            setActiveTool(tool);
            onToolChange?.(tool);
        },
        [setActiveTool, onToolChange],
    );

    return (
        <>
            <EditorTemplate
                heading={EDITOR_HEADING}
                inert={characterStudioOpen}
                header={<Header />}
                leftSidebar={
                    <EditorSidebar
                        items={sidebarItems}
                        initialActiveId={linkedPanel ?? 'select'}
                        railWidth={SIDE_RAIL_WIDTH}
                        panelWidth={SIDE_PANEL_WIDTH}
                        defaultExpanded={!!linkedPanel}
                        onToolChange={handleToolChange}
                        activeTool={activeTool}
                    />
                }
                rightPanel={<DockRoot />}
                canvasBoard={
                    <CanvasBoard
                        mode={isWhiteboard ? 'whiteboard' : 'design'}
                        pageSize={selectedPreset}
                    />
                }
                bottomPanel={<TimelineDock />}
                footer={<Footer />}
                chromeHidden={distractionFree} // only the canvas (⌘\ / footer button)
            />

            <ContextMenu />
            <TabTakenOverlay />
            <DistractionFreeExit />
            {characterStudioOpen && (
                <Suspense fallback={null}>
                    <CharacterStudio />
                </Suspense>
            )}
        </>
    );
}
