import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppInfo } from '../app-info';
import {
    type IlmCertificateView,
    type InventoryView,
    type KeyAlgorithm,
    type LocalCertificateView,
    localCertificates,
    makeSignInCertificate,
    type RaProfileChoice,
    requestChoices,
    type Use,
} from '../bridge';
import { ConfirmDialog } from '../components/ConfirmDialog/ConfirmDialog';
import { InIlmIcon, ManagedIcon, NotInIlmIcon, RevokedIcon, SignInKeyIcon } from '../design-system/icons';
import { useIlmWaiting } from '../ilm-waiting';
import { useNavigation } from '../navigation';
import { strings } from '../strings';
import { useInventory } from '../useInventory';
import { useSummary } from '../useSummary';
import { AddToIlm } from './AddToIlm';
import { arrowTarget, codeLabel, Field, FingerprintGroup, Group, status, SyncLine, validationTone } from './certificateParts';
import { IlmCertificates } from './IlmCertificates';
import { Request } from './Request';
import { RenewalGroup, showsRenewal } from './RenewalGroup';
import { RevokeAction } from './RevokeAction';

/** At most one request this often when the window comes back; the request the first answer needs is not delayed. */
const refreshEvery = 2000;
const pollEvery = 5000;

type State = { kind: 'loading' } | { kind: 'ready'; items: LocalCertificateView[] } | { kind: 'error'; message: string };
type System = 'macos' | 'windows';

const useLabel = (use: Use) => (use.kind === 'other' ? use.value : strings.useLabels[use.kind]);
const uses = (certificate: LocalCertificateView) =>
    certificate.uses.length === 0 ? strings.anyPurpose : certificate.uses.map(useLabel).join(', ');

const detailLocation = (certificate: LocalCertificateView) =>
    certificate.cardName === null ? strings.locationLabels[certificate.location] : strings.smartCardNamed(certificate.cardName);
const listLocation = (certificate: LocalCertificateView, namesCards: boolean) =>
    namesCards && certificate.cardName !== null ? certificate.cardName : strings.locationLabels[certificate.location];

function algorithm(key: KeyAlgorithm): string {
    switch (key.kind) {
        case 'rsa':
            return `RSA ${key.value.bits}`;
        case 'ec':
            return `ECDSA ${key.value.curve}`;
        case 'ed25519':
            return 'Ed25519';
        default:
            return key.value;
    }
}

type Match = IlmCertificateView | undefined;

/** Whether the last check looked this certificate up in ILM, so that having no match means it is not there. */
const lookedUp = (inventory: InventoryView | null, fingerprint: string) =>
    inventory?.listed === true && inventory.checked.includes(fingerprint);

const revokedInIlm = (match: Match) => match?.state === 'revoked';

/** What ILM knows of a local certificate, in two or three words; none before the first check. */
const ilmWord = (match: Match) => {
    if (!match) {
        return strings.notInIlm;
    }
    if (revokedInIlm(match)) {
        return strings.revokedInIlm;
    }
    return match.raProfile ? strings.managedByIlm : strings.inIlm;
};

function IlmLine({ match }: Readonly<{ match: Match }>) {
    let Icon = NotInIlmIcon;
    let tone = 'text-tertiary';
    if (revokedInIlm(match)) {
        Icon = RevokedIcon;
        tone = 'text-bad';
    } else if (match?.raProfile) {
        Icon = ManagedIcon;
        tone = 'text-fine';
    } else if (match) {
        Icon = InIlmIcon;
        tone = 'text-secondary';
    }
    return (
        <span
            title={match?.raProfile ? strings.managedThrough(match.raProfile.name) : undefined}
            className={`flex items-center gap-s1 text-caption ${tone}`}
        >
            <Icon aria-hidden className="size-[13px] shrink-0" />
            {ilmWord(match)}
        </span>
    );
}

function SignInMark() {
    return (
        <span role="img" aria-label={strings.signInCertificate} title={strings.signInCertificate} className="text-accent">
            <SignInKeyIcon aria-hidden className="size-icon shrink-0" />
        </span>
    );
}

const signInProblem = (problem: string) => strings.signInProblems[problem] ?? strings.otherSignInProblem(problem);

/** What the Sign in row says: a certificate revoked in ILM no longer signs in, whatever this computer finds. */
function signInRowOf(certificate: LocalCertificateView, match: Match): { text: string; fine: boolean } {
    if (revokedInIlm(match)) {
        return { text: strings.revokedInIlm, fine: false };
    }
    if (certificate.canSignIn) {
        return { text: strings.canSignInToIlm, fine: true };
    }
    return { text: signInProblem(certificate.signInProblem ?? ''), fine: false };
}

