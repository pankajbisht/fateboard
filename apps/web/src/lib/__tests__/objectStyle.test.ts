import { Circle, Gradient, Rect, Shadow, Textbox } from 'fabric';
import { describe, expect, it } from 'vitest';
import { applyStyle, readStyle, similarKey } from '../objectStyle';

const gradient = () =>
    new Gradient({
        type: 'linear',
        gradientUnits: 'percentage',
        coords: { x1: 0, y1: 0, x2: 1, y2: 0 },
        colorStops: [
            { offset: 0, color: '#ff0000' },
            { offset: 1, color: '#0000ff' },
        ],
    });

describe('copy / paste style', () => {
    it('takes the look, never the size, place or a shared gradient / shadow instance', () => {
        const from = new Rect({
            width: 10,
            fill: gradient(),
            strokeWidth: 5,
            strokeDashArray: [4, 2],
            opacity: 0.5,
            shadow: new Shadow({ blur: 8, color: '#000' }),
        });
        const to = new Circle({ radius: 30, left: 7, fill: '#00ff00' });
        const before = to.fill;
        applyStyle(to, readStyle(from));
        expect(to.fill).toBeInstanceOf(Gradient);
        expect(to.fill).not.toBe(from.fill);
        expect(to.fill).not.toBe(before);
        expect(to.shadow).toBeInstanceOf(Shadow);
        expect(to.shadow).not.toBe(from.shadow);
        expect([to.strokeWidth, to.opacity, to.radius, to.left]).toEqual([5, 0.5, 30, 7]);
        expect(to.strokeDashArray).toEqual([4, 2]);
    });

    it('removes a shadow the source does not have', () => {
        const to = new Rect({ shadow: new Shadow({ blur: 8 }) });
        applyStyle(to, readStyle(new Rect()));
        expect(to.shadow).toBeNull();
    });

    it('text gets the type settings but keeps its words; a shape ignores them', () => {
        const from = new Textbox('Title', { fontSize: 40, fontWeight: 'bold', fill: '#123456' });
        const text = new Textbox('Body', { fontSize: 12 });
        applyStyle(text, readStyle(from));
        expect([text.text, text.fontSize, text.fontWeight, text.fill]).toEqual([
            'Body',
            40,
            'bold',
            '#123456',
        ]);
        const rect = new Rect();
        applyStyle(rect, readStyle(from));
        expect(rect.fill).toBe('#123456');
        expect(rect).not.toHaveProperty('fontSize');
    });
});

describe('similar', () => {
    it('compares colours without case, gradients by value, and nothing with nothing', () => {
        const key = (fill: unknown) => similarKey(new Rect({ fill } as object), 'fill');
        expect(key('#FF0000')).toBe(key('#ff0000'));
        expect(key(gradient())).toBe(key(gradient()));
        expect(key('#ff0000')).not.toBe(key(gradient()));
        expect(key('')).toBeNull();
        expect(similarKey(new Rect(), 'font')).toBeNull();
        expect(similarKey(new Textbox('a', { fontSize: 12 }), 'font')).toBe(
            similarKey(new Textbox('b', { fontSize: 12 }), 'font'),
        );
    });
});
