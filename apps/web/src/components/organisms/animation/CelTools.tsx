import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { exposedIndex } from '@/lib/canvas/cels';
import { Button } from '../../atoms/Button';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PanelAction } from '../../molecules/PanelAction';
import { PanelSection } from '../../molecules/PanelSection';
import { SegmentedControl } from '../../molecules/SegmentedControl';

const HOLDS = ['1', '2', '3', '4'] as const;

/**
 * The Cels pane (ROADMAP F4 item 9c): frame-by-frame animation on the active layer. Make the layer
 * frame-by-frame, then each drawing holds until the next one: new / copied / deleted drawings at the playhead,
 * previous / next drawing, how long drawings hold (on 1s, 2s…), and the drawing aids (onion skin, light table).
 */
export function CelTools() {
    const s = useStore(
        useShallow((st) => ({
            layer: st.pageLayers.find((l) => l.id === st.activeLayerId),
            hold: st.celHold,
            onion: st.onionSkin.on,
            lightTable: st.lightTable,
        })),
    );
    const at = useStore((st) => {
        const cels = st.pageLayers.find((l) => l.id === st.activeLayerId)?.cels;
        return cels ? exposedIndex(cels, st.currentTime) : -1;
    });
    const a = useStore(
        useShallow((st) => ({
            make: st.makeCelLayer,
            add: st.addCel,
            remove: st.deleteCel,
            go: st.goToCel,
            setHold: st.setCelHold,
            exposeOn: st.exposeCelsOn,
            setOnionSkin: st.setOnionSkin,
            setLightTable: st.setLightTable,
        })),
    );
    const { layer } = s;

    if (!layer || layer.kind !== 'layer')
        return (
            <p className="py-6 text-center text-[11px] text-ink-muted">
                Pick a layer in the Layers panel to draw frame by frame.
            </p>
        );

    if (!layer.cels)
        return (
            <PanelSection
                title="Frame by frame"
                description="Draw a new picture for each frame, like a flipbook: the layer shows the drawing at the playhead. What the layer holds now becomes drawing 1."
            >
                <PanelAction icon="onion-skin" onClick={() => a.make(layer.id)}>
                    Make “{layer.name}” frame by frame
                </PanelAction>
            </PanelSection>
        );

    const count = layer.cels.length;
    return (
        <div className="flex flex-col gap-4">
            <PanelSection
                title={`Drawings on ${layer.name}`}
                description={
                    at < 0
                        ? `${count} drawings. None at the playhead: what you draw here starts a new one.`
                        : `Drawing ${at + 1} of ${count} at the playhead. What you draw goes on it.`
                }
            >
                <div className="flex flex-wrap gap-1.5">
                    <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void a.add('blank', layer.id)}
                        title="A blank drawing at the playhead (after the drawing that starts here)"
                    >
                        New drawing
                    </Button>
                    <Button
                        size="sm"
                        variant="secondary"
                        disabled={at < 0}
                        onClick={() => void a.add('duplicate', layer.id)}
                        title="A copy of the drawing at the playhead, to change a little"
                    >
                        Duplicate
                    </Button>
                    <Button
                        size="sm"
                        variant="danger-outline"
                        disabled={at < 0}
                        onClick={() => a.remove(layer.id)}
                        title="Delete the drawing at the playhead and what is drawn on it"
                    >
                        Delete
                    </Button>
                </div>
                <div className="flex gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => a.go(-1, layer.id)}>
                        Previous drawing
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => a.go(1, layer.id)}>
                        Next drawing
                    </Button>
                </div>
            </PanelSection>

            <PanelSection
                title="Timing"
                description="How many frames each new drawing holds: on 1s is a drawing every frame, on 2s every other frame."
            >
                <SegmentedControl<string>
                    aria-label="Frames per drawing"
                    size="sm"
                    value={String(s.hold)}
                    onChange={(v) => a.setHold(Number(v))}
                    options={HOLDS.map((h) => ({ value: h, label: `On ${h}s` }))}
                />
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={count < 2}
                    onClick={() => a.exposeOn(s.hold, layer.id)}
                    title="Every drawing of this layer holds that many frames, from the first one"
                >
                    Apply to every drawing
                </Button>
            </PanelSection>

            <PanelSection title="Drawing aids" description="On the board only, never in exports.">
                <LabeledToggle
                    label="Onion skin"
                    checked={s.onion}
                    onChange={(on) => a.setOnionSkin({ on })}
                />
                <LabeledToggle
                    label="Light table"
                    checked={s.lightTable}
                    onChange={a.setLightTable}
                />
            </PanelSection>
        </div>
    );
}

export default CelTools;
