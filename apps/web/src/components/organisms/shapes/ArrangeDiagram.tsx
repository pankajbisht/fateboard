import { useStore } from '@store';
import Button from '../../atoms/Button';
import { PanelSection } from '../../molecules/PanelSection';

/** Shapes › Connectors: lay out the shapes the connectors join (the selected ones, else all of them). */
export function ArrangeDiagram() {
    const arrange = useStore((s) => s.arrangeDiagram);
    const showToast = useStore((s) => s.showToast);
    const run = (direction: 'down' | 'right') => {
        if (!arrange(direction))
            showToast({ message: 'Attach connectors to both shapes first, then arrange them.' });
    };
    return (
        <PanelSection
            title="Arrange diagram"
            description="Lines up the shapes your connectors join. Select some to arrange only those."
        >
            <div className="flex gap-2">
                <Button size="sm" onClick={() => run('down')}>
                    Top to bottom
                </Button>
                <Button size="sm" onClick={() => run('right')}>
                    Left to right
                </Button>
            </div>
        </PanelSection>
    );
}
