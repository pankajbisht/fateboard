import type { ReactNode } from 'react';

/** The card and row every Settings section is built from. */
export function Section({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    return (
        <section className="rounded-xl border border-line bg-surface">
            <div className="border-b border-line px-5 py-4">
                <h2 className="text-base font-semibold text-ink">{title}</h2>
                {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
            </div>
            <div className="divide-y divide-line px-5">{children}</div>
        </section>
    );
}

export function Row({
    title,
    description,
    children,
    labelId,
}: {
    title: string;
    description?: string;
    children: ReactNode;
    labelId?: string;
}) {
    return (
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
            <div className="min-w-0 sm:max-w-xs">
                <p id={labelId} className="text-sm font-medium text-ink">
                    {title}
                </p>
                {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
            </div>
            <div className="shrink-0">{children}</div>
        </div>
    );
}