const primaryButton = 'h-button self-start rounded-control bg-accent px-s3 text-body text-on-accent';

/** The colour of a status text: expired is bad, expiring within the warning days needs attention. */
const statusTone = (expired: boolean, expiring: boolean) => {
    if (expired) {
        return 'text-bad';
    }
    return expiring ? 'text-attention-text' : 'text-secondary';
};

/** The button that makes a certificate ILM knows the person's sign-in certificate, after a question. */
function SignInAction({
    certificate,
    match,
    inventory,
    system,
    apply,
}: Readonly<{
    certificate: LocalCertificateView;
    match: Match;
    inventory: InventoryView;
    system: System;
    apply: (view: InventoryView) => void;
}>) {
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const allowed =
        match?.state === 'issued' &&
        !match.archived &&
        certificate.canSignIn &&
        inventory.status.state !== 'offline' &&
        inventory.signIn !== certificate.fingerprint;
    if (!allowed) {
        return null;
    }
    const current = inventory.signIn === null ? null : (inventory.matches[inventory.signIn]?.name ?? strings.currentSignInCertificate);

    const confirm = () => {
        setBusy(true);
        setProblem(null);
        makeSignInCertificate(certificate.fingerprint)
            .then(apply, (error) => setProblem(String(error) || strings.signInChangeFailed))
            .finally(() => {
                setBusy(false);
                setConfirming(false);
            });
    };

    return (
        <div className="flex flex-col gap-s2">
            <button tabIndex={0} type="button" onClick={() => setConfirming(true)} className={primaryButton}>
                {strings.makeSignInCertificate}
            </button>
            {problem !== null && (
                <p role="alert" className="text-caption text-bad">
                    {problem}
                </p>
            )}
            {confirming && (
                <ConfirmDialog
                    title={strings.signInQuestion(certificate.name)}
                    confirmLabel={strings.useThisCertificate}
                    busy={busy}
                    macos={system === 'macos'}
                    onConfirm={confirm}
                    onCancel={() => setConfirming(false)}
                >
                    {current !== null && strings.stopsWorking(current)}
                </ConfirmDialog>
            )}
        </div>
    );
}

function IlmGroup({ match, signIn }: Readonly<{ match: Match; signIn: boolean }>) {
    if (!match) {
        return (
            <Group title={strings.inIlmGroupTitle}>
                <Field label={strings.stateRow}>{strings.notInIlm}</Field>
            </Group>
        );
    }
    const revoked = revokedInIlm(match);
    const validation = revoked ? 'revoked' : match.validationStatus;
    let management = match.raProfile ? strings.managedThrough(match.raProfile.name) : strings.inIlmNotManaged;
    if (revoked) {
        management = strings.revokedInIlm;
    }
    return (
        <Group title={strings.inIlmGroupTitle}>
            <Field label={strings.stateRow}>{codeLabel(match.state)}</Field>
            <Field label={strings.validationRow} tone={validationTone(validation)}>
                {codeLabel(validation)}
            </Field>
            <Field label={strings.managementRow} tone={revoked ? 'text-bad' : undefined}>
                {management}
            </Field>
            {match.owner !== null && <Field label={strings.ownerRow}>{match.owner}</Field>}
            {signIn && <Field label={strings.signInRow}>{strings.yourSignInCertificate}</Field>}
        </Group>
    );
}

