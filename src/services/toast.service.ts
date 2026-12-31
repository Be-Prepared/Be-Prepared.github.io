import { css } from 'fudgel';
import { di } from '../di';
import { I18nService } from '../i18n/i18n.service';

// Toast service based off of this example:
// https://www.youtube.com/watch?v=EWveKYaX-P0
// https://codepen.io/Coding-in-Public/pen/ZEaKENX

export class ToastService {
    private _i18nService = di(I18nService);
    private _container!: HTMLElement;

    // Called once at startup. Screen readers only announce text added to a
    // live region they already know about, so it's on the page before the
    // first toast and stays there when it's empty.
    init() {
        const style = document.createElement('style');
        style.textContent = css`
            .toast-container {
                position: fixed;
                top: calc(1rem + env(safe-area-inset-top));
                left: calc(1rem + env(safe-area-inset-left));
                right: calc(1rem + env(safe-area-inset-right));
                display: grid;
                justify-items: center;
                gap: 0.75rem;
                /* Above Nightstand (20), but below a ringing alarm (50) and
                   the Alarm tool's flashing screen (1000). */
                z-index: 30;
                pointer-events: none;
            }

            .toast {
                font-size: 1rem;
                font-weight: 600;
                line-height: 1.2;
                padding: 0.75em 1.25em;
                /* Fully round on one line, and still clear of the text when a
                   long message takes several. */
                border-radius: 1.5em;
                color: var(--fg);
                background-color: var(--toast-bg-color);
                border: var(--toast-border);
                box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
                text-align: center;
                overflow-wrap: anywhere;
                animation: toastIt 3000ms cubic-bezier(0.785, 0.135, 0.15, 0.86)
                    forwards;
            }

            @keyframes toastIt {
                0%,
                100% {
                    transform: translateY(-150%);
                    opacity: 0;
                }
                10%,
                90% {
                    transform: translateY(0);
                    opacity: 1;
                }
            }
        `;
        this._container = document.createElement('div');
        this._container.className = 'toast-container';
        this._container.setAttribute('role', 'status');
        // Read only the new toast, not the ones still showing above it.
        this._container.setAttribute('aria-atomic', 'false');
        document.body.append(style, this._container);
    }

    // Repeating a message starts it over instead of stacking up copies.
    // Different messages stay, because one can be an error.
    pop(text: string) {
        Array.from(this._container.children)
            .find((toast) => toast.textContent === text)
            ?.remove();
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.textContent = text;
        toast.addEventListener('animationend', () => toast.remove());
        this._container.append(toast);
    }

    popI18n(id: string) {
        this.pop(this._i18nService.get(id));
    }
}
