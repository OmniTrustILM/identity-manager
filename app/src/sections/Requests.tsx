import { useEffect, useState } from 'react';
import { useAppInfo } from '../app-info';
import { type AskedProfile, type InventoryView, type MyRequestView, type PreparedView, type RaProfileChoice, stopWaiting } from '../bridge';
import { ConfirmDialog } from '../components/ConfirmDialog/ConfirmDialog';
import { attentionLook } from '../attention';
import { EndedIcon, LockIcon, PreparedIcon } from '../design-system/icons';
import { refusal } from '../followed';
import { strings } from '../strings';
import { useInventory } from '../useInventory';
import { Approvals } from './Approvals';
import { Group, GroupRow, primaryButton, secondaryButton } from './Group';
import { joinFacts } from './certificateParts';
import { Request } from './Request';

const day = 24 * 60 * 60 * 1000;

/** Whether the section has something to show: a request waiting for the person's approval, a certificate prepared in advance, a profile the organization asks for or a request of the person. */
export const hasRequests = (inventory: InventoryView | null) =>
    inventory !== null &&
    (inventory.approvals.length > 0 || inventory.prepared.length > 0 || inventory.asked.length > 0 || inventory.requests.length > 0);

type Standing = { kind: 'ready'; days: number | null } | { kind: 'ended' } | { kind: 'locked' };

/** Whether a prepared certificate can still be issued by the person, and how long it can. */
export function standing(prepared: PreparedView, now: number): Standing {
    const registration = prepared.registration;
    if (registration?.state === 'locked') {
        return { kind: 'locked' };
    }
    if (registration?.state === 'expired') {
        return { kind: 'ended' };
    }
    const expiresAt = registration?.expiresAt ?? null;
    if (expiresAt === null) {
        return { kind: 'ready', days: null };
    }
    if (expiresAt <= now) {
        return { kind: 'ended' };
    }
    return {
        kind: 'ready',
        days: Math.max(Math.ceil((expiresAt - now) / day), 1),
    };
}

function PreparedRow({ prepared, now, onIssue }: Readonly<{ prepared: PreparedView; now: number; onIssue: () => void }>) {
    const state = standing(prepared, now);
    const profile = prepared.raProfile.name;
    if (state.kind === 'ready') {
        return (
            <GroupRow
                icon={PreparedIcon}
                tone="accent"
                name={prepared.name}
                detail={profile}
                meta={state.days === null ? undefined : strings.issueWithin(state.days)}
                buttons={
                    <button type="button" aria-label={strings.issueNamed(prepared.name)} onClick={onIssue} className={primaryButton}>
                        {strings.issue}
                    </button>
                }
            />
        );
    }
    const locked = state.kind === 'locked';
    return (
        <GroupRow
            icon={locked ? LockIcon : EndedIcon}
            tone="bad"
            name={prepared.name}
            detail={joinFacts(profile, strings.askAdministrator)}
            meta={locked ? strings.lockedAfterAttempts : strings.issueWindowEnded}
            metaTone="text-bad"
        />
    );
}

function AskedRow({ profile, onRequest }: Readonly<{ profile: AskedProfile; onRequest: () => void }>) {
    const { Icon, tone } = attentionLook({
        kind: 'asked',
        uuid: profile.uuid,
        name: profile.name,
    });
    return (
        <GroupRow
            icon={Icon}
            tone={tone}
            name={profile.name}
            detail={strings.askedHint}
            buttons={
                <button type="button" aria-label={strings.requestNamed(profile.name)} onClick={onRequest} className={primaryButton}>
                    {strings.requestEllipsis}
                </button>
            }
        />
    );
}

function RequestRow({ request, onStop }: Readonly<{ request: MyRequestView; onStop: () => void }>) {
    const { Icon, tone } = attentionLook({
        kind: 'waiting',
        label: request.label,
        state: request.state,
    });
    return (
        <GroupRow
            icon={Icon}
            tone={tone}
            name={request.label}
            detail={strings.requestedAt(request.since)}
            meta={request.state === 'pendingApproval' ? strings.waitingForApproval : strings.beingIssued}
            buttons={
                <button type="button" aria-label={strings.stopWaitingNamed(request.label)} onClick={onStop} className={secondaryButton}>
                    {strings.stopWaitingEllipsis}
                </button>
            }
        />
    );
}