function Detail({
    certificate,
    now,
    inventory,
    expiring,
    system,
    apply,
    onShow,
}: Readonly<{
    certificate: LocalCertificateView;
    now: number;
    inventory: InventoryView | null;
    expiring: boolean;
    system: System;
    apply: (view: InventoryView) => void;
    onShow: (fingerprint: string) => void;
}>) {
    const state = status(certificate, now);
    const known = lookedUp(inventory, certificate.fingerprint);
    const match = inventory?.matches[certificate.fingerprint];
    const renewal = inventory?.renewals[certificate.fingerprint];
    const signInRow = signInRowOf(certificate, known ? match : undefined);
    // The dialog stays open while it reports, although the check that follows makes ILM know the certificate.
    const [adding, setAdding] = useState(false);
    const waiting = useIlmWaiting();
    const canAdd = inventory?.status.state !== 'offline' && !waiting;
    return (
        <section aria-labelledby="certificate-title" className="flex min-w-0 flex-col gap-s4">
            <header className="flex flex-col gap-s1">
                <h2 id="certificate-title" className="text-title font-semibold text-primary">
                    {certificate.name}
                </h2>
                <p className={`text-caption ${statusTone(state.expired, expiring)}`}>{state.text}</p>
            </header>
            <Group title={strings.certificateGroupTitle}>
                <Field label={strings.validFrom}>{strings.date(certificate.notBefore)}</Field>
                <Field label={strings.validUntil}>{strings.date(certificate.notAfter)}</Field>
                <Field label={strings.issuer}>{certificate.issuerName}</Field>
                <Field label={strings.serial}>{certificate.serial}</Field>
            </Group>
            {known && <IlmGroup match={match} signIn={inventory?.signIn === certificate.fingerprint} />}
            {known && !match && canAdd && (
                <button tabIndex={0} type="button" onClick={() => setAdding(true)} className={primaryButton}>
                    {strings.addToIlm}
                </button>
            )}
            <Group title={strings.useGroupTitle}>
                <Field label={strings.allowedFor}>{uses(certificate)}</Field>
                <dt className="text-secondary">{strings.signInRow}</dt>
                <dd className={`break-words ${signInRow.fine ? 'text-fine' : 'text-bad'}`}>{signInRow.text}</dd>
            </Group>
            <Group title={strings.privateKeyGroupTitle}>
                <Field label={strings.location}>{detailLocation(certificate)}</Field>
                <Field label={strings.algorithm}>{algorithm(certificate.key)}</Field>
            </Group>
            {showsRenewal(renewal) && (
                <RenewalGroup
                    key={`renewal:${certificate.fingerprint}`}
                    fingerprint={certificate.fingerprint}
                    view={renewal}
                    apply={apply}
                    onShow={onShow}
                />
            )}
            <Group title={strings.namesGroupTitle}>
                <Field label={strings.subject}>{certificate.subject}</Field>
                {certificate.alternativeNames.length > 0 && (
                    <Field label={strings.alternativeNames}>{certificate.alternativeNames.join(', ')}</Field>
                )}
            </Group>
            <FingerprintGroup fingerprint={certificate.fingerprint} />
            {adding && <AddToIlm certificates={[certificate]} system={system} onClose={() => setAdding(false)} />}
            {known && inventory && (
                <SignInAction
                    key={certificate.fingerprint}
                    certificate={certificate}
                    match={match}
                    inventory={inventory}
                    system={system}
                    apply={apply}
                />
            )}
            {inventory && (
                <RevokeAction key={`revoke:${certificate.fingerprint}`} certificate={certificate} system={system} renewal={renewal} />
            )}
        </section>
    );
}

const columns = 'grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-x-s3 px-s3';

