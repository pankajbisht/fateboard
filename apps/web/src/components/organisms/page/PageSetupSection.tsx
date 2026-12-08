import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { Button } from '@/components/atoms/Button';
import { NumberField } from '@/components/atoms/NumberField';
import { PanelSection } from '@/components/molecules/PanelSection';
import { SwitchField } from '@/components/molecules/LabeledToggle';
import { SelectField } from '@/components/molecules/SelectField';
import { useUnit } from '@hooks/useUnit';
import { useT } from '@hooks/useT';
import { fromUnit, toUnit, unitPrecision } from '@/lib/units';
import { normalizePageRole, type PageMargins } from '@/lib/document/pageSetup';

type PageRec = { id: string; name: string; canvasJSON?: Record<string, unknown> | null };

/**
 * Page setup (InDesign style, 2026-11-17), in the Pages panel: margins, columns, bleed, slug, facing pages, guides,
 * crop marks,
 * master pages and page numbers. Store: createDocumentSlice (saved per page).
 */
export function PageSetupSection() {
    const t = useT();
    const unit = useUnit();
    const margins: { key: keyof PageMargins; label: string }[] = [
        { key: 'top', label: t('pages.marginTop', 'Top margin') },
        { key: 'bottom', label: t('pages.marginBottom', 'Bottom margin') },
        { key: 'inside', label: t('pages.marginInside', 'Inside margin') },
        { key: 'outside', label: t('pages.marginOutside', 'Outside margin') },
    ];
    const setup = useStore((s) => s.pageSetup);
    const role = useStore((s) => s.pageRole);
    const masterId = useStore((s) => s.pageMasterId);
    const pages = useStore((s) => s.pages) as PageRec[];
    const currentPageId = useStore((s) => s.currentPageId);
    const a = useStore(
        useShallow((s) => ({
            setSetup: s.setPageSetup,
            setRole: s.setPageRole,
            applyMaster: s.applyMasterPage,
            insertNumber: s.insertPageNumber,
        })),
    );
    const masters = useMemo(
        () =>
            pages.filter(
                (p) =>
                    p.id !== currentPageId &&
                    normalizePageRole(p.canvasJSON?.pageRole) === 'master',
            ),
        [pages, currentPageId],
    );

    const unitLabel = unit === 'px' ? undefined : unit;
    const length = (label: string, px: number, onPx: (v: number) => void) => (
        <NumberField
            label={label}
            aria-label={label}
            unit={unitLabel}
            precision={unitPrecision(unit)}
            min={0}
            value={toUnit(px, unit)}
            onCommit={(v) => onPx(fromUnit(v, unit))}
            className="w-full"
        />
    );

    return (
        <PanelSection title={t('pages.setup', 'Page setup')} collapsible defaultOpen={false}>
            <div className="grid grid-cols-2 gap-2">
                {margins.map(({ key, label }) =>
                    length(label, setup.margins[key], (v) => a.setSetup({ margins: { [key]: v } })),
                )}
                <NumberField
                    label={t('pages.columns', 'Columns')}
                    aria-label={t('pages.columns', 'Columns')}
                    min={1}
                    max={24}
                    precision={0}
                    value={setup.columns}
                    onCommit={(v) => a.setSetup({ columns: v })}
                    className="w-full"
                />
                {length(t('pages.gutter', 'Column gap'), setup.gutter, (v) =>
                    a.setSetup({ gutter: v }),
                )}
                {length(t('pages.bleed', 'Bleed'), setup.bleed, (v) => a.setSetup({ bleed: v }))}
                {length(t('pages.slug', 'Slug'), setup.slug, (v) => a.setSetup({ slug: v }))}
            </div>
            <SwitchField
                label={t('pages.guides', 'Show guides')}
                hint={t(
                    'pages.guidesHint',
                    'Margins (magenta), columns (violet), bleed (red) and slug (blue)',
                )}
                checked={setup.guides}
                onChange={(guides) => a.setSetup({ guides })}
            />
            <SwitchField
                label={t('pages.cropMarks', 'Show crop marks')}
                hint={t(
                    'pages.cropMarksHint',
                    'Trim lines at the page corners; Export can add them to the file',
                )}
                checked={setup.cropMarks}
                onChange={(cropMarks) => a.setSetup({ cropMarks })}
            />
            <SwitchField
                label={t('pages.facing', 'Facing pages')}
                hint={t(
                    'pages.facingHint',
                    'Book spreads: inside margins at the spine, page 1 on the right',
                )}
                checked={setup.facing}
                onChange={(facing) => a.setSetup({ facing }, true)}
            />
            <Button variant="secondary" size="sm" onClick={() => a.setSetup({}, true)}>
                {t('pages.applyAll', 'Apply this setup to all pages')}
            </Button>
            <SwitchField
                label={t('pages.isMaster', 'This page is a master page')}
                hint={t('pages.isMasterHint', 'Its content is drawn under the pages that use it')}
                checked={role === 'master'}
                onChange={(on) => a.setRole(on ? 'master' : 'page')}
            />
            {role !== 'master' && (
                <SelectField<string>
                    label={t('pages.master', 'Master page')}
                    options={[
                        { value: '', label: t('pages.noMaster', 'None') },
                        ...masters.map((p) => ({ value: p.id, label: p.name })),
                    ]}
                    value={masterId ?? ''}
                    onChange={(id) => a.applyMaster(id || null)}
                />
            )}
            <Button variant="secondary" size="sm" onClick={() => a.insertNumber()}>
                {t('pages.insertNumber', 'Insert page number')}
            </Button>
        </PanelSection>
    );
}
