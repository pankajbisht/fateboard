import { Icon } from '../atoms/Icon';
import { IconButton } from '../atoms/IconButton';

/**
 * A numbered list the user can put in order: each row moves up or down or is removed. `noun` names the rows for
 * screen readers ("Move step 2 up", "Remove step 2").
 */
export function OrderedList({
    label,
    noun,
    items,
    onChange,
    keep = 0,
}: {
    label: string;
    noun: string;
    items: readonly string[];
    /** the new order, as indexes into `items` (a removed row is left out) */
    onChange: (order: number[]) => void;
    /** the fewest rows the list may have */
    keep?: number;
}) {
    const order = items.map((_, i) => i);
    const swap = (i: number, j: number) => {
        const next = [...order];
        [next[i], next[j]] = [next[j], next[i]];
        onChange(next);
    };
    return (
        <ol className="list-decimal pl-5 text-sm text-ink" aria-label={label}>
            {items.map((text, i) => (
                <li key={i}>
                    <div className="flex items-center gap-0.5">
                        <span className="min-w-0 flex-1">{text}</span>
                        <IconButton
                            size="sm"
                            icon={<Icon name="chevron-up" />}
                            aria-label={`Move ${noun} ${i + 1} up`}
                            disabled={i === 0}
                            onClick={() => swap(i, i - 1)}
                        />
                        <IconButton
                            size="sm"
                            icon={<Icon name="chevron-down" />}
                            aria-label={`Move ${noun} ${i + 1} down`}
                            disabled={i === items.length - 1}
                            onClick={() => swap(i, i + 1)}
                        />
                        <IconButton
                            size="sm"
                            tone="danger"
                            icon={<Icon name="xmark" />}
                            aria-label={`Remove ${noun} ${i + 1}`}
                            disabled={items.length <= keep}
                            onClick={() => onChange(order.filter((j) => j !== i))}
                        />
                    </div>
                </li>
            ))}
        </ol>
    );
}

export default OrderedList;
