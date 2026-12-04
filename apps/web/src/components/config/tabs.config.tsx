import { lazy } from 'react';

// Every tab but Fill & Shadow, Pages and Layers loads on first open (docs/PERFORMANCE_AUDIT.md P5).
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, key: K) =>
    lazy(() => load().then((m) => ({ default: m[key] })));
const ExportCanvas = lazy(() => import('../organisms/effects/ui/ExportCanvas'));
const PdfExportSection = lazy(() => import('../organisms/effects/ui/PdfExportSection'));
const Filters = lazy(() => import('../organisms/filter/ui/Filters'));
const TemplatesPanel = lazy(() => import('../organisms/effects/ui/TemplatesPanel'));
const FontTemplatePanel = lazy(() => import('../organisms/fonts'));
const PathEffects = named(() => import('../organisms/effects/ui/PathEffects'), 'PathEffects');
const RepeatAlongPath = named(
    () => import('../organisms/effects/ui/RepeatAlongPath'),
    'RepeatAlongPath',
);
const RepeatRadially = named(
    () => import('../organisms/effects/ui/RepeatRadially'),
    'RepeatRadially',
);
const SymmetryPanel = named(() => import('../organisms/SymmetryPanel'), 'SymmetryPanel');
const AutomataPanel = named(() => import('../organisms/generators/AutomataPanel'), 'AutomataPanel');
const FractalPanel = named(() => import('../organisms/generators/FractalPanel'), 'FractalPanel');
const SharedStylesPanel = named(
    () => import('../organisms/styles/SharedStylesPanel'),
    'SharedStylesPanel',
);
const ComponentsPanel = named(
    () => import('../organisms/components/ComponentsPanel'),
    'ComponentsPanel',
);
const MacroPanel = named(() => import('../organisms/generators/MacroPanel'), 'MacroPanel');
import { FillShadowPanel } from '../organisms/FillShadowPanel';
import LayersTab from '../organisms/layer/LayersTab';
import PagePanel from '../organisms/page/PagePanel';

export const TABS_CONFIG = [
    // Pages and Layers moved here from the left rail (owner, 2026-11-28)
    {
        id: 'pages',
        label: 'Pages',
        icon: 'file-lines',
        closable: false,
        fullSize: true,
        content: () => <PagePanel />,
    },
    {
        id: 'layers',
        label: 'Layers',
        icon: 'layer-group',
        closable: false,
        fullSize: true,
        content: () => <LayersTab />,
    },
    {
        id: 'appearance',
        label: 'Fill & Shadow',
        icon: 'palette',
        closable: false,
        content: () => <FillShadowPanel />,
    },
    {
        id: 'styles',
        label: 'Styles',
        icon: 'droplets',
        closable: false,
        content: () => <SharedStylesPanel />,
    },
    {
        id: 'components',
        label: 'Components',
        icon: 'component',
        closable: false,
        content: () => <ComponentsPanel />,
    },
    {
        id: 'templates',
        label: 'Templates',
        icon: 'templates',
        closable: false,
        fullSize: true,
        content: () => <TemplatesPanel />,
    },
    {
        id: 'fonttemplates',
        label: 'Font Templates',
        icon: 'text-height',
        closable: false,
        fullSize: true,
        content: () => <FontTemplatePanel />,
    },
    {
        id: 'tiling',
        label: 'Tiling Tools',
        icon: 'tiling',
        closable: false,
        content: () => <PathEffects />,
    },
    {
        id: 'rotate',
        label: 'Rotate Tools',
        icon: 'rotate',
        closable: false,
        content: () => <RepeatRadially />,
    },

    {
        id: 'symmetry',
        label: 'Symmetry',
        icon: 'kaleidoscope',
        closable: false,
        content: () => <SymmetryPanel />,
    },
    {
        id: 'along-path',
        label: 'Along Path',
        icon: 'along-path',
        closable: false,
        content: () => <RepeatAlongPath />,
    },
    {
        id: 'filter',
        label: 'Filter Tools',
        icon: 'sliders',
        closable: false,
        content: () => <Filters />,
    },

    {
        id: 'fractals',
        label: 'Fractals',
        icon: 'snowflake',
        closable: false,
        content: () => <FractalPanel />,
    },
    {
        id: 'automata',
        label: 'Cellular Automata',
        icon: 'cellular-automata',
        closable: false,
        content: () => <AutomataPanel />,
    },
    {
        id: 'macro',
        label: 'Macro',
        icon: 'macro',
        closable: false,
        content: () => <MacroPanel />,
    },

    {
        id: 'export',
        label: 'Export',
        icon: 'file-export',
        closable: false,
        content: () => (
            <>
                <ExportCanvas />
                <PdfExportSection />
            </>
        ),
    },

    // Animate moved to the bottom timeline dock (TimelineDock, 2026-11-17)
    // {
    //     id: 'svgviewer',
    //     label: 'SVG Viewer',
    //     icon: 'code',
    //     closable: false,
    //     content: () => <SVGViewer />,
    // },
    // {
    //     id: 'layer',
    //     label: 'Layers',
    //     icon: 'layer-group',
    //     closable: false,
    //     content: () => <div>Appearance</div>,
    // },
    // {
    //     id: 'align',
    //     label: 'Align and Distribute',
    //     icon: 'align-left',
    //     closable: true,
    //     content: () => <div>Align and Distribute</div>,
    // },
    // {
    //     id: 'fill',
    //     label: 'Fill and Stroke',
    //     icon: 'palette',
    //     closable: true,
    //     content: () => <div>Fill and Stroke</div>,
    // },
] as const;
