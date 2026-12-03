import { useStore } from '@store';
import { TABLE_LIMITS, type TableAxis, type TableChange } from '@/lib/table/tableGroup';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { IconButton } from '@/components/atoms/IconButton';
import { NumberField } from '@/components/atoms/NumberField';
import { Button } from '@/components/atoms/Button';
import { Field } from '@/components/molecules/Field';
import { PanelSection } from '@/components/molecules/PanelSection';
import { SliderField } from '@/components/molecules/LabeledSlider';
import LabeledToggle from '@/components/molecules/LabeledToggle';
import { PaintTargetSwatch } from '@/components/molecules/PaintTargetSwatch';

const COUNTS: { axis: TableAxis; label: string }[] = [
    { axis: 'row', label: 'Rows' },
    { axis: 'col', label: 'Columns' },
];

/** Text panel › Table: shown while a table is selected. Rows, columns, the chosen cell, colors and lines. */
export function TableSection() {
    const t = useStore((s) => s.tableInfo);
    const changeTable = useStore((s) => s.changeTable);
    if (!t) return null;

    const { cell } = t;
    const inserts: { icon: IconName; label: string; change: TableChange }[] = cell
        ? [
              ['chevron-up', 'Insert row above', 'row', cell.row],
              ['chevron-down', 'Insert row below', 'row', cell.row + 1],
              ['chevron-left', 'Insert column left', 'col', cell.col],
              ['chevron-right', 'Insert column right', 'col', cell.col + 1],
          ].map(([icon, label, axis, at]) => ({
              icon: icon as IconName,
              label: label as string,
              change: { type: 'insert', axis: axis as TableAxis, at: at as number },
          }))
        : [];

    return (
        <PanelSection
            title="Table"
            description={
                cell
                    ? `Row ${cell.row + 1}, column ${cell.col + 1}. Text and cell color change this cell only.`
                    : 'Click a cell to choose it, double-click to type. Tab goes to the next cell.'
            }
        >
            {COUNTS.map(({ axis, label }) => (
                <Field key={axis} label={label} inline>
                    <NumberField
                        aria-label={label}
                        min={1}
                        max={TABLE_LIMITS[axis]}
                        value={axis === 'row' ? t.rows : t.cols}
                        className="w-32"
                        onCommit={(n) => changeTable({ type: 'count', axis, n })}
                    />
                </Field>
            ))}
            {cell && (
                <>
                    <Field label="Insert" inline>
                        <div className="flex gap-0.5">
                            {inserts.map((i) => (
                                <IconButton
                                    key={i.label}
                                    icon={<Icon name={i.icon} />}
                                    aria-label={i.label}
                                    title={i.label}
                                    onClick={() => changeTable(i.change)}
                                />
                            ))}
                        </div>
                    </Field>
                    <div className="flex gap-1.5">
                        <Button
                            variant="secondary"
                            size="sm"
                            disabled={t.rows < 2}
                            onClick={() =>
                                changeTable({ type: 'delete', axis: 'row', at: cell.row })
                            }
                        >
                            Delete row
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            disabled={t.cols < 2}
                            onClick={() =>
                                changeTable({ type: 'delete', axis: 'col', at: cell.col })
                            }
                        >
                            Delete column
                        </Button>
                    </div>
                    <Field label="Column width" inline>
                        <NumberField
                            aria-label="Column width"
                            min={TABLE_LIMITS.minSize}
                            max={4000}
                            precision={0}
                            step={10}
                            unit="px"
                            value={t.colWidth}
                            className="w-32"
                            onCommit={(value) =>
                                changeTable({ type: 'size', axis: 'col', at: cell.col, value })
                            }
                        />
                    </Field>
                </>
            )}
            <LabeledToggle
                label="Header row"
                checked={t.header}
                onChange={(on) => changeTable({ type: 'header', on })}
            />
            <Field label="Cell color" inline>
                <PaintTargetSwatch
                    id="table-cell"
                    label="Cell color"
                    value={t.fill}
                    onChange={(color) => changeTable({ type: 'fill', color })}
                />
            </Field>
            <Field label="Line color" inline>
                <PaintTargetSwatch
                    id="table-line"
                    label="Line color"
                    value={t.lineColor}
                    onChange={(color) => changeTable({ type: 'line', color })}
                />
            </Field>
            <SliderField
                label="Line width"
                min={0}
                max={12}
                step={0.5}
                value={t.lineWidth}
                defaultValue={1}
                unit="px"
                onChange={(width) => changeTable({ type: 'line', width }, { history: false })}
                onCommit={(width) => changeTable({ type: 'line', width })}
            />
        </PanelSection>
    );
}
