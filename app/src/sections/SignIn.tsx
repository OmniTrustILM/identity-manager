import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
    cancelSignIn,
    type CertificateChoice,
    certificates,
    connect,
    onSignInChoices,
    type ProviderChoice,
    reopenBrowser,
    type SessionView,
    signIn,
    signInAgain,
    signInWithCertificate,
    signOut,
} from '../bridge';
import { TextField } from '../components/TextField/TextField';
import { IconTile } from '../components/IconTile/IconTile';
import { AppIcon, BusyIcon, CertificateIcon, LockIcon, NextIcon, ProblemIcon, SignInKeyIcon } from '../design-system/icons';
import { strings } from '../strings';

type Idle = Extract<SessionView, { state: 'signedOut' }>;
type Waiting = Extract<SessionView, { state: 'signingIn' }>;

// WebKit leaves buttons out of the Tab order unless they say so.
const button = 'h-button shrink-0 rounded-control px-s4 text-body';
// The footer puts the main step on the right on macOS and first on Windows: the order is the one of the elements.
const primary = `${button} bg-accent text-on-accent disabled:opacity-disabled in-data-[os=macos]:order-2 in-data-[os=macos]:ml-auto`;
const secondary = `${button} border border-button-edge bg-button text-primary`;
const stepBody = 'flex flex-1 flex-col gap-s3';

function useFirstFocus<T extends HTMLElement>() {
    const first = useRef<T>(null);
    useEffect(() => first.current?.focus(), []);
    return first;
}

function Problem({ id, children }: Readonly<{ id: string; children: ReactNode }>) {
    return (
        <p id={id} role="alert" className="flex items-center gap-s2 text-caption text-bad">
            <ProblemIcon aria-hidden className="size-icon shrink-0" />
            {children}
        </p>
    );
}

function Footer({ children }: Readonly<{ children: ReactNode }>) {
    return <div className="mt-auto flex justify-end gap-s2 pt-s3 in-data-[os=macos]:justify-start">{children}</div>;
}

function Step({ title, hint, children }: Readonly<{ title: string; hint: ReactNode; children: ReactNode }>) {
    return (
        <main className="flex min-h-screen flex-col bg-surface px-[calc(var(--spacing-s5)+var(--spacing-s4))] pt-s4 pb-[calc(var(--spacing-s5)+var(--spacing-s1))] in-data-[os=macos]:pt-[calc(var(--spacing-titlebar)+var(--spacing-s2))]">
            <div className="mx-auto flex w-full max-w-wizard flex-1 flex-col gap-s3">
                <AppIcon aria-hidden className="size-[calc(var(--spacing-s5)+var(--spacing-s2))] shrink-0" />
                <header className="flex flex-col gap-s1">
                    <h1 className="text-large-title font-semibold text-primary">{title}</h1>
                    {hint && <div className="text-body text-secondary">{hint}</div>}
                </header>
                {children}
            </div>
        </main>
    );
}

const certificateId = 'certificate';

function reason(error: unknown): string {
    return String(error) || strings.connectFailed;
}

/**
 * Connect and Welcome: the address, read-only when the organization sets it, and the step to the choice of provider.
 * Focus starts in the field, or on Sign in when there is nothing to type; Sign in takes it back after a failed attempt,
 * since it loses focus while it is off.
 */
