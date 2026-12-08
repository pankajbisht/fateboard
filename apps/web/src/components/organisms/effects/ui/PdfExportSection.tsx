import { documentPages } from '@/lib/document/pageSetup';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@/store';
import { downloadBlob } from '@/lib/export/downloadBlob';
import Input from '@/components/atoms/Input';
import { Select } from '@/components/atoms/Select';
import { Field } from '@/components/molecules/Field';
import LabeledToggle from '@/components/molecules/LabeledToggle';
import { PanelAction } from '@/components/molecules/PanelAction';
import { PanelSection } from '@/components/molecules/PanelSection';
import { SegmentedControl } from '@/components/molecules/SegmentedControl';

type Scope = 'all' | 'current';
type Quality = 'vector' | 'high' | 'small' | 'lossless';

const DPI_OPTIONS = [
    { value: 96, label: 'Screen (96 dpi)' },
    { value: 150, label: 'Draft print (150 dpi)' },
    { value: 300, label: 'Print (300 dpi)' },
];
const QUALITY_OPTIONS: { value: Quality; label: string }[] = [
    { value: 'vector', label: 'Vector (sharp at any size)' },
    { value: 'high', label: 'High (JPEG)' },
    { value: 'small', label: 'Smaller file (JPEG)' },
    { value: 'lossless', label: 'Lossless (bigger, crisp line art)' },
];
const QUALITY: Record<Quality, number | 'lossless'> = {
    vector: 0.92, // the pictures in it
    high: 0.92,
    small: 0.8,
    lossless: 'lossless',
};

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Export > PDF (2026-12-01, ROADMAP F6): every page (or this one) as a print PDF, page sizes from the pages,
 * with bleed and crop marks from Pages > Page setup. Pages are shown one after another on the board while it
 * renders (the same drawing as on screen: layers, master pages, page numbers), then the open page comes back.
 */
export function PdfExportSection() {
    const s = useStore(
        useShallow((st) => ({
            canvas: st.canvas,
            pageCount: st.pages?.length ?? 0,
            boardMode: st.boardMode,
        })),
    );
    const [scope, setScope] = useState<Scope>('all');
    const [dpi, setDpi] = useState(300);
    const [quality, setQuality] = useState<Quality>('high');
    const [bleed, setBleed] = useState(true);
    const [marks, setMarks] = useState(false);
    const [name, setName] = useState('fateboard');
    const [progress, setProgress] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const whiteboard = s.boardMode === 'whiteboard';

    const run = async () => {
        const state = useStore.getState();
        const start = state.currentPageId;
        const all = () => documentPages(state.pages, start, state.pageRole).map((p) => p.id);
        const ids = scope === 'all' ? all() : start ? [start] : [];
        if (ids.length === 0) return;
        setError(null);
        setProgress(0);
        try {
            const { createPdfExport } = await import('@/lib/export/pdfExport');
            const pdf = createPdfExport(quality === 'vector');
            for (const [i, id] of ids.entries()) {
                if (useStore.getState().currentPageId !== id)
                    await useStore.getState().switchPage(id);
                await nextFrame();
                const canvas = useStore.getState().canvas;
                if (!canvas) throw new Error('The board closed while exporting.');
                canvas.discardActiveObject();
                await pdf.add(
                    canvas,
                    { dpi, bleed, cropMarks: marks, quality: QUALITY[quality] },
                    useStore.getState().pageUnderlay(),
                );
                setProgress((i + 1) / ids.length);
            }
            const file = `${name.trim() || 'fateboard'}.pdf`;
            const bytes = await pdf.finish(name.trim() || 'fateboard');
            downloadBlob(
                new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
                file,
            );
            useStore.getState().showToast?.({ message: `Saved ${file} (${ids.length} pages)` });
        } catch (err) {
            console.error('[export] PDF failed', err);
            setError(err instanceof Error ? err.message : 'The PDF could not be made.');
        } finally {
            const now = useStore.getState();
            if (start && now.currentPageId !== start) await now.switchPage(start);
            setProgress(null);
        }
    };

    const busy = progress !== null;

    return (
        <PanelSection title="PDF (print)" collapsible>
            <div className="flex flex-col gap-3">
                {whiteboard ? (
                    <p className="text-sm text-ink-muted">
                        PDF export needs pages: switch the board to Design mode.
                    </p>
                ) : (
                    <>
                        <Field wrap label="Pages">
                            <SegmentedControl<Scope>
                                aria-label="Pages to export"
                                value={scope}
                                onChange={setScope}
                                options={[
                                    { value: 'all', label: `All (${s.pageCount})` },
                                    { value: 'current', label: 'This page' },
                                ]}
                            />
                        </Field>
                        <Field wrap label="Resolution">
                            <Select<number>
                                aria-label="PDF resolution"
                                value={dpi}
                                onChange={setDpi}
                                disabled={busy}
                                options={DPI_OPTIONS}
                            />
                        </Field>
                        <Field wrap label="Quality">
                            <Select<Quality>
                                aria-label="PDF quality"
                                value={quality}
                                onChange={setQuality}
                                disabled={busy}
                                options={QUALITY_OPTIONS}
                            />
                        </Field>
                        {quality === 'vector' && (
                            <p className="text-caption text-ink-muted">
                                Shapes and letters stay sharp, text can be searched. Photos, shadows
                                and other effects are pictures at the resolution above.
                            </p>
                        )}
                        <LabeledToggle
                            label="Include bleed"
                            hint="Art past the trim, from Pages > Page setup (the PDF keeps the trim box)"
                            checked={bleed}
                            onChange={setBleed}
                        />
                        <LabeledToggle
                            label="Trim marks"
                            hint="Marks at the page corners and the slug around every page"
                            checked={marks}
                            onChange={setMarks}
                        />
                        <Input
                            aria-label="PDF file name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            disabled={busy}
                        />
                        {error && (
                            <p role="alert" className="text-sm text-danger">
                                {error}
                            </p>
                        )}
                        <PanelAction
                            icon="download"
                            loading={busy}
                            onClick={() => void run()}
                            disabled={!s.canvas || busy}
                        >
                            {busy
                                ? `Making PDF… ${Math.round((progress ?? 0) * 100)}%`
                                : 'Export PDF'}
                        </PanelAction>
                    </>
                )}
            </div>
        </PanelSection>
    );
}

export default PdfExportSection;
