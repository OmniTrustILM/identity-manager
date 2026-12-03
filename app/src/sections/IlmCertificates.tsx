import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type IlmCertificateView, type IlmPageView, ilmCertificates, type InventoryView } from '../bridge';
import { CardRowBody, cardRowClass } from '../components/CardRow/CardRow';
import { DetailHeader } from '../components/DetailHeader/DetailHeader';
import { IconTile } from '../components/IconTile/IconTile';
import { StatusDot } from '../components/StatusDot/StatusDot';
import { StatusPill } from '../components/StatusPill/StatusPill';
import type { Tone } from '../components/tone';
import {
    ArchivedIcon,
    CertificateIcon,
    FineIcon,
    type Icon,
    InIlmIcon,
    LaptopIcon,
    MonitorIcon,
    ProblemIcon,
    RevokedIcon,
    SearchIcon,
} from '../design-system/icons';
import { strings } from '../strings';
import { arrowTarget, codeLabel, Field, FingerprintGroup, Group, joinFacts, status, validationTone } from './certificateParts';

const pageSize = 50;
const searchPause = 400;

type Result = { page: IlmPageView | null; error: string | null; loading: boolean };

const pagerButton = 'h-control rounded-control border border-button-edge bg-button px-s3 text-body text-primary disabled:opacity-disabled';
const panel = 'rounded-panel border border-panel-edge bg-panel';

type System = 'macos' | 'windows';

/** Expired or revoked in ILM is bad; ILM gives no warning period, so nothing else needs attention. */
const toneOf = (certificate: IlmCertificateView, expired: boolean): 'bad' | 'fine' =>
    expired || certificate.state === 'revoked' ? 'bad' : 'fine';

function Detail({ certificate, now }: Readonly<{ certificate: IlmCertificateView; now: number }>) {
    const state = status(certificate, now);
    const health = toneOf(certificate, state.expired);
    return (
        <section aria-labelledby="ilm-certificate-title" className="flex min-w-0 flex-col">
            <div className="flex flex-col divide-y divide-separator *:py-s4 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
                <DetailHeader
                    icon={CertificateIcon}
                    tone={health === 'fine' ? 'accent' : health}
                    title={certificate.name}
                    titleId="ilm-certificate-title"
                    subtitle={certificate.issuerName ?? undefined}
                    pills={state.text === '' ? undefined : <StatusPill tone={health}>{state.text}</StatusPill>}
                />
                <Group title={strings.certificateGroupTitle}>
                    {certificate.notBefore !== null && <Field label={strings.validFrom}>{strings.date(certificate.notBefore)}</Field>}
                    {certificate.notAfter !== null && <Field label={strings.validUntil}>{strings.date(certificate.notAfter)}</Field>}
                    {certificate.issuerName !== null && <Field label={strings.issuer}>{certificate.issuerName}</Field>}
                    {certificate.serial !== null && <Field label={strings.serial}>{certificate.serial}</Field>}
                </Group>
                <Group title={strings.inIlmGroupTitle}>
                    <Field label={strings.stateRow}>{codeLabel(certificate.state)}</Field>
                    <Field label={strings.validationRow} tone={validationTone(certificate.validationStatus)}>
                        {codeLabel(certificate.validationStatus)}
                    </Field>
                    <Field label={strings.raProfileRow}>{certificate.raProfile?.name ?? strings.notManaged}</Field>
                    {certificate.owner !== null && <Field label={strings.ownerRow}>{certificate.owner}</Field>}
                    {certificate.groups.length > 0 && <Field label={strings.groupsRow}>{certificate.groups.join(', ')}</Field>}
                </Group>
                {certificate.fingerprint !== null && <FingerprintGroup fingerprint={certificate.fingerprint} />}
            </div>
        </section>
    );
}

/** The line under the expiry: the state in ILM, or that the certificate is archived, and whether it is on this computer. */
function stateLine(certificate: IlmCertificateView, here: boolean, system: System): { icon: Icon; text: string; tone: string } {
    let icon = certificate.state === 'issued' ? FineIcon : InIlmIcon;
    let tone = 'text-secondary';
    if (certificate.state === 'revoked') {
        icon = RevokedIcon;
        tone = 'text-bad';
    } else if (certificate.archived) {
        icon = ArchivedIcon;
        tone = 'text-tertiary';
    }
    const word = certificate.archived ? strings.archived : codeLabel(certificate.state);
    return { icon, text: joinFacts(...[word, here ? strings.onThisComputer(system) : null].filter((part) => part !== null)), tone };
}