function Address({ view, onChoose }: Readonly<{ view: Idle; onChoose: (providers: ProviderChoice[]) => void }>) {
    const id = useId();
    const noteId = `${id}-note`;
    const problemId = `${id}-problem`;
    const managed = view.locked && view.address !== null;
    const field = useFirstFocus<HTMLInputElement>();
    const proceed = useRef<HTMLButtonElement>(null);
    const [address, setAddress] = useState(view.address ?? '');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const shown = error ?? view.problem;

    useEffect(() => {
        if (managed && !busy && document.activeElement === document.body) {
            proceed.current?.focus();
        }
    }, [managed, busy]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const providers = await connect(address.trim());
            if (providers.length === 0) {
                setError(strings.connectFailed);
            } else if (providers.length === 1 && providers[0] && providers[0].id !== certificateId) {
                await signIn(providers[0].id);
            } else {
                onChoose(providers);
            }
        } catch (error_) {
            setError(reason(error_));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Step title={managed ? strings.welcomeTitle : strings.connectTitle} hint={managed ? strings.welcomeHint : strings.connectHint}>
            <form onSubmit={submit} className={stepBody}>
                <div className="flex flex-col gap-s1">
                    <label htmlFor={id} className="text-caption text-secondary">
                        {strings.ilmAddress}
                    </label>
                    <div className="relative flex items-center">
                        <TextField
                            id={id}
                            ref={managed ? undefined : field}
                            value={address}
                            readOnly={managed}
                            aria-invalid={shown && !managed ? true : undefined}
                            aria-describedby={[managed && noteId, shown && problemId].filter(Boolean).join(' ') || undefined}
                            onChange={(event) => {
                                setAddress(event.target.value);
                                setError(null);
                            }}
                            className={managed ? 'pr-[calc(var(--spacing-s5)+var(--spacing-s2))]' : undefined}
                        />
                        {managed && <LockIcon aria-hidden className="pointer-events-none absolute right-s3 size-icon text-secondary" />}
                    </div>
                    {managed && (
                        <p id={noteId} className="flex items-center gap-s2 text-caption text-secondary">
                            <LockIcon aria-hidden className="size-icon shrink-0" />
                            {strings.managedByOrganization}
                        </p>
                    )}
                    {shown && <Problem id={problemId}>{shown}</Problem>}
                </div>
                <Footer>
                    <button
                        ref={managed ? proceed : undefined}
                        type="submit"
                        tabIndex={0}
                        disabled={busy || address.trim() === ''}
                        aria-busy={busy}
                        className={primary}
                    >
                        {managed ? strings.signIn : strings.continue}
                    </button>
                </Footer>
            </form>
        </Step>
    );
}

/** A sign-in that ended without the person signing out: the reason, and one step to repeat it. */
function Ended({ view, onChoose }: Readonly<{ view: Idle; onChoose: (providers: ProviderChoice[]) => void }>) {
    const problemId = useId();
    const first = useFirstFocus<HTMLButtonElement>();
    const [error, setError] = useState<string | null>(null);

    const again = () => {
        setError(null);
        signInAgain().then(
            (providers) => providers.length > 0 && onChoose(providers),
            (error_) => setError(reason(error_)),
        );
    };

    // That the sign-in ended is what the window is about, so it reads as the hint; a refusal of the next attempt is a problem.
    const reasonText = view.problem ?? strings.signInEnded;
    const ended = (
        <p id={problemId} role="alert">
            {reasonText}
        </p>
    );

    return (
        <Step title={strings.signedOutTitle} hint={error ? null : ended}>
            <div className={stepBody}>
                {error && <Problem id={problemId}>{error}</Problem>}
                <Footer>
                    <button ref={first} type="button" tabIndex={0} aria-describedby={problemId} onClick={again} className={primary}>
                        {strings.signInAgain}
                    </button>
                </Footer>
            </div>
        </Step>
    );
}

/** The saved sign-in is kept while ILM cannot be reached; the banner tells where and why, and the person can sign out. */
export function UnreachableBanner({ view }: Readonly<{ view: Extract<SessionView, { state: 'unreachable' }> }>) {
    const problemId = useId();
    const [error, setError] = useState<string | null>(null);

    const leave = () => {
        setError(null);
        signOut().catch((error_) => setError(reason(error_)));
    };

    return (
        <section aria-label={strings.connection} className="flex items-center gap-s3 border-b border-separator bg-card px-s5 py-s3">
            <div className="flex min-w-0 flex-1 flex-col gap-s1">
                <p className="flex items-center gap-s2 text-body text-primary">
                    <ProblemIcon aria-hidden className="size-icon shrink-0 text-bad" />
                    <span className="font-semibold">{strings.cannotReachIlm}</span>
                </p>
                <p className="text-caption text-secondary">{view.address}</p>
                <p id={problemId} role={error ? 'alert' : undefined} className={`text-caption ${error ? 'text-bad' : 'text-secondary'}`}>
                    {error ?? view.problem}
                </p>
            </div>
            <button
                type="button"
                tabIndex={0}
                aria-describedby={problemId}
                onClick={leave}
                className="h-control shrink-0 rounded-control border border-button-edge bg-button px-s3 text-body text-primary"
            >
                {strings.signOut}
            </button>
        </section>
    );
}

