import type { ReactElement } from 'react';
import { Icon } from '@/components/atoms/Icon';
import { useStore } from '@/store';

const picked = () => useStore.getState().canvas?.getActiveObjects?.() ?? [];
/** A copy of a component that is still there. */
const onCopy = () => {
    const ids = new Set(useStore.getState().componentDefs.map((c) => c.id));
    return picked().some((o) => ids.has((o as { componentId?: string }).componentId ?? ''));
};

type Command = {
    id: string;
    label: string;
    title: string;
    description: string;
    shortcut?: string; // none yet: the help page reads it from every command
    icon: ReactElement;
    when: () => boolean;
    onClick: () => unknown;
    handler: () => unknown;
};

/** Components (lib/components): the dock tab Components lists them; these act on the selection (right-click menu). */
export const ComponentBarConfig: Command[] = [
    {
        id: 'create-component',
        label: 'Create component',
        title: 'Make the selection a component you can use again',
        description: 'Make the selection a reusable component',
        icon: <Icon name="component" />,
        when: () => picked().length > 0 && !onCopy(),
        onClick: () => useStore.getState().createComponent(),
        handler: () => useStore.getState().createComponent(),
    },
    {
        id: 'update-component',
        label: 'Update component',
        title: 'Make the component look like this copy; all others follow',
        description: 'Push this copy to its component and all other copies',
        icon: <Icon name="component" />,
        when: onCopy,
        onClick: () => useStore.getState().updateComponent(),
        handler: () => useStore.getState().updateComponent(),
    },
    {
        id: 'reset-instance',
        label: 'Reset copy',
        title: 'Take back what was changed on this copy of a component',
        description: 'Take back the changes of this component copy',
        icon: <Icon name="rotate" />,
        when: onCopy,
        onClick: () => useStore.getState().resetInstances(),
        handler: () => useStore.getState().resetInstances(),
    },
    {
        id: 'detach-instance',
        label: 'Detach from component',
        title: 'Make this copy a plain object again',
        description: 'Make the selected component copy a plain object',
        icon: <Icon name="unlink" />,
        when: onCopy,
        onClick: () => useStore.getState().detachInstances(),
        handler: () => useStore.getState().detachInstances(),
    },
];
