import { useStore } from '@store';
import type { ActiveTextSnapshot } from '@hooks/useActiveText';
import type { ListKind } from '@/lib/text/textList';
import type { TextScript } from '@/store/slices/text/textFormat';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { Field } from '@/components/molecules/Field';

const LISTS: { kind: ListKind; icon: IconName; label: string }[] = [
    { kind: 'bullet', icon: 'list', label: 'Bulleted list' },
    { kind: 'number', icon: 'list-ordered', label: 'Numbered list' },
    { kind: 'check', icon: 'list-checks', label: 'Checklist' },
];

const SCRIPTS: { script: TextScript; icon: IconName; label: string }[] = [
    { script: 'super', icon: 'superscript', label: 'Superscript' },
    { script: 'sub', icon: 'subscript', label: 'Subscript' },
];

/** Text panel › Font: lists, superscript / subscript (highlighted characters only) and clear formatting. */
export function TextFormatRow({ t, refresh }: { t: ActiveTextSnapshot; refresh: () => void }) {
    const toggleTextList = useStore((s) => s.toggleTextList);
    const setTextScript = useStore((s) => s.setTextScript);
    const clearTextStyle = useStore((s) => s.clearTextStyle);
    const run = (action: () => void) => () => {
        action();
        refresh();
    };
    return (
        <>
            <Field label="List" inline>
                <div className="flex gap-0.5">
                    {LISTS.map((l) => (
                        <IconButton
                            key={l.kind}
                            icon={<Icon name={l.icon} />}
                            aria-label={l.label}
                            title={l.label}
                            active={t.list === l.kind}
                            onClick={run(() => toggleTextList(l.kind))}
                        />
                    ))}
                </div>
            </Field>
            <Field label="Characters" inline>
                <div className="flex gap-0.5">
                    {SCRIPTS.map((s) => (
                        <IconButton
                            key={s.script}
                            icon={<Icon name={s.icon} />}
                            aria-label={s.label}
                            title={t.hasRange ? s.label : `${s.label}: highlight characters first`}
                            active={t.script === s.script}
                            disabled={!t.hasRange}
                            onClick={run(() =>
                                setTextScript(t.script === s.script ? null : s.script),
                            )}
                        />
                    ))}
                    <IconButton
                        icon={<Icon name="remove-formatting" />}
                        aria-label="Clear formatting"
                        title="Clear formatting"
                        onClick={run(clearTextStyle)}
                    />
                </div>
            </Field>
        </>
    );
}
