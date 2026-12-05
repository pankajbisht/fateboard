import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { LIMB_ENDS, type LimbEnd } from '@/character/rig/limbDrag';
import { LIMITS } from '@/character/rig/limits';
import { JOINTS, type Euler, type JointId } from '@/character/schema/types';
import { Button } from '../../atoms/Button';
import { Select } from '../../atoms/Select';
import { SliderField } from '../../molecules/LabeledSlider';
import { PanelSection } from '../../molecules/PanelSection';

/** The joints by body part; left and right are the character's own. */
export const JOINT_LABELS: Record<JointId, [group: string, name: string]> = {
    pelvis: ['Body', 'Hips'],
    spine1: ['Body', 'Lower back'],
    spine2: ['Body', 'Upper back'],
    chest: ['Body', 'Chest'],
    neck: ['Body', 'Neck'],
    head: ['Body', 'Head'],
    shoulderL: ['Left arm', 'Left shoulder'],
    upperArmL: ['Left arm', 'Left upper arm'],
    lowerArmL: ['Left arm', 'Left elbow'],
    handL: ['Left arm', 'Left wrist'],
    shoulderR: ['Right arm', 'Right shoulder'],
    upperArmR: ['Right arm', 'Right upper arm'],
    lowerArmR: ['Right arm', 'Right elbow'],
    handR: ['Right arm', 'Right wrist'],
    hipL: ['Left leg', 'Left hip'],
    upperLegL: ['Left leg', 'Left thigh'],
    lowerLegL: ['Left leg', 'Left knee'],
    footL: ['Left leg', 'Left ankle'],
    toeL: ['Left leg', 'Left toes'],
    hipR: ['Right leg', 'Right hip'],
    upperLegR: ['Right leg', 'Right thigh'],
    lowerLegR: ['Right leg', 'Right knee'],
    footR: ['Right leg', 'Right ankle'],
    toeR: ['Right leg', 'Right toes'],
};
const JOINT_OPTIONS = JOINTS.map((j) => ({
    value: j,
    label: JOINT_LABELS[j][1],
    group: JOINT_LABELS[j][0],
}));
export const END_LABELS: Record<LimbEnd, string> = {
    handL: 'left hand',
    handR: 'right hand',
    footL: 'left foot',
    footR: 'right foot',
};
const AXES = [
    ['x', 'Bend'],
    ['y', 'Twist'],
    ['z', 'Side'],
] as const;
const ZERO: Euler = { x: 0, y: 0, z: 0 };

/**
 * Posing by hand (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"), under the pose library: turn any
 * joint inside its limits, pin hands and feet so they stay put while the body moves. Hands and feet are dragged on
 * the figure itself (`PoseHandles`). A slider drag is one undo step.
 */
export function StudioJointEditor() {
    const s = useStore(
        useShallow((st) => ({
            pose: st.studioCharacter?.rig.pose,
            joint: st.studioPoseJoint,
            pins: st.studioPins,
            setJoint: st.setStudioPoseJoint,
            turn: st.turnStudioJoint,
            togglePin: st.toggleStudioPin,
        })),
    );
    if (!s.pose) return null;
    const e = s.pose.joints[s.joint] ?? ZERO;
    return (
        <PanelSection
            title="Joints"
            description="Turn a joint, or drag a hand or foot on the figure. A pinned hand or foot stays where it is while the rest of the body moves."
        >
            <Select<JointId>
                aria-label="Joint"
                value={s.joint}
                onChange={s.setJoint}
                options={JOINT_OPTIONS}
            />
            {AXES.map(([axis, label]) => (
                <SliderField
                    key={`${s.joint}-${axis}`}
                    label={label}
                    min={LIMITS[s.joint][axis][0]}
                    max={LIMITS[s.joint][axis][1]}
                    step={1}
                    unit="°"
                    value={Math.round(e[axis])}
                    onChange={(v) => s.turn(s.joint, { ...e, [axis]: v })}
                />
            ))}
            <div className="grid grid-cols-2 gap-1" role="group" aria-label="Pins">
                {LIMB_ENDS.map((end) => (
                    <Button
                        key={end}
                        size="sm"
                        variant={s.pins[end] ? 'primary' : 'secondary'}
                        aria-pressed={!!s.pins[end]}
                        onClick={() => s.togglePin(end)}
                    >
                        Pin {END_LABELS[end]}
                    </Button>
                ))}
            </div>
        </PanelSection>
    );
}

export default StudioJointEditor;
