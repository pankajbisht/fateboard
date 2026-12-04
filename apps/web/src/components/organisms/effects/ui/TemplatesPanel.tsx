import { MyTemplates } from './MyTemplates';
import TemplateGallery from './TemplateGallery';

/** Right dock "Templates": the user's own pages first, then the ready-made designs. */
export default function TemplatesPanel() {
    return (
        <div className="flex h-full min-h-0 flex-col bg-surface">
            <MyTemplates />
            <TemplateGallery className="flex-1" />
        </div>
    );
}