function List({
    items,
    selected,
    now,
    local,
    system,
    onSelect,
}: Readonly<{
    items: IlmCertificateView[];
    selected: number;
    now: number;
    local: ReadonlySet<string>;
    system: System;
    onSelect: (index: number) => void;
}>) {
    const rows = useRef<(HTMLDivElement | null)[]>([]);
    const Computer = system === 'macos' ? LaptopIcon : MonitorIcon;

    const move = (event: KeyboardEvent, index: number) => {
        const target = arrowTarget(event.key, index, items.length - 1);
        if (target !== undefined) {
            event.preventDefault();
            onSelect(target);
            rows.current[target]?.focus();
        }
    };

    return (
        <div role="listbox" aria-label={strings.ilmCertificatesListLabel} className="flex flex-col">
            {items.map((certificate, index) => {
                const state = status(certificate, now);
                const health = toneOf(certificate, state.expired);
                const here = certificate.fingerprint !== null && local.has(certificate.fingerprint);
                const line = stateLine(certificate, here, system);
                const Mark = here ? Computer : line.icon;
                const label = [
                    certificate.name,
                    certificate.issuerName,
                    codeLabel(certificate.state),
                    state.text,
                    here ? strings.onThisComputer(system) : null,
                    certificate.archived ? strings.archived : null,
                ]
                    .filter(Boolean)
                    .join(', ');
                const tone: Tone = health === 'fine' ? 'accent' : health;
                return (
                    <div
                        key={certificate.uuid}
                        ref={(row) => {
                            rows.current[index] = row;
                        }}
                        role="option"
                        tabIndex={index === selected ? 0 : -1}
                        aria-selected={index === selected}
                        aria-label={label}
                        onClick={() => onSelect(index)}
                        onKeyDown={(event) => move(event, index)}
                        className={`${cardRowClass(index === selected)} cursor-default motion-safe:transition-colors`}
                    >
                        <CardRowBody
                            icon={CertificateIcon}
                            tone={tone}
                            name={certificate.name}
                            detail={certificate.issuerName ?? undefined}
                            selected={index === selected}
                            trailing={
                                <>
                                    {state.text !== '' && (
                                        <span className="flex items-center gap-s2 text-body">
                                            <StatusDot tone={health} />
                                            <span className={state.expired ? 'text-bad' : 'text-secondary'}>{state.text}</span>
                                        </span>
                                    )}
                                    <span className={`flex items-center gap-s1 text-caption ${line.tone}`}>
                                        {here ? (
                                            <span
                                                role="img"
                                                aria-label={strings.onThisComputer(system)}
                                                title={strings.onThisComputer(system)}
                                            >
                                                <Mark aria-hidden className="size-icon-small shrink-0" />
                                            </span>
                                        ) : (
                                            <Mark aria-hidden className="size-icon-small shrink-0" />
                                        )}
                                        {line.text}
                                    </span>
                                </>
                            }
                        />
                    </div>
                );
            })}
        </div>
    );
}

function Pager({
    shown,
    count,
    offline,
    onPage,
}: Readonly<{ shown: IlmPageView; count: number; offline: boolean; onPage: (page: number) => void }>) {
    const from = count > 0 ? (shown.pageNumber - 1) * pageSize + 1 : 0;
    return (
        <nav className="flex items-center justify-between px-s2 pt-s3 pb-s1">
            <button
                tabIndex={0}
                type="button"
                disabled={offline || shown.pageNumber <= 1}
                onClick={() => onPage(shown.pageNumber - 1)}
                className={pagerButton}
            >
                {strings.previous}
            </button>
            {count > 0 && (
                <output className="text-body text-secondary">{strings.pageRange(from, from + count - 1, shown.totalItems)}</output>
            )}
            <button
                tabIndex={0}
                type="button"
                disabled={offline || shown.pageNumber >= shown.totalPages}
                onClick={() => onPage(shown.pageNumber + 1)}
                className={pagerButton}
            >
                {strings.next}
            </button>
        </nav>
    );
}

