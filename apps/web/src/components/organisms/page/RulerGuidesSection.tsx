import { useStore } from '@store';
import { useUnit } from '@hooks/useUnit';
import { useT } from '@hooks/useT';
import { fromUnit, toUnit, unitPrecision } from '@/lib/units';
import type { GuideAxis } from '@/lib/document/rulerGuides';
import Button from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import { NumberField } from '../../atoms/NumberField';
import { PanelSection } from '../../molecules/PanelSection';

/** Pages panel: the page's ruler guides by position, so they can be added, set and removed without a mouse. */
export function RulerGuidesSection() {
    const guides = useStore((s) => s.rulerGuides);
    const change = useStore((s) => s.changeRulerGuide);
    const clear = useStore((s) => s.clearRulerGuides);
    const width = useStore((s) => s.selectedPreset?.width ?? 0);
    const height = useStore((s) => s.selectedPreset?.height ?? 0);
    const unit = useUnit();
    const t = useT();
    const names: Record<GuideAxis, string> = {
        x: t('pages.vertical', 'Vertical'),
        y: t('pages.horizontal', 'Horizontal'),
    };
    const count = guides.x.length + guides.y.length;

    return (
        <PanelSection
            title={t('pages.guidesCount', 'Ruler guides ({count})', { count })}
            description={t(
                'pages.rulerHint',
                'Drag a guide out of a ruler, or add one in the middle of the page.',
            )}
            collapsible
            defaultOpen={false}
            actions={
                count > 0 && (
                    <Button size="sm" variant="ghost" onClick={clear}>
                        {t('pages.clearGuides', 'Clear')}
                    </Button>
                )
            }
        >
            <div className="flex gap-2">
                <Button size="sm" onClick={() => change('x', null, Math.round(width / 2))}>
                    {t('pages.addVertical', 'Add vertical')}
                </Button>
                <Button size="sm" onClick={() => change('y', null, Math.round(height / 2))}>
                    {t('pages.addHorizontal', 'Add horizontal')}
                </Button>
            </div>
            {count > 0 && (
                <ul
                    className="flex flex-col gap-1"
                    aria-label={t('pages.rulerGuides', 'Ruler guides')}
                >
                    {(['x', 'y'] as const).flatMap((axis) =>
                        guides[axis].map((pos, i) => (
                            <li key={`${axis}${i}`} className="flex items-center gap-2 text-xs">
                                <span className="w-20 text-ink-muted">{names[axis]}</span>
                                <NumberField
                                    label={axis.toUpperCase()}
                                    aria-label={t('pages.guide', '{axis} guide {n}', {
                                        axis: names[axis],
                                        n: i + 1,
                                    })}
                                    unit={unit === 'px' ? undefined : unit}
                                    precision={unitPrecision(unit)}
                                    value={toUnit(pos, unit)}
                                    onCommit={(v) => change(axis, i, fromUnit(v, unit))}
                                    className="min-w-0 flex-1"
                                />
                                <IconButton
                                    size="sm"
                                    tone="danger"
                                    aria-label={t('pages.removeGuide', 'Remove {axis} guide {n}', {
                                        axis: names[axis].toLowerCase(),
                                        n: i + 1,
                                    })}
                                    icon={<Icon name="xmark" />}
                                    onClick={() => change(axis, i, null)}
                                />
                            </li>
                        )),
                    )}
                </ul>
            )}
        </PanelSection>
    );
}
