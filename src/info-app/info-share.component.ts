import { ClipboardService } from '../services/clipboard.service';
import { component, css, emit, html } from 'fudgel';
import { di } from '../di';
import { QrService } from '../services/qr.service';

export class InfoShareComponent {
    _clipboardService = di(ClipboardService);
    _qrService = di(QrService);
    allowCopy = this._clipboardService.isAvailable();
    website = __WEBSITE__;

    copyToClipboard() {
        this._clipboardService.copy(__WEBSITE__, 'info.share.copied');
    }

    openQrCode() {
        emit(this, 'qr');
    }
}

component('info-share', {
    style: css`
        :host {
            position: relative;
        }

        .website {
            text-align: center;
            margin-bottom: 1em;
        }

        .buttons {
            display: flex;
            justify-content: space-evenly;
            align-items: center;
        }

        .copyButton {
            padding: 0 1em;
        }

        button {
            background-color: var(--button-bg-color);
            border: 2px solid var(--fg-color);
            border-radius: 15px;
            padding: 7.5px;
            color: inherit;
            font-size: inherit;
            overflow: hidden;
        }
    `,
    template: html`
        <info-header id="info.shareApp"></info-header>
        <div class="website">{{website}}</div>
        <div class="buttons">
            <pretty-button @click="openQrCode()" padding="0px">
                <mini-qr content="{{website}}"></mini-qr>
            </pretty-button>
            <pretty-labeled-button
                *if="allowCopy"
                @click="copyToClipboard()"
                id="info.share.copy"
                class="copyButton"
            ></pretty-labeled-button>
        </div>
    `,
}, InfoShareComponent);
