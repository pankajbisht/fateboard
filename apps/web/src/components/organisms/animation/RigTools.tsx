import { useState } from 'react';
import type { FabricObject } from 'fabric';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { ensureAnimId, getAnimId, labelOf } from '@/animation/engine';
import { boneIndex, rigOf, wouldLoop } from '@/animation/rig/rigModel';
import { Button } from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import { Input } from '../../atoms/Input';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PanelAction } from '../../molecules/PanelAction';
import { PanelSection } from '../../molecules/PanelSection';
import { SelectField } from '../../molecules/SelectField';
import type { AnimSelection } from './useAnimationCanvas';

const NONE = '';
const isSelection = (o: FabricObject) =>
    o.type === 'activeselection' || o.type === 'activeSelection';

/** Unique names for a list of objects: "Rect", "Rect 2"… */
function namesOf(objs: FabricObject[]): string[] {
    const seen = new Map<string, number>();
    return objs.map((o) => {
        const base = labelOf(o);
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        return n > 1 ? `${base} ${n}` : base;
    });
}

/** The selected bone: what it hangs from, its joint, its pin; the bone overlay switch. */
function Bone({ selection }: { selection: AnimSelection }) {
    const s = useStore(
        useShallow((st) => ({
            canvas: st.canvas,
            version: st.rigVersion,
            showBones: st.showBones,
            hang: st.hangBone,
            pivot: st.setBonePivot,
            pin: st.setBonePinned,
            setShow: st.setShowBones,
        })),
    );
    const active = selection.count === 1 ? s.canvas?.getActiveObject() : undefined;
    const obj = active && !isSelection(active) && !active.group ? active : undefined;
    const objs = s.canvas?.getObjects() ?? [];
    const names = namesOf(objs);
    const idx = boneIndex(objs);
    const id = obj ? getAnimId(obj) : undefined;
    const rig = obj ? rigOf(obj) : null;
    const options = [
        { value: NONE, label: 'Nothing' },
        ...objs.flatMap((o, i) => {
            const oid = getAnimId(o);
            if (o === obj || (id && oid && wouldLoop(idx, id, oid))) return [];
            return [{ value: oid ?? `#${i}`, label: names[i] }];
        }),
    ];
    const hangFrom = (value: string) => {
        if (value === NONE) return void s.hang(null);
        const parent = value.startsWith('#') ? objs[Number(value.slice(1))] : idx.byId.get(value);
        if (parent) s.hang(ensureAnimId(parent));
    };

    return (
        <PanelSection
            title="Rig"
            description="Hang parts from each other to make a puppet: they follow what they hang from and turn about their joint. With Auto-key on, drag a hand to bend the arm."
        >
            {obj ? (
                <>
                    <SelectField
                        label="Hangs from"
                        options={options}
                        value={rig?.parent ?? NONE}
                        onChange={hangFrom}
                    />
                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="secondary"
                            size="sm"
                            disabled={!rig}
                            onClick={() => s.pivot(null)}
                            title="Put the joint back on the edge nearest what it hangs from (or the centre)"
                        >
                            Reset joint
                        </Button>
                    </div>
                    <LabeledToggle
                        label="Pinned"
                        description="Bending a chain with IK leaves it where it is, like a planted foot."
                        checked={!!rig?.pinned}
                        onChange={s.pin}
                    />
                </>
            ) : (
                <p className="text-[11px] text-ink-muted">Select one object to make it a bone.</p>
            )}
            <LabeledToggle
                label="Show bones"
                description="A line from each joint to the next. Drag the selected bone's joint (the ring) to move it."
                checked={s.showBones}
                onChange={s.setShow}
            />
        </PanelSection>
    );
}

/** The page's pose library: save what the board shows, key a pose (or its mirror) at the playhead. */
function Poses() {
    const s = useStore(
        useShallow((st) => ({
            poses: st.rigPoses,
            canvas: st.canvas,
            version: st.rigVersion,
            save: st.saveRigPose,
            apply: st.applyRigPose,
            remove: st.deleteRigPose,
        })),
    );
    const [name, setName] = useState('');
    const hasBones = (s.canvas?.getObjects() ?? []).some((o) => rigOf(o)?.parent);

    return (
        <PanelSection
            title="Poses"
            description="Save the puppet's pose, then key it at the playhead, or its mirror image (left and right parts swap by name)."
        >
            <div className="flex items-end gap-2">
                <Input
                    aria-label="Pose name"
                    placeholder="Pose name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-w-0 flex-1"
                />
                <PanelAction
                    icon="plus"
                    disabled={!hasBones}
                    onClick={() => s.save(name) && setName('')}
                    title={hasBones ? 'Save the pose shown' : 'Hang one part from another first'}
                >
                    Save pose
                </PanelAction>
            </div>
            {s.poses.length > 0 && (
                <ul aria-label="Saved poses" className="flex flex-col gap-1.5">
                    {s.poses.map((p) => (
                        <li key={p.id} className="flex items-center gap-1.5">
                            <span className="min-w-0 flex-1 truncate text-xs">{p.name}</span>
                            <Button
                                variant="secondary"
                                size="sm"
                                aria-label={`Key ${p.name}`}
                                onClick={() => s.apply(p.id)}
                            >
                                Key
                            </Button>
                            <Button
                                variant="secondary"
                                size="sm"
                                aria-label={`Key ${p.name} mirrored`}
                                onClick={() => s.apply(p.id, true)}
                            >
                                Mirror
                            </Button>
                            <IconButton
                                size="sm"
                                aria-label={`Delete ${p.name}`}
                                icon={<Icon name="trash" />}
                                onClick={() => s.remove(p.id)}
                            />
                        </li>
                    ))}
                </ul>
            )}
        </PanelSection>
    );
}

/** Cut-out rigging in the Pose pane (ROADMAP F4 item 9d; the Rig slice). */
export function RigTools({ selection }: { selection: AnimSelection }) {
    return (
        <>
            <Bone selection={selection} />
            <Poses />
        </>
    );
}

export default RigTools;
