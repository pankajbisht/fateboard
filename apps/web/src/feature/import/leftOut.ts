import { useStore } from '@/store';

/**
 * Says how many images an opened file lost to the local-sources rule (BUG-160, `lib/fileFormat/localSources`),
 * once the file is open. Nothing when none were left out.
 */
export function reportLeftOut(fileName: string, dropped: number) {
    if (dropped < 1) return;
    const what = dropped === 1 ? '1 image that loads' : `${dropped} images that load`;
    useStore.getState().showToast({
        message: `${what} from another site ${dropped === 1 ? 'was' : 'were'} left out of "${fileName}", so opening it stays private.`,
    });
}
