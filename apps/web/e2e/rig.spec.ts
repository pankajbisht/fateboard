import { test, expect, type Editor } from './fixtures';
import type { Locator, Page } from '@playwright/test';

/**
 * Cut-out rigging (ROADMAP F4 item 9d): hang a part from another and it follows when the parent is dragged; with
 * Auto-key on, dragging the part turns its parent to reach it (IK) and keys it, and playback swings the part on
 * its joint; a saved pose keys again later; the rig and its poses survive a reload.
 */

type Mat = number[];
type Obj = {
    set: (p: object) => void;
    setCoords: () => void;
    setPositionByOrigin: (p: unknown, x: string, y: string) => void;
    getCenterPoint: () => { constructor: new (x: number, y: number) => unknown };
    calcTransformMatrix: () => Mat;
    angle: number;
    rig?: { parent?: string; pivot: [number, number]; bind?: Mat };
};
type Board = {
    getObjects: () => Obj[];
    requestRenderAll: () => void;
    getWidth: () => number;
};

/** Two bars side by side: the upper arm (centre 300, 300) and the forearm (420, 300), 120 × 24 each. */
async function twoBars(editor: Editor, page: Page) {
    await editor.addShape('Rectangle');
    await editor.addShape('Rectangle');
    await page.evaluate(() => {
        const c = window.__fateboard!.state('canvas') as Board;
        const objs = c.getObjects();
        objs.forEach((o, i) => {
            const P = o.getCenterPoint().constructor;
            o.set({ width: 120, height: 24, scaleX: 1, scaleY: 1, angle: 0, skewX: 0 });
            o.setPositionByOrigin(new P(300 + i * 120, 300), 'center', 'center');
            o.setCoords();
        });
        c.requestRenderAll();
    });
}

/** The forearm's joint on the board and where it sits on the upper arm (its own space). */
const bones = (page: Page) =>
    page.evaluate(() => {
        const c = window.__fateboard!.state('canvas') as Board;
        const [a, b] = c.getObjects();
        const ap = (m: Mat, [x, y]: number[]) => [
            m[0] * x + m[2] * y + m[4],
            m[1] * x + m[3] * y + m[5],
        ];
        const inv = (m: Mat) => {
            const d = m[0] * m[3] - m[1] * m[2];
            const [ia, ib, ic, id] = [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d];
            return [ia, ib, ic, id, -(ia * m[4] + ic * m[5]), -(ib * m[4] + id * m[5])];
        };
        const joint = ap(b.calcTransformMatrix(), b.rig?.pivot ?? [0, 0]);
        const onParent = ap(inv(a.calcTransformMatrix()), joint).map(
            (v) => Math.round(v * 10) / 10 + 0, // + 0: no -0
        );
        const tracks = window.__fateboard!.state('tracks') as Record<string, unknown>;
        return { joint, onParent, upper: a.angle, rig: b.rig, tracks: Object.keys(tracks).length };
    });

/** A scene point on screen (the page's box on screen, scaled from its size in scene px). */
const onScreen = (page: Page, x: number, y: number) =>
    page.evaluate(
        ([x, y]) => {
            const c = window.__fateboard!.state('canvas') as Board;
            const r = window.__fateboard!.pageRect()!;
            const k = r.width / c.getWidth();
            return [r.left + x * k, r.top + y * k] as const;
        },
        [x, y],
    );

async function dragScene(page: Page, from: [number, number], to: [number, number]) {
    const [x0, y0] = await onScreen(page, ...from);
    const [x1, y1] = await onScreen(page, ...to);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 8 });
    await page.mouse.up();
}

/** Hangs the forearm from the upper arm in the Pose pane; puts the upper arm's joint on its left end. */
async function rigged(editor: Editor, page: Page): Promise<Locator> {
    await twoBars(editor, page);
    const dock = await editor.openTimeline();
    await dock.getByRole('radio', { name: 'Pose', exact: true }).click();
    const [fx, fy] = await onScreen(page, 420, 300);
    await page.mouse.click(fx, fy);
    await dock.getByRole('combobox', { name: 'Hangs from' }).click();
    await page.getByRole('option').nth(1).click(); // the upper arm ("Nothing" is first)
    await expect.poll(() => bones(page).then((b) => b.onParent)).toEqual([60, 0]);
    // the shoulder: the upper arm's joint, 60 px left of its centre, with the arrow keys on its ring
    const [ux, uy] = await onScreen(page, 300, 300);
    await page.mouse.click(ux, uy);
    const ring = page.getByRole('button', { name: /^Joint of / });
    for (let i = 0; i < 6; i++) await ring.press('Shift+ArrowLeft');
    await expect
        .poll(() =>
            page.evaluate(
                () => (window.__fateboard!.state('canvas') as Board).getObjects()[0].rig?.pivot,
            ),
        )
        .toEqual([-60, 0]);
    return dock;
}

