import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { PATHS } from '@/app/routes/paths';
import { FOCUS_RING } from '@/components/atoms/control.styles';
import { Icon } from '@/components/atoms/Icon';
import { MBrandLogo } from '@/components/molecules/BrandLogo';
import List from '@/components/molecules/List';
import SearchInput from '@/components/molecules/SearchInput';
import Card from '@/components/organisms/Card';
import { useSearch } from '@/hooks/useSearch';
import { commandMatcher } from '@/lib/utils/commandMatcher';
import React from 'react';

type PaletteCommand = { id: string; title?: string; shortcut?: string };

const CommandListItem = React.memo(function CommandListItem({ cmd }: { cmd: PaletteCommand }) {
    return (
        <div className="flex justify-between items-center p-2 rounded-lg hover:bg-surface-muted cursor-pointer">
            <span>{cmd.title}</span>
            {cmd.shortcut}
        </div>
    );
});

function NoCommandFound() {
    return <p className="p-2 text-ink-muted text-sm">No command found</p>;
}

export default function CommandPalette({ commands }: { commands: PaletteCommand[] }) {
    const { query, setQuery, filteredItems } = useSearch(commands, commandMatcher);

    const renderCommandItem = React.useCallback(
        (cmd: PaletteCommand) => <CommandListItem cmd={cmd} />,
        [],
    );

    return (
        <div className="flex flex-col items-center gap-4 pt-2">
            {/* The way out (BUG-288): the logo goes home, "Open editor" back to drawing, like Settings and Help. */}
            <header className="flex w-full max-w-xl items-center justify-between gap-x-2 px-4">
                <Link
                    to={PATHS.home}
                    aria-label="Fateboard home"
                    className={clsx('rounded-sm', FOCUS_RING)}
                >
                    <MBrandLogo />
                </Link>
                <Link
                    to={PATHS.draw}
                    className={clsx(
                        'inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-primary-ink hover:underline',
                        FOCUS_RING,
                    )}
                >
                    Open editor
                    <Icon name="chevron-right" />
                </Link>
            </header>
            <Card title="Command Palette">
                <SearchInput placeholder="Type a command..." value={query} onChange={setQuery} />

                <List
                    items={filteredItems}
                    keyExtractor={(cmd) => cmd.id}
                    renderItem={renderCommandItem}
                    emptySlot={<NoCommandFound />}
                />
            </Card>
        </div>
    );
}