const requestKey = (request: MyRequestView) => `${request.uuid ?? request.label}-${request.since}`;

/** Asks before the app stops waiting for `request`, and says why when it could not. */
function StopDialog({ request, macos, onClose }: Readonly<{ request: MyRequestView; macos: boolean; onClose: () => void }>) {
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const stop = () => {
        setBusy(true);
        setProblem(null);
        stopWaiting(request.uuid, request.since).then(onClose, (error) => {
            setBusy(false);
            setProblem(refusal(error, strings.stopWaitingFailed));
        });
    };
    return (
        <ConfirmDialog
            title={strings.stopWaitingTitle(request.label)}
            confirmLabel={strings.stopWaiting}
            cancelLabel={strings.keepWaiting}
            destructive
            busy={busy}
            macos={macos}
            onConfirm={stop}
            onCancel={onClose}
            extra={
                problem !== null && (
                    <p role="alert" className="text-caption text-bad">
                        {problem}
                    </p>
                )
            }
        >
            {strings.stopWaitingText}
        </ConfirmDialog>
    );
}

/** The choice the wizard needs for an asked profile: it names it, and the wizard shows no more than the name for one profile. */
const choiceOf = ({ uuid, name }: AskedProfile): RaProfileChoice => ({
    uuid,
    name,
    description: null,
    authority: null,
    authority_uuid: null,
});

/** The certificates prepared for the person to issue, and the requests of the person that ILM has not finished. */
export function Requests() {
    const { platform } = useAppInfo();
    const { inventory } = useInventory();
    const [issuing, setIssuing] = useState<PreparedView | null>(null);
    const [requesting, setRequesting] = useState<AskedProfile | null>(null);
    const [stoppingKey, setStoppingKey] = useState<string | null>(null);
    const approvals = inventory?.approvals ?? [];
    const prepared = inventory?.prepared ?? [];
    const asked = inventory?.asked ?? [];
    const requests = inventory?.requests ?? [];
    // A request that left the list, ended or stopped elsewhere, is not asked about any more.
    const stopping = requests.find((request) => requestKey(request) === stoppingKey) ?? null;
    useEffect(() => {
        if (stopping === null) {
            setStoppingKey(null);
        }
    }, [stopping]);
    const now = Date.now();
    const ready = prepared.filter((candidate) => standing(candidate, now).kind === 'ready').length;
    const summary = strings.requestsSummary(asked.length, approvals.length, ready, requests.length);

    return (
        <div className="@container flex flex-col gap-s4">
            <header className="flex flex-col gap-s1">
                <h1 className="text-large-title font-semibold text-primary">{strings.requests}</h1>
                {summary !== '' && <p className="text-body text-secondary">{summary}</p>}
            </header>
            <Approvals approvals={approvals} macos={platform === 'macos'} />
            {asked.length > 0 && (
                <Group title={strings.askedByOrganization}>
                    {asked.map((profile) => (
                        <AskedRow key={profile.uuid} profile={profile} onRequest={() => setRequesting(profile)} />
                    ))}
                </Group>
            )}
            {prepared.length > 0 && (
                <Group title={strings.readyToIssue}>
                    {prepared.map((candidate) => (
                        <PreparedRow key={candidate.uuid} prepared={candidate} now={now} onIssue={() => setIssuing(candidate)} />
                    ))}
                </Group>
            )}
            {requests.length > 0 && (
                <Group title={strings.myRequests}>
                    {requests.map((request) => (
                        <RequestRow key={requestKey(request)} request={request} onStop={() => setStoppingKey(requestKey(request))} />
                    ))}
                </Group>
            )}
            {inventory && !hasRequests(inventory) && (
                <div className="flex flex-col items-center gap-s1 py-s5 text-center">
                    <h2 className="text-title font-semibold text-primary">{strings.nothingToIssue}</h2>
                    <p className="text-body text-secondary">{strings.nothingToIssueHint}</p>
                </div>
            )}
            {stopping && <StopDialog request={stopping} macos={platform === 'macos'} onClose={() => setStoppingKey(null)} />}
            {requesting && <Request profiles={[choiceOf(requesting)]} asked platform={platform} onClose={() => setRequesting(null)} />}
            {issuing && <Request prepared={issuing} platform={platform} onClose={() => setIssuing(null)} />}
        </div>
    );
}
