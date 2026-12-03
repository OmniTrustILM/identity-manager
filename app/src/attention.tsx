import type { AttentionItemView } from './bridge';
import type { Tone } from './components/tone';
import { AddToIlmIcon, AlarmIcon, AskedIcon, BusyIcon, ExpiredIcon, ExpiringIcon, type Icon, RevokedIcon } from './design-system/icons';
import { strings } from './strings';

/** The item of an attention list that is about one certificate. */
export type CertificateItem = Exclude<AttentionItemView, { kind: 'notInIlm' | 'waiting' | 'approval' | 'asked' }>;

/** The icon of an item with the tone of its tile, and the class of its detail text. */
export function attentionLook(item: AttentionItemView): { Icon: Icon; tone: Tone; detailTone: string } {
    switch (item.kind) {
        case 'expiring':
            return { Icon: AlarmIcon, tone: 'attention', detailTone: 'text-attention-text' };
        case 'expired':
            return { Icon: ExpiredIcon, tone: 'bad', detailTone: 'text-bad' };
        case 'revoked':
            return { Icon: RevokedIcon, tone: 'bad', detailTone: 'text-bad' };
        case 'asked':
            return { Icon: AskedIcon, tone: 'accent', detailTone: 'text-secondary' };
        case 'waiting':
            return item.state === 'pendingApproval'
                ? { Icon: ExpiringIcon, tone: 'wait', detailTone: 'text-secondary' }
                : { Icon: BusyIcon, tone: 'accent', detailTone: 'text-secondary' };
        case 'approval':
            return { Icon: ExpiringIcon, tone: 'accent', detailTone: 'text-secondary' };
        default:
            return { Icon: AddToIlmIcon, tone: 'accent', detailTone: 'text-secondary' };
    }
}

/** What is the matter with the certificate of an item, in words. */
export function attentionDetail(item: CertificateItem): string {
    switch (item.kind) {
        case 'expiring':
            return strings.expiresOnDate(strings.date(item.on), item.days);
        case 'expired':
            return strings.expiredOnDate(strings.date(item.on));
        default:
            return strings.revokedInIlm;
    }
}

/** What a request in progress waits for, in words. */
export function waitingDetail(item: Extract<AttentionItemView, { kind: 'waiting' }>): string {
    return item.state === 'pendingApproval' ? strings.waitingForApproval : strings.beingIssued;
}

/** What a request waiting for the person's approval asks for, in words. */
export function approvalDetail(item: Extract<AttentionItemView, { kind: 'approval' }>): string {
    return strings.approvalKinds[item.action];
}
