import { useEffect, useId, useRef, useState } from 'react';
import { useAppInfo } from '../app-info';
import {
    type AttentionItemView,
    type InventoryView,
    type LocalCertificateView,
    localCertificates,
    onInventoryChanged,
    type SummaryView,
} from '../bridge';
import { attentionDetail, attentionLook, waitingDetail } from '../attention';
import { CardRowBody } from '../components/CardRow/CardRow';
import { IconTile } from '../components/IconTile/IconTile';
import { SectionHeading } from '../components/SectionHeading/SectionHeading';
import type { Tone } from '../components/tone';
import { AlarmIcon, CertificateIcon, ExpiredIcon, FineIcon, type Icon, NotInIlmIcon } from '../design-system/icons';
import { useIlmWaiting } from '../ilm-waiting';
import { useNavigation } from '../navigation';
import { strings } from '../strings';
import { RenewStatus, useRenewNow } from '../renewNow';
import { useInventory } from '../useInventory';
import { useSummary } from '../useSummary';
import { AddToIlm } from './AddToIlm';
import { SyncLine } from './certificateParts';

type System = 'macos' | 'windows';

const secondary = 'h-control shrink-0 rounded-control border border-button-edge bg-button px-s3 text-body text-primary';
const primary = 'h-control shrink-0 rounded-control bg-accent px-s3 text-body text-on-accent';
const panel = 'rounded-panel border border-panel-edge bg-panel';
const barMax = 64;
const rowClass = 'flex items-center gap-s3 px-s2';

function Tile({ count, label, Icon, tone }: Readonly<{ count: number; label: string; Icon: Icon; tone: Tone }>) {
    const muted = count === 0;
    return (
        <li className={`flex flex-col gap-s1 p-s4 ${panel}`}>
            <span className="flex items-center justify-between">
                <span className={`text-large-title font-semibold ${muted ? 'text-tertiary' : 'text-primary'}`}>{count}</span>
                <IconTile icon={Icon} tone={tone} size="small" />
            </span>
            <span className={`text-body ${muted ? 'text-tertiary' : 'text-secondary'}`}>{label}</span>
        </li>
    );
}

function Tiles({ summary }: Readonly<{ summary: SummaryView }>) {
    const { valid, expiring, expired, notInIlm } = summary.counts;
    return (
        <ul aria-label={strings.countsLabel} className="grid grid-cols-4 gap-s3">
            <Tile count={valid} label={strings.valid} Icon={FineIcon} tone="fine" />
            <Tile count={expiring} label={strings.expiringSoon} Icon={AlarmIcon} tone="attention" />
            <Tile count={expired} label={strings.expired} Icon={ExpiredIcon} tone="bad" />
            {notInIlm !== null && <Tile count={notInIlm} label={strings.notInIlm} Icon={NotInIlmIcon} tone="wait" />}
        </ul>
    );
}

type Waiting = Extract<AttentionItemView, { kind: 'waiting' }>;
type Approval = Extract<AttentionItemView, { kind: 'approval' }>;
type Asked = Extract<AttentionItemView, { kind: 'asked' }>;
type Problem = Exclude<AttentionItemView, Waiting | Approval | Asked>;

const isWaiting = (item: AttentionItemView): item is Waiting => item.kind === 'waiting';
const isProblem = (item: AttentionItemView): item is Problem =>
    item.kind !== 'waiting' && item.kind !== 'approval' && item.kind !== 'asked';

interface Unmatched {
    certificates: LocalCertificateView[];
    /** Whether ILM can be asked now, so that they can be added. */
    canAdd: boolean;
    onAdd: () => void;
}

