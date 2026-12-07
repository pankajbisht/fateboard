import type { sceneGuides } from '@/scene/render/guides';

/** Drawn over the scene stage and never placed: the composition guides and the ring round the selection. */
export function StageOverlay({
    lines,
    box,
}: {
    lines: ReturnType<typeof sceneGuides>;
    box: { x0: number; y0: number; x1: number; y1: number } | undefined;
}) {
    return (
        <>
            {lines.map((g) => (
                <path
                    key={g.key}
                    d={g.d}
                    fill="none"
                    strokeWidth={g.key === 'horizon' ? 1.6 : 0.8}
                    strokeDasharray={g.key === 'grid' ? undefined : '6 5'}
                    style={{ stroke: 'var(--color-primary-500)' }}
                    opacity={g.key === 'grid' ? 0.45 : 0.8}
                    pointerEvents="none"
                />
            ))}
            {box && box.x1 > box.x0 && box.y1 > box.y0 && (
                <rect
                    x={box.x0}
                    y={box.y0}
                    width={box.x1 - box.x0}
                    height={box.y1 - box.y0}
                    rx={6}
                    fill="none"
                    strokeWidth={2}
                    strokeDasharray="8 6"
                    style={{ stroke: 'var(--color-primary-500)' }}
                    pointerEvents="none"
                />
            )}
        </>
    );
}

export default StageOverlay;
