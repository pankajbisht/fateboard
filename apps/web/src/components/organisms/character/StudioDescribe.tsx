import { useEffect, useRef, useState } from 'react';
import { useStore } from '@store';
import { platform } from '@/platform';
import { newId } from '@/character/schema/parse';
import { MAX_DESCRIPTION, characterFromAnswer, describeRequest } from '@/character/studio/describe';
import { Button } from '../../atoms/Button';
import { Textarea } from '../../atoms/Textarea';
import { PanelSection } from '../../molecules/PanelSection';

const TITLE = 'Describe your character';

/**
 * A character from a text, made by a model on this computer (desktop app only: the website has no local AI). The
 * result replaces the current character like picking from the cast: one studio undo step.
 */
export function StudioDescribe() {
    const load = useStore((s) => s.loadStudioCharacter);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    if (!platform().can.localAi) return null;

    const create = async () => {
        const editing = useStore.getState().studioCharacter?.id;
        setBusy(true);
        setProblem('');
        const answer = await platform().askLocalAi(describeRequest(text));
        const made = answer.ok ? characterFromAnswer(answer.value, newId()) : null;
        // it takes a while: an answer for a studio that was closed, or that shows someone else now, is dropped
        const now = useStore.getState();
        const wanted =
            now.characterStudioOpen &&
            now.studioMode === 'character' &&
            now.studioCharacter?.id === editing;
        if (made && wanted) load(made);
        if (!mounted.current) return;
        setBusy(false);
        if (answer.ok === false) setProblem(answer.error.message);
        else if (!made) setProblem('The answer could not be used. Try again or change the text.');
        else if (!wanted)
            setProblem(
                'You opened another character while this one was being made, so it was not used. Create it again if you want it.',
            );
    };

    return (
        <PanelSection
            title={TITLE}
            className="pb-4"
            description="Made on this computer by a local AI. Nothing is sent to the internet."
        >
            <Textarea
                aria-label={TITLE}
                rows={4}
                maxLength={MAX_DESCRIPTION}
                placeholder="A grumpy 45 year old ramen chef, heavy, bald, white chef coat, red headband"
                value={text}
                onChange={(e) => setText(e.target.value)}
            />
            <Button
                size="sm"
                icon="character"
                loading={busy}
                disabled={!text.trim()}
                onClick={() => void create()}
            >
                {busy ? 'Creating… about 20 seconds' : 'Create character'}
            </Button>
            {problem && (
                <p role="alert" className="text-caption text-danger">
                    {problem}
                </p>
            )}
        </PanelSection>
    );
}

export default StudioDescribe;
