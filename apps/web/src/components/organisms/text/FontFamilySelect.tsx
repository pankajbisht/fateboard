import { useRef, useState } from 'react';
import { useStore } from '@store';
import { FONT_FILES } from '@/lib/fonts/userFonts';
import { fontOptionsWith, injectFontStyles, matchFontValue } from '@/lib/utils/shapeFonts';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import { Select } from '../../atoms/Select';

/** Text panel › Font: the family list with the user's own fonts first, and adding or removing one. */
export function FontFamilySelect({
    value,
    onChange,
}: {
    value: string;
    onChange: (fontFamily: string) => void;
}) {
    const mine = useStore((s) => s.userFonts);
    const add = useStore((s) => s.addUserFont);
    const remove = useStore((s) => s.removeUserFont);
    const confirmDialog = useStore((s) => s.confirmDialog);
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const current = matchFontValue(value);
    const own = mine.find((f) => f.name === current);

    const pick = async (file: File | undefined) => {
        if (!file) return;
        setBusy(true);
        const name = await add(file);
        setBusy(false);
        if (name) onChange(name);
    };
    const drop = async () => {
        if (
            own &&
            (await confirmDialog({
                title: `Remove the font "${own.name}"?`,
                message: 'Text that uses it is kept and shown in a standard font.',
                confirmLabel: 'Remove font',
                tone: 'danger',
            }))
        )
            await remove(own.id);
    };

    return (
        <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
                <Select<string>
                    aria-label="Font family"
                    value={current}
                    onChange={(fontFamily) => {
                        injectFontStyles();
                        onChange(fontFamily);
                    }}
                    options={fontOptionsWith(current, mine)}
                />
            </div>
            {own && (
                <IconButton
                    icon={<Icon name="trash" />}
                    tone="danger"
                    aria-label={`Remove the font ${own.name}`}
                    title="Remove this font"
                    onClick={() => void drop()}
                />
            )}
            <IconButton
                icon={<Icon name="plus" />}
                aria-label="Add a font file"
                title="Add your own font (TTF, OTF, WOFF). It stays in this browser"
                disabled={busy}
                onClick={() => input.current?.click()}
            />
            <input
                ref={input}
                type="file"
                accept={FONT_FILES}
                className="hidden"
                aria-hidden="true"
                tabIndex={-1}
                data-testid="font-file"
                onChange={(e) => {
                    void pick(e.target.files?.[0]);
                    e.target.value = ''; // the same file can be picked again
                }}
            />
        </div>
    );
}