/** Everything ILM lists that the person may see, a page at a time, with a search by name; it offers no actions. */
export function IlmCertificates({
    inventory,
    local,
    system,
    onTotal,
}: Readonly<{ inventory: InventoryView; local: ReadonlySet<string>; system: System; onTotal: (total: number | null) => void }>) {
    const offline = inventory.status.state === 'offline' && inventory.status.unreachable;
    const since = inventory.status.state === 'offline' ? inventory.status.since : null;
    const cached = inventory.firstPage;
    const checkedAt = inventory.checkedAt;
    const [text, setText] = useState('');
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(1);
    const [retry, setRetry] = useState(0);
    const [chosen, setChosen] = useState<string | null>(null);
    const [result, setResult] = useState<Result>({ page: null, error: null, loading: true });
    const latest = useRef(0);
    const pause = useRef<ReturnType<typeof setTimeout> | null>(null);
    const stopPause = useCallback(() => {
        if (pause.current !== null) {
            clearTimeout(pause.current);
            pause.current = null;
        }
    }, []);

    // Each request carries a number; an answer to an older one is dropped. A new check of ILM asks again.
    // biome-ignore lint/correctness/useExhaustiveDependencies: `retry` and `checkedAt` only repeat the request.
    useEffect(() => {
        if (offline) {
            return;
        }
        const id = ++latest.current;
        setResult((current) => ({ ...current, error: null, loading: true }));
        ilmCertificates(page, query === '' ? null : query).then(
            (answer) => id === latest.current && setResult({ page: answer, error: null, loading: false }),
            (error) =>
                id === latest.current &&
                setResult((current) => ({ ...current, error: String(error) || strings.ilmLoadFailed, loading: false })),
        );
        return () => {
            latest.current += 1;
        };
    }, [offline, page, query, retry, checkedAt]);

    useEffect(() => {
        if (offline) {
            stopPause();
            setText('');
            setQuery('');
            setPage(1);
            setResult({ page: cached, error: null, loading: false });
        }
    }, [offline, cached, stopPause]);

    useEffect(
        () => () => {
            if (pause.current !== null) {
                clearTimeout(pause.current);
            }
        },
        [],
    );

    const total = result.page?.totalItems ?? null;
    useEffect(() => {
        onTotal(total);
        return () => onTotal(null);
    }, [total, onTotal]);

    const commit = (value: string) => {
        stopPause();
        const next = value.trim();
        if (next !== query) {
            setQuery(next);
            setPage(1);
        }
    };

    const items = result.page?.certificates ?? [];
    const found = items.findIndex((certificate) => certificate.uuid === chosen);
    const selected = Math.max(found, 0);
    const now = Date.now();
    const shown = result.page;

    return (
        <div className="flex flex-1 gap-s4">
            <div className={`@container flex min-w-0 flex-[9] flex-col gap-s2 p-s2 ${panel}`}>
                <div className="relative">
                    <SearchIcon
                        aria-hidden
                        className="pointer-events-none absolute top-1/2 left-s3 size-icon -translate-y-1/2 text-secondary"
                    />
                    <input
                        type="search"
                        value={text}
                        disabled={offline}
                        placeholder={strings.searchByName}
                        aria-label={strings.searchByName}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        onChange={(event) => {
                            const value = event.target.value;
                            setText(value);
                            stopPause();
                            pause.current = setTimeout(() => commit(value), searchPause);
                        }}
                        onKeyDown={(event) => event.key === 'Enter' && commit(text)}
                        className="h-control w-full rounded-control border border-input-edge bg-input pr-s3 pl-[calc(var(--spacing-s3)+var(--spacing-icon)+var(--spacing-s2))] text-body text-primary disabled:opacity-disabled"
                    />
                </div>
                {offline && (
                    <p className="flex items-center gap-s1 px-s2 text-caption text-attention-text">
                        <ProblemIcon aria-hidden className="size-icon-small shrink-0" />
                        {strings.ilmOffline(since)}
                    </p>
                )}
                {result.error !== null && (
                    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-s3 p-s5">
                        <IconTile icon={ProblemIcon} tone="bad" size="large" />
                        <p className="text-body text-secondary">{result.error}</p>
                        <button tabIndex={0} type="button" onClick={() => setRetry((count) => count + 1)} className={pagerButton}>
                            {strings.tryAgain}
                        </button>
                    </div>
                )}
                {result.error === null && !result.loading && shown !== null && items.length === 0 && (
                    <div className="flex flex-1 flex-col items-center justify-center gap-s3 p-s5">
                        <IconTile icon={CertificateIcon} tone="accent" size="large" />
                        <p className="text-body text-secondary">{strings.noIlmCertificates}</p>
                    </div>
                )}
                {items.length > 0 && (
                    <List
                        items={items}
                        selected={selected}
                        now={now}
                        local={local}
                        system={system}
                        onSelect={(index) => setChosen(items[index]?.uuid ?? null)}
                    />
                )}
                {shown && (items.length > 0 || shown.pageNumber > 1) && (
                    <div className="mt-auto">
                        <Pager shown={shown} count={items.length} offline={offline} onPage={setPage} />
                    </div>
                )}
            </div>
            {items.length > 0 && (
                <div className={`@container min-w-0 flex-[8] p-s4 ${panel}`}>
                    {items[selected] && <Detail certificate={items[selected]} now={now} />}
                </div>
            )}
        </div>
    );
}
