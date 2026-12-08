// @vitest-environment node
import * as fabric from 'fabric';
import { describe, expect, it } from 'vitest';
import { installShapeCaching } from '../shapeCaching';

describe('object caching policy (BUG-149)', () => {
    it('simple shapes stay uncached after a reload; paths keep the cache', async () => {
        installShapeCaching();
        const rect = new fabric.Rect({ width: 10, height: 10 });
        expect(rect.objectCaching).toBe(false);
        const again = await fabric.Rect.fromObject(rect.toObject());
        expect(again.objectCaching).toBe(false);
        expect(new fabric.Circle({ radius: 4 }).objectCaching).toBe(false);
        expect(new fabric.Path('M 0 0 L 5 5').objectCaching).toBe(true);
        expect(new fabric.Rect({ objectCaching: true }).objectCaching).toBe(true);
    });
});
