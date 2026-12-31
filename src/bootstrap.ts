import { di } from './di';
import { I18nService } from './i18n/i18n.service';
import { InstallPwaService } from './install-pwa/install-pwa.service';
import { LocalStorageService } from './services/local-storage.service';
import { ReminderService } from './services/reminder.service';
import { throttleTime } from 'rxjs/operators';
import { ToastService } from './services/toast.service';
import { UpdatePwaService } from './update-pwa/update-pwa.service';

// Resolves once the translation is loaded, so the first screen is already
// in the right language.
export const bootstrap = async () => {
    await di(I18nService).init(
        navigator.languages?.length
            ? navigator.languages
            : [navigator.language || '']
    );
    di(ToastService).init();
    di(InstallPwaService).listenForEvents();
    di(UpdatePwaService).listenForEvents();

    // Settings can be saved many times a second, so don't show this each time.
    LocalStorageService.writeFailed
        .pipe(throttleTime(10000))
        .subscribe(() => di(ToastService).popI18n('storage.full'));

    // The timer and alarm clock ring from any screen.
    document.body.append(document.createElement('reminder-ringer'));
    di(ReminderService).init();
};
