import { useEffect, useState } from 'react';
import { useStore } from '@store';
import type { TextCount } from '@/store/slices/createFindTextSlice';
import Button from '../../atoms/Button';
import Input from '../../atoms/Input';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PanelSection } from '../../molecules/PanelSection';

const NONE: TextCount = { here: 0, pages: [] };
const times = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`;

/** Text panel › Find and replace: words on the open page; other pages with matches are one click away. */
export function FindTextSection() {
    const count = useStore((s) => s.countText);
    const findNext = useStore((s) => s.findNextText);
    const replaceAll = useStore((s) => s.replaceAllText);
    const switchPage = useStore((s) => s.switchPage);
    const pageId = useStore((s) => s.currentPageId);
    const version = useStore((s) => s.undoStack.length); // counts again after an edit
    const showToast = useStore((s) => s.showToast);
    const [query, setQuery] = useState('');
    const [by, setBy] = useState('');
    const [matchCase, setMatchCase] = useState(false);
    const [wholeWord, setWholeWord] = useState(false);
    const [found, setFound] = useState<TextCount>(NONE);

    useEffect(() => {
        const timer = setTimeout(
            () => setFound(query ? count(query, { matchCase, wholeWord }) : NONE),
            150,
        );
        return () => clearTimeout(timer);
    }, [query, matchCase, wholeWord, count, pageId, version]);

    const options = { matchCase, wholeWord };
    const replace = () => {
        const n = replaceAll(query, by, options);
        showToast({ message: n ? `Replaced ${times(n)}` : 'Nothing was replaced' });
    };

    return (
        <PanelSection title="Find and replace" collapsible defaultOpen={false}>
            <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    findNext(query, options);
                }}
            >
                <Input
                    aria-label="Find"
                    placeholder="Find"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                <Input
                    aria-label="Replace with"
                    placeholder="Replace with"
                    value={by}
                    onChange={(e) => setBy(e.target.value)}
                />
                <LabeledToggle label="Match case" checked={matchCase} onChange={setMatchCase} />
                <LabeledToggle label="Whole words" checked={wholeWord} onChange={setWholeWord} />
                <p aria-live="polite" className="text-caption text-ink-muted">
                    {query && `${times(found.here)} on this page`}
                </p>
                <div className="flex gap-2">
                    <Button size="sm" variant="secondary" type="submit" disabled={!found.here}>
                        Find next
                    </Button>
                    <Button size="sm" disabled={!found.here} onClick={replace}>
                        Replace all
                    </Button>
                </div>
            </form>
            {found.pages.map((p) => (
                <Button key={p.id} size="sm" variant="ghost" onClick={() => void switchPage(p.id)}>
                    {p.name}: {times(p.count)}
                </Button>
            ))}
        </PanelSection>
    );
}