function Row({ item, unmatched, system }: Readonly<{ item: Problem; unmatched: Unmatched; system: System }>) {
    const { showCertificate } = useNavigation();
    const { progress, renew } = useRenewNow();
    const { Icon, tone, detailTone } = attentionLook(item);
    const names = unmatched.certificates.map((certificate) => certificate.name);
    let title: string;
    let detail: string | null = null;
    let action: { label: string; name: string; run: () => void } | null = null;
    if (item.kind === 'notInIlm') {
        title = strings.notInIlmCount(item.count, system);
        detail = names.length > 0 ? strings.nameList(names) : null;
        action = unmatched.canAdd && names.length > 0 ? { label: strings.addToIlm, name: strings.addToIlm, run: unmatched.onAdd } : null;
    } else {
        title = item.name;
        detail = attentionDetail(item);
        action = { label: strings.show, name: strings.showCertificate(item.name), run: () => showCertificate(item.fingerprint) };
    }
    const renewable = item.kind === 'expiring' && item.renewable && progress?.kind !== 'working' && progress?.kind !== 'done';
    const buttons = (action || renewable) && (
        <span className="flex items-center gap-s2">
            {action && (
                <button
                    tabIndex={0}
                    type="button"
                    aria-label={action.name}
                    onClick={action.run}
                    className={item.kind === 'notInIlm' ? primary : secondary}
                >
                    {action.label}
                </button>
            )}
            {renewable && (
                <button
                    tabIndex={0}
                    type="button"
                    aria-label={strings.renewName(title)}
                    disabled={progress?.kind === 'busy'}
                    onClick={() => renew(item.fingerprint)}
                    className={`${secondary} disabled:opacity-disabled`}
                >
                    {progress?.kind === 'busy' ? strings.renewing : strings.renew}
                </button>
            )}
        </span>
    );
    return (
        <li>
            <div className={rowClass}>
                <CardRowBody
                    icon={Icon}
                    tone={tone}
                    name={title}
                    detail={detail ?? undefined}
                    detailTone={detailTone}
                    status={<RenewStatus progress={progress} />}
                    trailing={buttons || undefined}
                />
            </div>
        </li>
    );
}

