import { Fragment, type ReactNode, useId } from 'react';
import type { InventoryView, LocalCertificateView } from '../bridge';
import { FactRow } from '../components/FactRow/FactRow';
import { SectionHeading } from '../components/SectionHeading/SectionHeading';
import {
    CertificateIcon,
    ChipIcon,
    type Icon,
    KeyIcon,
    OfflineIcon,
    SmartCardIcon,
    SoftwareKeyIcon,
    SyncIcon,
} from '../design-system/icons';
import { useIlmWaiting } from '../ilm-waiting';
import { strings } from '../strings';

const fingerprintLineBytes = 16;
const dayMs = 24 * 60 * 60 * 1000;

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** When a certificate expires, in words; nothing is said when ILM does not give the dates. */
export function status(
    certificate: Readonly<{ notBefore: number | null; notAfter: number | null }>,
    now: number,
): { text: string; expired: boolean } {
    const { notBefore, notAfter } = certificate;
    if (notAfter === null) {
        return { text: '', expired: false };
    }
    if (notAfter <= now) {
        return { text: strings.expiredOn(strings.date(notAfter)), expired: true };
    }
    if (notBefore !== null && notBefore > now) {
        return { text: strings.validFromDate(strings.date(notBefore)), expired: false };
    }
    const days = Math.round((startOfDay(notAfter) - startOfDay(now)) / dayMs);
    if (days === 0) {
        return { text: strings.expiresToday, expired: false };
    }
    return { text: days === 1 ? strings.expiresTomorrow : strings.expiresInDays(days), expired: false };
}

/** ILM's codes, such as "pending_approval", as words. */
export function codeLabel(code: string): string {
    const words = code.replaceAll('_', ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}

function fingerprintLines(fingerprint: string): string[] {
    const bytes = fingerprint.split(':');
    const lines: string[] = [];
    for (let at = 0; at < bytes.length; at += fingerprintLineBytes) {
        lines.push(bytes.slice(at, at + fingerprintLineBytes).join(':'));
    }
    return lines;
}

/** The no-break space keeps the dot with the fact before it when a line wraps. */
const lineSeparator = '\u00a0\u00b7 ';

/** Two or more facts on one line, such as what a certificate is for and where its key is. */
export const joinFacts = (...facts: string[]) => facts.join(lineSeparator);

const locationIcons: Record<LocalCertificateView['location'], Icon> = {
    keychain: KeyIcon,
    secureEnclave: KeyIcon,
    tpm: ChipIcon,
    software: SoftwareKeyIcon,
    smartCard: SmartCardIcon,
    unknown: CertificateIcon,
};

/** The icon of the tile of a certificate: where its private key is kept. */
export const locationIcon = (location: LocalCertificateView['location']): Icon => locationIcons[location];

/** Text that may break after a separator but not inside a word, so that serials and names wrap where they are read. */
export function breakable(text: string): ReactNode {
    let offset = 0;
    return text.split(/(?<=[:,_\-=/])/).map((part) => {
        const start = offset;
        offset += part.length;
        return (
            <Fragment key={start}>
                {start > 0 && <wbr />}
                {part}
            </Fragment>
        );
    });
}

export function Group({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
    const id = useId();
    return (
        <section aria-labelledby={id} className="flex flex-col gap-s2">
            <SectionHeading id={id} title={title} level={3} />
            <dl className="flex flex-col">{children}</dl>
        </section>
    );
}

export function Field({ label, children, tone = 'text-primary' }: Readonly<{ label: string; children: ReactNode; tone?: string }>) {
    return (
        <FactRow label={label}>
            <span className={tone}>{typeof children === 'string' ? breakable(children) : children}</span>
        </FactRow>
    );
}

export function FingerprintGroup({ fingerprint }: Readonly<{ fingerprint: string }>) {
    return (
        <section className="flex flex-col gap-s2">
            <SectionHeading title={strings.fingerprintTitle} level={3} />
            <p data-fingerprint className="select-text break-words font-mono text-caption text-primary">
                {fingerprintLines(fingerprint).map((line) => (
                    <span key={line} className="block">
                        {breakable(line)}
                    </span>
                ))}
            </p>
        </section>
    );
}

/** The status of the validation ILM did, coloured when it is good or bad. */
export function validationTone(code: string): string {
    if (code === 'valid') {
        return 'text-fine';
    }
    return ['failed', 'invalid', 'revoked', 'expired'].includes(code) ? 'text-bad' : 'text-primary';
}

/** An arrow-key list: moves the selection with Up, Down, Home and End and focuses the new row. */
export function arrowTarget(key: string, index: number, last: number): number | undefined {
    return { ArrowDown: Math.min(index + 1, last), ArrowUp: Math.max(index - 1, 0), Home: 0, End: last }[key];
}

/** The check time or the offline line, with the button that checks ILM now. */
export function SyncLine({ inventory, onSync }: Readonly<{ inventory: InventoryView; onSync: () => void }>) {
    const { checking } = inventory;
    const waiting = useIlmWaiting();
    const stopped = checking || waiting;
    const stateOf = inventory.status;
    let note: string | null = null;
    if (checking) {
        note = strings.checkingIlm;
    } else if (stateOf.state === 'fresh') {
        note = strings.checkedWithIlm(stateOf.checkedAt);
    } else if (stateOf.state === 'offline') {
        note = stateOf.since === null ? strings.cannotReachIlm : strings.cannotReachIlmSince(stateOf.since);
    }
    return (
        <p className="flex items-center gap-s2 text-caption text-secondary">
            {!checking && stateOf.state === 'offline' && <OfflineIcon aria-hidden className="size-icon shrink-0" />}
            {note !== null && <output>{note}</output>}
            <button
                tabIndex={0}
                type="button"
                aria-label={strings.syncNow}
                title={strings.syncNow}
                disabled={stopped}
                onClick={onSync}
                className="flex size-control items-center justify-center rounded-control border border-button-edge bg-button text-primary disabled:opacity-disabled"
            >
                <SyncIcon aria-hidden className={`size-icon ${checking ? 'motion-safe:animate-spin' : ''}`} />
            </button>
        </p>
    );
}
