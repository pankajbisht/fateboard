import { useStore } from '@store';
import { PageFrame } from './PageFrame';
import { RulerGuides } from './RulerGuides';

/** What lies over the design page on the board only: print frames, crop marks and ruler guides. */
export function PageOverlays(p: {
    left: number;
    top: number;
    scale: number;
    size: { width: number; height: number };
}) {
    const setup = useStore((s) => s.pageSetup);
    const at = { left: p.left, top: p.top, scale: p.scale };
    return (
        <>
            {setup && <PageFrame {...at} {...p.size} setup={setup} />}
            <RulerGuides {...at} />
        </>
    );
}
