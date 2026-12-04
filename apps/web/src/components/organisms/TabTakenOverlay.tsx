import { useSyncExternalStore } from 'react';
import { editorTabs } from '@/lib/storage';
import { useT } from '@/hooks/useT';
import { Modal, ModalButton } from '../molecules/Modal';

const reloadPage = () => window.location.reload();
const keepOpen = () => undefined;
const notTaken = () => false;

/**
 * One editor tab saves at a time (BUG-163): when another tab opened the editor, this one saved its
 * last change and stopped saving. It says so and cannot be dismissed; "Use here" reloads it, which
 * takes the board back (the other tab then shows this).
 */
export function TabTakenOverlay({ reload = reloadPage }: { reload?: () => void }) {
    const t = useT();
    const taken = useSyncExternalStore(editorTabs.subscribe, editorTabs.isTakenOver, notTaken);
    return (
        <Modal
            open={taken}
            onClose={keepOpen}
            role="alertdialog"
            closeOnBackdrop={false}
            title={t('tabs.taken.title', 'Fateboard is open in another tab')}
            description={t(
                'tabs.taken.body',
                'Your work here was saved. Editing continues in the other tab, so this tab no longer saves.',
            )}
            footer={
                <ModalButton variant="primary" onClick={reload}>
                    {t('tabs.taken.useHere', 'Use here')}
                </ModalButton>
            }
        />
    );
}
