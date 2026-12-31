import { di } from '../di';
import { ToastService } from './toast.service';

// Copies text and tells the person whether it worked.
export class ClipboardService {
    private _toastService = di(ToastService);

    // Browsers only offer the clipboard to secure pages (HTTPS or localhost).
    isAvailable() {
        return typeof navigator.clipboard?.writeText === 'function';
    }

    // Call this right from a tap. Safari refuses to copy at other times.
    async copy(text: string, copiedId = 'shared.copied') {
        try {
            await navigator.clipboard.writeText(text);
        } catch (_ignore) {
            this._toastService.popI18n('shared.copyFailed');

            return;
        }

        this._toastService.popI18n(copiedId);
    }
}
