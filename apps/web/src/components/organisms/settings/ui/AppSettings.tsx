import { useEffect, useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { isStoredDataKept, keepStoredData } from '@/lib/storage';
import { promptInstall, useCanInstall } from '@/lib/pwa/installPrompt';
import { clearErrorLog, downloadErrorLog, useErrorLogCount } from '@/lib/errorLog/errorLog';
import { Row, Section } from './SettingsLayout';
import { useT } from '@/hooks/useT';

const isStandalone = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;

/** Settings > App and storage: install, offline, whether the browser keeps the boards (BUG-174). */
export default function AppSettings() {
    const canInstall = useCanInstall();
    const t = useT();
    const errorCount = useErrorLogCount();
    const [kept, setKept] = useState<boolean | null>(null);
    const offline = typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller;

    useEffect(() => {
        let live = true;
        void isStoredDataKept().then((value) => live && setKept(value));
        return () => {
            live = false;
        };
    }, []);

    const askToKeep = async () => setKept(await keepStoredData());

    return (
        <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
            <header>
                <h1 className="text-2xl font-semibold text-ink">
                    {t('settings.app.title', 'App and storage')}
                </h1>
                <p className="mt-1 text-sm text-ink-muted">
                    {t(
                        'settings.app.intro',
                        'fateboard runs in your browser and keeps your boards on this device.',
                    )}
                </p>
            </header>

            <Section title={t('settings.app.section', 'App')}>
                <Row
                    title={t('settings.app.install', 'Install fateboard')}
                    description={
                        isStandalone()
                            ? 'You are using the installed app.'
                            : canInstall
                              ? 'Opens in its own window, works offline and opens .fateboard files.'
                              : "Use your browser's menu (Install app, or Share > Add to Home Screen)."
                    }
                >
                    {canInstall && (
                        <Button size="sm" onClick={() => void promptInstall()}>
                            {t('settings.app.install.button', 'Install app')}
                        </Button>
                    )}
                </Row>
                <Row
                    title={t('settings.app.offline', 'Works offline')}
                    description={
                        offline
                            ? 'Ready: the editor opens without a connection.'
                            : 'Available after the editor has been opened once online.'
                    }
                >
                    <span className="text-sm text-ink-muted">{offline ? 'On' : 'Not yet'}</span>
                </Row>
            </Section>

            <Section title={t('settings.storage', 'Storage')}>
                <Row
                    title={t('settings.storage.keep', 'Keep my boards')}
                    description={
                        kept
                            ? 'This browser keeps your saved boards, even when the disk is low.'
                            : 'Without this, the browser may clear saved boards when the disk is low. Save a copy of important boards too.'
                    }
                >
                    {kept === false && (
                        <Button size="sm" variant="secondary" onClick={() => void askToKeep()}>
                            {t('settings.storage.ask', 'Ask the browser')}
                        </Button>
                    )}
                    {kept && <span className="text-sm text-ink-muted">Kept</span>}
                </Row>
            </Section>

            <Section
                title={t('settings.problems', 'Problems')}
                description="Errors are recorded on this device only. Nothing is sent anywhere."
            >
                <Row
                    title={t('settings.errors', 'Error log')}
                    description={
                        errorCount === 0
                            ? 'No errors recorded.'
                            : `${errorCount} recorded. Download the log and attach it to a bug report.`
                    }
                >
                    {errorCount > 0 && (
                        <div className="flex gap-2">
                            <Button size="sm" variant="secondary" onClick={downloadErrorLog}>
                                {t('settings.errors.download', 'Download log')}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={clearErrorLog}>
                                {t('settings.errors.clear', 'Clear')}
                            </Button>
                        </div>
                    )}
                </Row>
            </Section>
        </div>
    );
}