function Progress({ requests }: Readonly<{ requests: Waiting[] }>) {
    const id = useId();
    return (
        <section aria-labelledby={id} className="flex flex-col gap-s2">
            <SectionHeading id={id} title={strings.requestsInProgress} />
            <ul className={`p-s1 ${panel}`}>
                {requests.map((item) => {
                    const { Icon, tone, detailTone } = attentionLook(item);
                    return (
                        <li key={item.label}>
                            <div className={rowClass}>
                                <CardRowBody
                                    icon={Icon}
                                    tone={tone}
                                    name={item.label}
                                    detail={waitingDetail(item)}
                                    detailTone={detailTone}
                                />
                            </div>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

function Attention({ items, unmatched, system }: Readonly<{ items: Problem[]; unmatched: Unmatched; system: System }>) {
    const id = useId();
    return (
        <section aria-labelledby={id} className="flex flex-col gap-s2">
            <SectionHeading id={id} title={strings.needsAttention} />
            {items.length === 0 ? (
                <p className={`flex items-center gap-s2 p-s4 text-body text-primary ${panel}`}>
                    <FineIcon aria-hidden className="size-icon shrink-0 text-fine" />
                    {strings.nothingNeedsAttention}
                </p>
            ) : (
                <ul className={`p-s1 ${panel}`}>
                    {items.map((item) => (
                        <Row
                            key={item.kind === 'notInIlm' ? item.kind : `${item.kind}:${item.fingerprint}`}
                            item={item}
                            unmatched={unmatched}
                            system={system}
                        />
                    ))}
                </ul>
            )}
        </section>
    );
}

function Chart({ summary }: Readonly<{ summary: SummaryView }>) {
    const id = useId();
    const from = new Date(summary.computedAt);
    // The months run from the current one, in the local time zone.
    const months = summary.months.map((count, index) => ({
        count,
        at: new Date(from.getFullYear(), from.getMonth() + index, 1).getTime(),
    }));
    const most = Math.max(...summary.months);
    const expiring = summary.attention.filter((item) => item.kind === 'expiring');
    return (
        <section aria-labelledby={id} className="flex flex-col gap-s2">
            <SectionHeading id={id} title={strings.expiryChart} />
            <div className={`flex flex-col px-s5 py-s4 ${panel}`}>
                <ol aria-label={strings.expiryChartLabel} className="grid grid-cols-12 items-end gap-s2">
                    {months.map(({ count, at }, index) => (
                        <li key={at} className="flex flex-col items-center gap-s1 text-caption">
                            <span
                                className="flex flex-col items-center justify-end gap-s1"
                                style={{ height: `calc(${barMax}px + 1lh + var(--spacing-s1))` }}
                            >
                                {count > 0 ? (
                                    <>
                                        <span className="font-semibold text-primary">{count}</span>
                                        <span
                                            aria-hidden
                                            className="w-s4 rounded-t-control bg-accent"
                                            style={{ height: Math.max((count / most) * barMax, 4) }}
                                        />
                                    </>
                                ) : (
                                    <span className="sr-only">{count}</span>
                                )}
                            </span>
                            <span className={index === 0 ? 'font-semibold text-primary' : 'text-secondary'}>{strings.month(at)}</span>
                        </li>
                    ))}
                </ol>
                {expiring.length > 0 && (
                    <ul
                        aria-label={strings.expiringList}
                        className="mt-s3 flex flex-col gap-s1 border-t border-separator pt-s3 text-body text-secondary"
                    >
                        {expiring.map((item) => (
                            <li key={item.fingerprint}>
                                <span className="text-primary">{item.name}</span> {strings.expiresOn(strings.date(item.on), item.days)}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}

const lookedUp = (inventory: InventoryView | null, fingerprint: string) =>
    inventory?.listed === true && inventory.checked.includes(fingerprint) && !inventory.matches[fingerprint];

/** How the certificates on this computer stand: counts, what needs attention and the expiry of the next 12 months. */
export function Overview() {
    const { platform } = useAppInfo();
    const system: System = platform === 'macos' ? 'macos' : 'windows';
    const { inventory, syncError, sync } = useInventory();
    const summary = useSummary();
    const [local, setLocal] = useState<LocalCertificateView[]>([]);
    const [adding, setAdding] = useState<LocalCertificateView[] | null>(null);
    const latest = useRef(0);

    useEffect(() => {
        // The names of the certificates ILM does not know are read again whenever the inventory changes.
        let current = true;
        const read = () => {
            const id = ++latest.current;
            void localCertificates().then(
                (items) => current && id === latest.current && setLocal(items),
                () => undefined,
            );
        };
        const listening = onInventoryChanged(read).catch(() => undefined);
        void listening.then(read);
        return () => {
            current = false;
            void listening.then((stop) => stop?.());
        };
    }, []);

    const unmatched = local.filter((certificate) => lookedUp(inventory, certificate.fingerprint));
    const waiting = useIlmWaiting();
    const canAdd = inventory !== null && inventory.status.state !== 'offline' && !waiting;
    const requests = summary?.attention.filter(isWaiting) ?? [];
    const problems = summary?.attention.filter(isProblem) ?? [];
    const empty =
        summary !== null && problems.length === 0 && summary.counts.valid + summary.counts.expiring + summary.counts.expired === 0;

    return (
        <div className="@container flex min-h-full flex-col gap-s4">
            <header className="flex flex-col gap-s1">
                <h1 className="text-large-title font-semibold text-primary">{strings.overview}</h1>
                {inventory && <SyncLine inventory={inventory} onSync={sync} />}
                {syncError !== null && (
                    <p role="alert" className="text-caption text-bad">
                        {syncError}
                    </p>
                )}
            </header>
            {summary && <Tiles summary={summary} />}
            {requests.length > 0 && <Progress requests={requests} />}
            {summary && empty && (
                <div className={`flex flex-1 flex-col items-center justify-center gap-s3 p-s5 ${panel}`}>
                    <IconTile icon={CertificateIcon} tone="accent" size="large" />
                    <p className="text-body text-secondary">{strings.noCertificatesWithKey(system)}</p>
                </div>
            )}
            {summary && !empty && (
                <>
                    <Attention
                        items={problems}
                        unmatched={{ certificates: unmatched, canAdd, onAdd: () => setAdding(unmatched) }}
                        system={system}
                    />
                    <Chart summary={summary} />
                </>
            )}
            {adding && <AddToIlm certificates={adding} system={system} onClose={() => setAdding(null)} />}
        </div>
    );
}
