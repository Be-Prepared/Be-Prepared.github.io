import { ClipboardService } from '../services/clipboard.service';
import { component, css, html } from 'fudgel';
import { di } from '../di';
import { UrlService } from '../services/url.service';

// Copies a link that came from outside the app. Phones can open links from an
// installed app in a view on top of it, even with target="_blank", and a web
// app can't ask for the real browser. Copying lets the person paste the link
// into whichever browser they like.
export class CopyLinkComponent {
    private _clipboardService = di(ClipboardService);
    private _urlService = di(UrlService);
    link = '';

    copy() {
        this._clipboardService.copy(this._urlService.toAddress(this.link));
    }
}

component('copy-link', {
    attr: ['link'],
    style: css`
        :host {
            display: block;
        }
    `,
    template: html`
        <pretty-button @click.stop.prevent="copy()"
            ><i18n-label id="shared.copyLink" ws=""></i18n-label
        ></pretty-button>
    `,
}, CopyLinkComponent);
