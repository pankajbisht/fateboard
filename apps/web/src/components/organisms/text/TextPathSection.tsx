import { useEffect, useState } from 'react';
import { useStore } from '@store';
import { pathTextOf, textAndShape } from '@/store/slices/createTextPathSlice';
import type { TextPathSide } from '@/lib/canvas/textOnPath';
import Button from '../../atoms/Button';
import { SliderField } from '../../molecules/LabeledSlider';
import { PanelSection } from '../../molecules/PanelSection';
import { SegmentedControl } from '../../molecules/SegmentedControl';

/** Text panel › Text on a path: select a text and a shape together, then adjust how it runs. */
export function TextPathSection() {
    const canvas = useStore((s) => s.canvas);
    const put = useStore((s) => s.putTextOnPath);
    const setPath = useStore((s) => s.setTextPath);
    const takeOff = useStore((s) => s.takeTextOffPath);
    const [, redraw] = useState(0);

    useEffect(() => {
        if (!canvas) return;
        const refresh = () => redraw((n) => n + 1);
        const offs = [
            canvas.on('selection:created', refresh),
            canvas.on('selection:updated', refresh),
            canvas.on('selection:cleared', refresh),
        ];
        return () => offs.forEach((off) => off());
    }, [canvas]);

    const text = pathTextOf(canvas?.getActiveObject());
    const pair = textAndShape(canvas?.getActiveObjects() ?? []);
    const change = (c: { side?: TextPathSide; start?: number }, history = true) => {
        setPath(c, { history });
        redraw((n) => n + 1);
    };

    return (
        <PanelSection
            title="Text on a path"
            description={text ? undefined : 'Select a text and a shape (or a drawn line) together.'}
            collapsible
            defaultOpen={false}
        >
            {text ? (
                <>
                    <SegmentedControl<TextPathSide>
                        aria-label="Side of the path"
                        size="sm"
                        value={text.pathSide}
                        onChange={(side) => change({ side })}
                        options={[
                            { value: 'left', label: 'Outside' },
                            { value: 'right', label: 'Inside' },
                        ]}
                    />
                    <SliderField
                        label="Start"
                        min={-1000}
                        max={1000}
                        unit="px"
                        defaultValue={0}
                        value={Math.round(text.pathStartOffset)}
                        onChange={(start) => change({ start }, false)}
                        onCommit={(start) => change({ start })}
                    />
                    <Button size="sm" variant="secondary" onClick={() => takeOff()}>
                        Make it straight
                    </Button>
                </>
            ) : (
                <Button size="sm" disabled={!pair} onClick={() => put()}>
                    Put text on the path
                </Button>
            )}
        </PanelSection>
    );
}
