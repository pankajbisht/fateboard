import { useEffect, useRef, useState } from 'react';
import { useHarmonyBase } from '@hooks/useHarmonyBase';
import { useT } from '@hooks/useT';
import {
    HARMONIES,
    harmonyColors,
    harmonyGradient,
    hasHue,
    isToneHarmony,
    type HarmonyId,
} from '@/lib/colorHarmony';
import { formatColor, hexToRgb, normalizeHex } from '@/lib/colorMath';
import type { FillSnapshot, GradientFill } from '@/lib/fillStyle';
import { Button } from '../atoms/Button';
import { Icon } from '../atoms/Icon';
import { IconButton } from '../atoms/IconButton';
import { FillColorWheel } from './FillColorWheel';

type Props = {
    /** The selection's fill (the base is its solid color, or the first gradient stop). */
    fill: FillSnapshot;
    /** Fill the selection with one color. */
    onSolid: (hex: string) => void;
    /** Fill the selection with a gradient. */
    onGradient: (gradient: GradientFill) => void;
};

const COPIED_MS = 1200;

/** Black or white, whichever reads better on `hex` (the check mark on the current swatch). */
const inkOn = (hex: string) => {
    const { r, g, b } = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#000000' : '#ffffff';
};

/**
 * Fill & Shadow "Color harmony": for a solid fill the colour wheel (`FillColorWheel`) first, then the
 * schemes of the fill color, one card each (name, hint,
 * swatch strip with hex values). A swatch fills the selection; Gradient makes the scheme the fill
 * gradient; copy puts the hex values on the clipboard. Grays show Shades and Monochromatic only.
 */
export function FillHarmony({ fill, onSolid, onGradient }: Props) {
    const t = useT();
    const current = normalizeHex(fill.color ?? fill.gradient?.stops[0]?.color ?? '');
    const [base, markPicked] = useHarmonyBase(fill.kind === 'none' ? null : current);

    const [copied, setCopied] = useState<HarmonyId | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        [],
    );
    const copy = async (id: HarmonyId, colors: string[]) => {
        try {
            await navigator.clipboard.writeText(
                colors.map((c) => formatColor(c, 'hex')).join(', '),
            );
            setCopied(id);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(null), COPIED_MS);
        } catch (err) {
            console.error('[FillHarmony] copy failed', err);
        }
    };

    if (!base) {
        return (
            <p className="text-caption text-ink-muted">
                {t('appearance.noColor', 'Give it a fill color to see its harmonies.')}
            </p>
        );
    }
    const gray = !hasHue(base);
    const rows = gray ? HARMONIES.filter((h) => isToneHarmony(h.id)) : HARMONIES;

    return (
        <>
            {fill.kind === 'solid' && current && (
                <FillColorWheel color={current} onChange={onSolid} />
            )}
            <div
                role="group"
                aria-label={t('appearance.harmony', 'Color harmony')}
                className="flex flex-col gap-2"
            >
                {gray && (
                    <p className="text-caption text-ink-muted">
                        {t(
                            'appearance.gray',
                            'Grays have no hue: give it a color to see the other harmonies.',
                        )}
                    </p>
                )}
                {rows.map((h) => {
                    const colors = harmonyColors(base, h.id);
                    const name = t(`appearance.harmony.${h.id}`, h.label);
                    return (
                        <div key={h.id} className="rounded-md border border-line p-2">
                            <div className="flex items-start gap-1">
                                <div className="min-w-0 flex-1 leading-tight">
                                    <div className="truncate text-xs font-medium text-ink">
                                        {name}
                                    </div>
                                    <div className="truncate text-caption text-ink-muted">
                                        {t(`appearance.harmonyHint.${h.id}`, h.hint)}
                                    </div>
                                </div>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={t(
                                        'appearance.gradientFrom',
                                        'Gradient from {name}',
                                        { name },
                                    )}
                                    title={t(
                                        'appearance.gradientTitle',
                                        'Fill with a gradient of the {name} colors',
                                        { name },
                                    )}
                                    onClick={() => {
                                        markPicked(colors[0]);
                                        onGradient(harmonyGradient(colors, fill.gradient));
                                    }}
                                >
                                    {t('appearance.gradient', 'Gradient')}
                                </Button>
                                <IconButton
                                    size="sm"
                                    icon={<Icon name={copied === h.id ? 'check' : 'copy'} />}
                                    aria-label={t('appearance.copyColors', 'Copy {name} colors', {
                                        name,
                                    })}
                                    title={
                                        copied === h.id
                                            ? t('appearance.copied', 'Copied')
                                            : t('appearance.copyHex', 'Copy the hex values')
                                    }
                                    onClick={() => copy(h.id, colors)}
                                />
                            </div>
                            <div className="mt-1.5 flex overflow-hidden rounded-md border border-line-strong">
                                {colors.map((c, i) => {
                                    const active = c === current && fill.kind === 'solid';
                                    return (
                                        <button
                                            key={`${c}-${i}`}
                                            type="button"
                                            aria-label={t(
                                                'appearance.swatch',
                                                '{name} color {color}',
                                                { name, color: c },
                                            )}
                                            title={t('appearance.fillWith', 'Fill with {color}', {
                                                color: formatColor(c, 'hex'),
                                            })}
                                            aria-pressed={active}
                                            onClick={() => {
                                                markPicked(c);
                                                onSolid(c);
                                            }}
                                            className="flex h-8 flex-1 cursor-pointer items-center justify-center hover:ring-2 hover:ring-inset hover:ring-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400"
                                            style={{ backgroundColor: c, color: inkOn(c) }}
                                        >
                                            {active && <Icon name="check" />}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="mt-0.5 flex">
                                {colors.map((c, i) => (
                                    <span
                                        key={`${c}-${i}`}
                                        className="flex-1 truncate text-center font-mono text-[10px] uppercase text-ink-muted"
                                    >
                                        {c.slice(1)}
                                    </span>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
        </>
    );
}

export default FillHarmony;