function List({
    items,
    selected,
    now,
    inventory,
    expiring,
    onSelect,
}: Readonly<{
    items: LocalCertificateView[];
    selected: number;
    now: number;
    inventory: InventoryView | null;
    expiring: ReadonlySet<string>;
    onSelect: (index: number) => void;
}>) {
    const rows = useRef<(HTMLDivElement | null)[]>([]);

    const move = (event: KeyboardEvent, index: number) => {
        const target = arrowTarget(event.key, index, items.length - 1);
        if (target !== undefined) {
            event.preventDefault();
            onSelect(target);
            rows.current[target]?.focus();
        }
    };

    const namesCards = new Set(items.map((item) => item.cardName).filter((name) => name !== null)).size > 1;

    return (
        <div className="flex min-w-0 flex-col gap-s1">
            <div aria-hidden className={`${columns} border-b border-separator pb-s2 text-caption font-semibold text-secondary`}>
                <span>{strings.certificateHeader}</span>
                <span>{strings.privateKeyHeader}</span>
                <span>{strings.statusHeader}</span>
            </div>
            <div role="listbox" aria-label={strings.certificatesListLabel} className="flex flex-col">
                {items.map((certificate, index) => {
                    const state = status(certificate, now);
                    const match = inventory?.matches[certificate.fingerprint];
                    const known = lookedUp(inventory, certificate.fingerprint);
                    const signIn = known && inventory?.signIn === certificate.fingerprint;
                    const location = listLocation(certificate, namesCards);
                    const label = [
                        certificate.name,
                        uses(certificate),
                        location,
                        state.text,
                        known ? ilmWord(match) : null,
                        signIn ? strings.signInCertificate : null,
                    ]
                        .filter(Boolean)
                        .join(', ');
                    return (
                        <div
                            key={certificate.fingerprint}
                            ref={(row) => {
                                rows.current[index] = row;
                            }}
                            role="option"
                            tabIndex={index === selected ? 0 : -1}
                            aria-selected={index === selected}
                            aria-label={label}
                            onClick={() => onSelect(index)}
                            onKeyDown={(event) => move(event, index)}
                            className={`${columns} cursor-default rounded-control py-s2 hover:bg-row-hover aria-selected:bg-row-current motion-safe:transition-colors`}
                        >
                            <span className="flex min-w-0 flex-col">
                                <span className="flex min-w-0 items-center gap-s1 text-body text-primary">
                                    <span className="truncate" title={certificate.name}>
                                        {certificate.name}
                                    </span>
                                    {signIn && <SignInMark />}
                                </span>
                                <span className="truncate text-caption text-secondary">{uses(certificate)}</span>
                            </span>
                            <span className="min-w-0 truncate text-body text-secondary" title={location}>
                                {location}
                            </span>
                            <div className="flex min-w-0 flex-col">
                                <span
                                    className={`truncate text-body ${statusTone(state.expired, expiring.has(certificate.fingerprint))}`}
                                    title={state.text}
                                >
                                    {state.text}
                                </span>
                                {known && <IlmLine match={match} />}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function Views({ view, onChoose, system }: Readonly<{ view: View; onChoose: (view: View) => void; system: System }>) {
    const choices: [View, string][] = [
        ['local', strings.onThisComputer(system)],
        ['ilm', strings.inIlm],
    ];
    return (
        <fieldset className="flex shrink-0 gap-s1 rounded-control border border-button-edge bg-button p-s1">
            <legend className="sr-only">{strings.viewLabel}</legend>
            {choices.map(([id, label]) => (
                <button
                    tabIndex={0}
                    key={id}
                    type="button"
                    aria-pressed={view === id}
                    onClick={() => onChoose(id)}
                    className="h-control rounded-control px-s3 text-body text-secondary aria-pressed:bg-surface aria-pressed:text-primary"
                >
                    {label}
                </button>
            ))}
        </fieldset>
    );
}

type View = 'local' | 'ilm';

/** The person's certificates that have a private key on this computer, with the detail of the selected one. */
export function Certificates() {
    const { platform } = useAppInfo();
    const system: System = platform === 'macos' ? 'macos' : 'windows';
    const [state, setState] = useState<State>({ kind: 'loading' });
    const [chosen, setChosen] = useState<string | null>(null);
    const latest = useRef(0);
    const lastAsked = useRef(0);
    const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
    const reading = useRef(false);

    const request = useCallback(() => {
        const id = ++latest.current;
        lastAsked.current = Date.now();
        reading.current = true;
        localCertificates().then(
            (items) => {
                if (id !== latest.current) {
                    return;
                }
                reading.current = false;
                setState((current) =>
                    current.kind === 'ready' && JSON.stringify(current.items) === JSON.stringify(items)
                        ? current
                        : { kind: 'ready', items },
                );
                setChosen((current) =>
                    items.some((certificate) => certificate.fingerprint === current) ? current : (items[0]?.fingerprint ?? null),
                );
            },
            (error) => {
                if (id !== latest.current) {
                    return;
                }
                reading.current = false;
                setState({ kind: 'error', message: String(error) || strings.certificatesLoadFailed });
            },
        );
    }, []);

    useEffect(() => {
        request();
        const refresh = () => {
            if (document.visibilityState === 'hidden' || pending.current !== null) {
                return;
            }
            const wait = lastAsked.current + refreshEvery - Date.now();
            if (wait <= 0) {
                request();
                return;
            }
            pending.current = setTimeout(() => {
                pending.current = null;
                refresh();
            }, wait);
        };
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        const poll = setInterval(() => reading.current || refresh(), pollEvery);
        return () => {
            clearInterval(poll);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
            if (pending.current !== null) {
                clearTimeout(pending.current);
                pending.current = null;
            }
            latest.current += 1;
        };
    }, [request]);

    const { inventory, syncError, sync, apply } = useInventory();
    const canRequest = inventory?.canRequest === true && inventory.status.state !== 'offline';
    const checkedAt = inventory?.status.state === 'fresh' ? inventory.status.checkedAt : null;
    const [profiles, setProfiles] = useState<RaProfileChoice[]>([]);
    /** The profiles the open wizard was started with; it stays open while the toolbar changes. */
    const [requesting, setRequesting] = useState<RaProfileChoice[] | null>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: `checkedAt` only asks for the profiles again after a check.
    useEffect(() => {
        if (!canRequest) {
            setProfiles([]);
            return;
        }
        let current = true;
        requestChoices().then(
            (choices) => current && setProfiles(choices),
            () => current && setProfiles([]),
        );
        return () => {
            current = false;
        };
    }, [canRequest, checkedAt]);
    const summary = useSummary();
    const expiring = useMemo(
        () => new Set(summary?.attention.flatMap((item) => (item.kind === 'expiring' ? [item.fingerprint] : [])) ?? []),
        [summary],
    );
    const { showing: requested } = useNavigation();
    const [view, setView] = useState<View>('local');

    useEffect(() => {
        // Sent here from Overview or the tray: that certificate is selected, in the list of this computer.
        if (requested) {
            setChosen(requested.fingerprint);
            setView('local');
        }
    }, [requested]);
    const [ilmTotal, setIlmTotal] = useState<number | null>(null);

    const items = state.kind === 'ready' ? state.items : [];
    const found = items.findIndex((certificate) => certificate.fingerprint === chosen);
    const selected = Math.max(found, 0);
    const now = Date.now();
    const listed = inventory?.listed === true;
    const showing = listed ? view : 'local';
    const local = useMemo(() => new Set(items.map((certificate) => certificate.fingerprint)), [items]);
    const looked = items.filter((certificate) => lookedUp(inventory, certificate.fingerprint));
    const known = looked.length > 0;
    const inIlm = looked.filter((certificate) => inventory?.matches[certificate.fingerprint]).length;

    let subline: string | null = null;
    if (showing === 'ilm') {
        subline = ilmTotal === null ? null : strings.certificatesInIlmCount(ilmTotal);
    } else if (state.kind === 'ready') {
        subline = known ? strings.certificatesInIlm(items.length, inIlm, system) : strings.certificatesOnThisComputer(items.length, system);
    }

    return (
        <div className="@container flex flex-col gap-s4">
            <header className="flex items-start justify-between gap-s4">
                <div className="flex min-w-0 flex-col gap-s1">
                    <h1 className="text-large-title font-semibold text-primary">{strings.certificates}</h1>
                    {subline !== null && <p className="text-body text-secondary">{subline}</p>}
                    {listed && inventory && <SyncLine inventory={inventory} onSync={sync} />}
                    {syncError !== null && (
                        <p role="alert" className="text-caption text-bad">
                            {syncError}
                        </p>
                    )}
                </div>
                <div className="flex shrink-0 items-center gap-s3">
                    {profiles.length > 0 && (
                        <button type="button" onClick={() => setRequesting(profiles)} className={primaryButton}>
                            {strings.requestCertificate}
                        </button>
                    )}
                    {listed && <Views view={showing} onChoose={setView} system={system} />}
                </div>
            </header>
            {requesting && <Request profiles={requesting} platform={platform} onClose={() => setRequesting(null)} />}
            {showing === 'ilm' && inventory && (
                <IlmCertificates inventory={inventory} local={local} system={system} onTotal={setIlmTotal} />
            )}
            {showing === 'local' && state.kind === 'error' && (
                <div role="alert" className="flex flex-col items-start gap-s3 text-body text-bad">
                    <p>{state.message}</p>
                    <button
                        tabIndex={0}
                        type="button"
                        onClick={request}
                        className="h-control rounded-control border border-button-edge bg-button px-s3 text-body text-primary"
                    >
                        {strings.tryAgain}
                    </button>
                </div>
            )}
            {showing === 'local' && state.kind === 'ready' && items.length === 0 && (
                <p className="text-body text-secondary">{strings.noLocalCertificates(system)}</p>
            )}
            {showing === 'local' && state.kind === 'ready' && items.length > 0 && (
                <div className="flex flex-col gap-s5 @3xl:flex-row">
                    <div className="min-w-0 flex-[3]">
                        <List
                            items={items}
                            selected={selected}
                            now={now}
                            inventory={inventory}
                            expiring={expiring}
                            onSelect={(index) => setChosen(items[index]?.fingerprint ?? null)}
                        />
                    </div>
                    <div className="min-w-0 flex-[2] border-t border-separator pt-s4 @3xl:border-t-0 @3xl:border-l @3xl:pt-0 @3xl:pl-s5">
                        {items[selected] && (
                            <Detail
                                certificate={items[selected]}
                                now={now}
                                inventory={inventory}
                                expiring={expiring.has(items[selected].fingerprint)}
                                system={system}
                                apply={apply}
                                onShow={setChosen}
                            />
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
