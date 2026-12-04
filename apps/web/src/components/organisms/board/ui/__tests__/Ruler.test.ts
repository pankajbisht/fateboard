import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { RULER_SIZE, Ruler, rulerColors } from '../Ruler';

afterEach(() => {
    document.documentElement.removeAttribute('style');
});

describe('Ruler colors (BUG-063)', () => {
    it('come from the theme tokens, so the rulers turn dark with the app', () => {
        const root = document.documentElement.style;
        root.setProperty('--color-surface-muted', '#172135');
        root.setProperty('--color-surface', '#0f1726');
        root.setProperty('--color-line-strong', '#34425e');
        root.setProperty('--color-ink-subtle', '#8c98ad');
        root.setProperty('--color-ink-muted', '#a3adc2');

        expect(rulerColors()).toEqual({
            bg: '#172135',
            page: '#0f1726',
            border: '#34425e',
            tick: '#8c98ad',
            text: '#a3adc2',
        });
    });
});

describe('Ruler size (BUG-291)', () => {
    // server markup = the first render, before any effect: the board is measured next to it
    const firstRender = (orientation: 'horizontal' | 'vertical') => {
        const host = document.createElement('div');
        host.innerHTML = renderToStaticMarkup(
            createElement(Ruler, { orientation, length: 0, origin: 0, scale: 1, extent: 1920 }),
        );
        return host.querySelector('canvas')!.style;
    };

    it('has its size from the first render, never the 300 × 150 default of a canvas', () => {
        expect(firstRender('vertical').width).toBe(`${RULER_SIZE}px`);
        expect(firstRender('horizontal').height).toBe(`${RULER_SIZE}px`);
        expect(firstRender('horizontal').width).toBe('0px');
    });
});