test('a hung part follows its parent; Auto-key: dragging it bends the arm, keyed and played back', async ({
    editor,
    page,
}) => {
    const dock = await rigged(editor, page);
    await expect(page.getByRole('group', { name: 'Bones' })).toBeVisible();

    // drag the upper arm (no Auto-key): the forearm stays on its end, nothing is keyed. Not selected first, so
    // the press lands on the bar, not on one of its handles
    await editor.clickEmptyCanvas();
    await dragScene(page, [300, 300], [360, 340]);
    await expect.poll(() => bones(page).then((b) => b.joint[1])).toBeGreaterThan(330);
    let b = await bones(page);
    expect(b.onParent).toEqual([60, 0]);
    expect(b.tracks).toBe(0);
    const rest = b.joint;

    // Auto-key, 15 frames in: drag the forearm down; the upper arm turns about the shoulder to reach it
    await dock.getByRole('switch', { name: 'Auto-key' }).click();
    for (let i = 0; i < 15; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    await dragScene(page, [rest[0] + 60, rest[1]], [rest[0] - 40, rest[1] + 120]);
    await expect.poll(() => bones(page).then((x) => x.tracks)).toBeGreaterThan(0);
    b = await bones(page);
    expect(Math.abs(b.upper)).toBeGreaterThan(20);
    expect(b.onParent).toEqual([60, 0]);
    const posed = b.upper;

    // playback: at the start the arm is at rest, at the key it reaches again, the joint always together
    await dock.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => bones(page).then((x) => x.upper)).toBe(0);
    expect((await bones(page)).joint.map(Math.round)).toEqual(rest.map(Math.round));
    for (let i = 0; i < 15; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    await expect.poll(() => bones(page).then((x) => x.upper)).toBeCloseTo(posed, 3);
    expect((await bones(page)).onParent).toEqual([60, 0]);
});

test('a saved pose keys again later; the rig and the poses are saved with the page', async ({
    editor,
    page,
}) => {
    const dock = await rigged(editor, page);
    await dock.getByRole('switch', { name: 'Auto-key' }).click();
    for (let i = 0; i < 10; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    await dragScene(page, [420, 300], [330, 400]);
    await expect.poll(() => bones(page).then((x) => Math.abs(x.upper))).toBeGreaterThan(20);
    const reach = (await bones(page)).upper;

    await dock.getByRole('textbox', { name: 'Pose name' }).fill('Reach');
    await dock.getByRole('button', { name: 'Save pose' }).click();
    const list = dock.getByRole('list', { name: 'Saved poses' });
    await expect(list.getByText('Reach')).toBeVisible();

    // 20 frames later, still reaching from the key: back to rest first, then key the saved pose
    for (let i = 0; i < 20; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    await list.getByRole('button', { name: 'Key Reach', exact: true }).click();
    // a pose keeps turns to 0.01°
    await expect.poll(() => bones(page).then((x) => x.upper)).toBeCloseTo(reach, 1);
    await list.getByRole('button', { name: 'Key Reach mirrored' }).click();
    await expect.poll(() => bones(page).then((x) => x.upper)).toBeCloseTo(-reach, 1);

    await page.waitForTimeout(1500); // autosave debounce
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect
        .poll(() =>
            page.evaluate(
                () => (window.__fateboard!.state('canvas') as Board).getObjects()[1]?.rig?.parent,
            ),
        )
        .toBeTruthy();
    const again = page.getByRole('region', { name: 'Timeline' }); // still open: the dock remembers
    await again.getByRole('radio', { name: 'Pose', exact: true }).click();
    await expect(again.getByRole('list', { name: 'Saved poses' }).getByText('Reach')).toBeVisible();
});
