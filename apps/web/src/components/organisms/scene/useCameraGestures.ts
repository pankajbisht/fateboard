import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { useStore } from '@store';
import { dollyBy, orbitBy, panBy, targetOf } from '@/scene/camera/control';
import type { Scene, SceneCamera } from '@/scene/schema/types';

/** degrees turned by dragging across the whole picture, and the pixels before a press becomes a drag */
const TURN = 180;
const SLOP = 3;
const ZOOM_PER_PIXEL = 0.0015;

/**
 * The camera by hand on the scene stage: drag the empty picture to circle the characters (Shift, the right or middle
 * button: slide), scroll or pinch to come closer. With nothing selected the arrow keys do the same and + / − zoom.
 * One drag is one undo step.
 */
export function useCameraGestures(svg: RefObject<SVGSVGElement | null>, scene: Scene | null) {
    const edit = useStore((s) => s.editStudioScene);
    const pointers = useRef(new Map<number, { x: number; y: number }>());
    const drag = useRef<{ key: string; moved: boolean; pan: boolean } | null>(null);

    /** applies `change` to the camera as it is now (several events can arrive before a render) */
    const move = (change: (c: SceneCamera, s: Scene) => SceneCamera, key: string) => {
        const now = useStore.getState().studioScene;
        if (now) edit({ kind: 'camera', patch: change(now.camera, now) }, key);
    };
    const moveRef = useRef(move);
    useEffect(() => {
        moveRef.current = move;
    });

    // a wheel listener that may stop the page from scrolling
    useEffect(() => {
        const el = svg.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const factor = Math.exp(e.deltaY * ZOOM_PER_PIXEL);
            moveRef.current((c, s) => dollyBy(c, targetOf(s), factor), 'cam-wheel');
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [svg, scene?.id]);

    const end = (e: PointerEvent) => {
        pointers.current.delete(e.pointerId);
        if (!pointers.current.size) drag.current = null;
    };
    const onPointerDown = (e: PointerEvent) => {
        svg.current?.setPointerCapture?.(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        drag.current = {
            key: `gesture:cam-${Date.now()}`,
            moved: false,
            pan: e.shiftKey || e.button === 1 || e.button === 2,
        };
    };
    const onPointerMove = (e: PointerEvent) => {
        const d = drag.current;
        const last = pointers.current.get(e.pointerId);
        if (!d || !last) return;
        if (e.buttons === 0) return end(e);
        const dx = e.clientX - last.x;
        const dy = e.clientY - last.y;
        if (!d.moved && Math.hypot(dx, dy) < SLOP) return;
        d.moved = true;
        const others = [...pointers.current].filter(([id]) => id !== e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const size = svg.current?.getBoundingClientRect().height || 600;
        if (others.length) {
            // two fingers: pinch to come closer
            const [, o] = others[0];
            const before = Math.hypot(last.x - o.x, last.y - o.y);
            const after = Math.hypot(e.clientX - o.x, e.clientY - o.y);
            if (before > 0 && after > 0)
                move((c, s) => dollyBy(c, targetOf(s), before / after), d.key);
        } else if (d.pan) move((c, s) => panBy(c, targetOf(s), dx / size, dy / size), d.key);
        else
            move((c, s) => orbitBy(c, targetOf(s), (-dx / size) * TURN, (dy / size) * TURN), d.key);
    };

    /** arrows and + / − with nothing selected; true when the key was the camera's */
    const onKeyDown = (e: KeyboardEvent): boolean => {
        if (e.metaKey || e.ctrlKey || e.altKey) return false;
        const arrows: Record<string, [number, number]> = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
        };
        const a = arrows[e.key];
        const zoom = e.key === '+' || e.key === '=' ? 0.9 : e.key === '-' ? 1.1 : 0;
        if (a && e.shiftKey)
            move((c, s) => panBy(c, targetOf(s), -a[0] * 0.05, -a[1] * 0.05), 'cam-keys');
        else if (a) move((c, s) => orbitBy(c, targetOf(s), a[0] * 10, -a[1] * 5), 'cam-keys');
        else if (zoom) move((c, s) => dollyBy(c, targetOf(s), zoom), 'cam-keys');
        else return false;
        e.preventDefault();
        return true;
    };

    return { onPointerDown, onPointerMove, onPointerEnd: end, onKeyDown };
}