function Choice({
    providers,
    problem,
    onCertificate,
    onBack,
}: Readonly<{ providers: ProviderChoice[]; problem: string | null; onCertificate: () => void; onBack: () => void }>) {
    const problemId = useId();
    const first = useFirstFocus<HTMLButtonElement>();
    const [error, setError] = useState<string | null>(null);
    const shown = error ?? problem;

    return (
        <Step title={strings.chooseTitle} hint={strings.chooseHint}>
            <div className={stepBody}>
                <div className="flex flex-col gap-[calc(var(--spacing-s1)+var(--spacing-s0))]">
                    {providers.map((provider, index) => (
                        <button
                            key={provider.id}
                            ref={index === 0 ? first : undefined}
                            type="button"
                            tabIndex={0}
                            aria-describedby={shown ? problemId : undefined}
                            onClick={() =>
                                provider.id === certificateId
                                    ? onCertificate()
                                    : signIn(provider.id).catch((error_) => setError(reason(error_)))
                            }
                            className={`${choiceRow} items-center gap-s3 text-left hover:bg-row-hover`}
                        >
                            <IconTile icon={provider.id === certificateId ? CertificateIcon : SignInKeyIcon} tone="accent" size="small" />
                            <span className="min-w-0 flex-1 break-words font-semibold text-primary">{provider.name}</span>
                            <NextIcon aria-hidden className="size-icon shrink-0 text-tertiary" />
                        </button>
                    ))}
                </div>
                {shown && <Problem id={problemId}>{shown}</Problem>}
                <Footer>
                    <button type="button" tabIndex={0} onClick={onBack} className={secondary}>
                        {strings.back}
                    </button>
                </Footer>
            </div>
        </Step>
    );
}

const choiceRow =
    'flex w-full rounded-control border border-separator bg-card px-s3 py-[calc(var(--spacing-s1)+var(--spacing-s0))] text-body in-data-[os=macos]:py-s2';

const radio =
    'size-icon shrink-0 appearance-none rounded-pill border border-secondary checked:border-accent checked:bg-accent checked:shadow-[inset_0_0_0_var(--spacing-s1)_var(--color-field)]';

function CertificateRow({ choice, checked, onSelect }: Readonly<{ choice: CertificateChoice; checked: boolean; onSelect: () => void }>) {
    return (
        <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-s3 rounded-control border border-separator bg-card px-s3 py-s1 has-checked:border-accent has-checked:bg-accent-tint">
            <input type="radio" name="certificate" tabIndex={0} checked={checked} onChange={onSelect} className={`${radio} row-span-2`} />
            <span className="truncate text-body font-semibold text-primary">{choice.subject}</span>
            <span className="truncate text-caption text-secondary">
                {choice.issuer} · {strings.certificateExpires(choice.notAfter)}
            </span>
        </label>
    );
}

/**
 * Choose certificate. One candidate signs in without asking, but only on the first visit: after an attempt that failed
 * the list shows again, with the reason, so that the person can retry or go back.
 */
function Certificates({ problem, automatic, onBack }: Readonly<{ problem: string | null; automatic: boolean; onBack: () => void }>) {
    const problemId = useId();
    const [choices, setChoices] = useState<CertificateChoice[] | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const shown = error ?? problem;

    const signInWith = (fingerprint: string) => {
        setError(null);
        signInWithCertificate(fingerprint).catch((error_) => setError(reason(error_)));
    };

    useEffect(() => {
        let current = true;
        certificates().then(
            (found) => {
                if (!current) {
                    return;
                }
                setChoices(found);
                setSelected(
                    (found.find((choice) => choice.ilmSignIn) ?? found.find((choice) => choice.remembered) ?? found[0])?.fingerprint ??
                        null,
                );
                if (automatic && found.length === 1 && found[0]) {
                    signInWithCertificate(found[0].fingerprint).catch((error_) => setError(reason(error_)));
                }
            },
            (error_) => current && setError(reason(error_)),
        );
        return () => {
            current = false;
        };
    }, [automatic]);

    return (
        <Step title={strings.certificateTitle} hint={strings.certificateHint}>
            <div className={stepBody}>
                {choices?.length === 0 && <Problem id={`${problemId}-none`}>{strings.noCertificate}</Problem>}
                {choices && choices.length > 0 && (
                    <div
                        role="radiogroup"
                        aria-label={strings.certificateGroup}
                        aria-describedby={shown ? problemId : undefined}
                        className="flex flex-col gap-[calc(var(--spacing-s1)+var(--spacing-s0))]"
                    >
                        {choices.map((choice) => (
                            <CertificateRow
                                key={choice.fingerprint}
                                choice={choice}
                                checked={choice.fingerprint === selected}
                                onSelect={() => setSelected(choice.fingerprint)}
                            />
                        ))}
                    </div>
                )}
                {shown && <Problem id={problemId}>{shown}</Problem>}
                <Footer>
                    <button
                        type="button"
                        tabIndex={0}
                        disabled={selected === null}
                        onClick={() => selected && signInWith(selected)}
                        className={primary}
                    >
                        {strings.signIn}
                    </button>
                    <button type="button" tabIndex={0} onClick={onBack} className={secondary}>
                        {strings.back}
                    </button>
                </Footer>
            </div>
        </Step>
    );
}

function WaitingForCertificate() {
    const first = useFirstFocus<HTMLButtonElement>();
    return (
        <Step title={strings.certificateWaitingTitle} hint={strings.certificateWaitingHint}>
            <div className={stepBody}>
                <output className="flex items-center gap-s2 text-body text-secondary">
                    <BusyIcon aria-hidden className="size-icon text-accent motion-safe:animate-spin" />
                    {strings.certificateWaitingStatus}
                </output>
                <Footer>
                    <button
                        ref={first}
                        type="button"
                        tabIndex={0}
                        onClick={() => cancelSignIn().catch(() => undefined)}
                        className={secondary}
                    >
                        {strings.cancel}
                    </button>
                </Footer>
            </div>
        </Step>
    );
}

function Waiting({ view }: Readonly<{ view: Waiting }>) {
    const first = useFirstFocus<HTMLButtonElement>();
    if (view.method === 'certificate') {
        return <WaitingForCertificate />;
    }
    return (
        <Step title={strings.waitingTitle} hint={<output className="block">{strings.waitingHint(view.provider)}</output>}>
            <div className={stepBody}>
                <button
                    ref={first}
                    type="button"
                    tabIndex={0}
                    onClick={() => reopenBrowser().catch(() => undefined)}
                    className={`${secondary} self-start`}
                >
                    {strings.openBrowserAgain}
                </button>
                <Footer>
                    <button type="button" tabIndex={0} onClick={() => cancelSignIn().catch(() => undefined)} className={secondary}>
                        {strings.cancel}
                    </button>
                </Footer>
            </div>
        </Step>
    );
}

export function SignIn({ view }: Readonly<{ view: Idle | Waiting }>) {
    const [providers, setProviders] = useState<ProviderChoice[] | null>(null);
    const [picking, setPicking] = useState(false);
    // Only a problem from an attempt made from the choice belongs to it.
    const [tried, setTried] = useState(false);
    useEffect(() => {
        if (view.state === 'signingIn') {
            setTried(true);
        }
    }, [view.state]);

    useEffect(() => {
        // The tray can start a sign-in again, which hands the providers to this window.
        const listening = onSignInChoices(setProviders).catch(() => () => undefined);
        return () => {
            void listening.then((stop) => stop());
        };
    }, []);

    if (view.state === 'signingIn') {
        return <Waiting view={view} />;
    }
    const back = () => {
        setProviders(null);
        setPicking(false);
        setTried(false);
    };
    if (!providers) {
        return view.again ? <Ended view={view} onChoose={setProviders} /> : <Address view={view} onChoose={setProviders} />;
    }
    const onlyCertificate = providers.length === 1 && providers[0]?.id === certificateId;
    if (picking || onlyCertificate) {
        return (
            <Certificates
                problem={tried ? view.problem : null}
                automatic={!tried}
                onBack={onlyCertificate ? back : () => setPicking(false)}
            />
        );
    }
    return <Choice providers={providers} problem={tried ? view.problem : null} onCertificate={() => setPicking(true)} onBack={back} />;
}
