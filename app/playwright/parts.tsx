import { useState } from 'react';
import { CardRow } from '../src/components/CardRow/CardRow';
import { DetailHeader } from '../src/components/DetailHeader/DetailHeader';
import { FactRow } from '../src/components/FactRow/FactRow';
import { IconTile } from '../src/components/IconTile/IconTile';
import { SectionHeading } from '../src/components/SectionHeading/SectionHeading';
import { StatusDot } from '../src/components/StatusDot/StatusDot';
import { StatusPill } from '../src/components/StatusPill/StatusPill';
import { tones } from '../src/components/tone';
import { ManagedIcon } from '../src/design-system/icons';
import { issuer, longName, longTitle, unbroken } from './samples';

export function IconTileStory() {
    return (
        <div className="flex items-center gap-s3 p-s4">
            {tones.map((tone) => (
                <IconTile key={tone} icon={ManagedIcon} tone={tone} />
            ))}
            {tones.map((tone) => (
                <IconTile key={`large-${tone}`} icon={ManagedIcon} tone={tone} size="large" />
            ))}
            {tones.map((tone) => (
                <IconTile key={`small-${tone}`} icon={ManagedIcon} tone={tone} size="small" />
            ))}
        </div>
    );
}

export function StatusDotStory() {
    return (
        <div className="flex items-center gap-s2 p-s4">
            {tones.map((tone) => (
                <StatusDot key={tone} tone={tone} />
            ))}
        </div>
    );
}

export function StatusPillStory() {
    return (
        <div className="flex items-center gap-s2 p-s4">
            {tones.map((tone) => (
                <StatusPill key={tone} tone={tone}>
                    Expires in 12 days
                </StatusPill>
            ))}
        </div>
    );
}

export function CardRowStory() {
    const [current, setCurrent] = useState('second');
    const trailing = <span>Expires in 730 days</span>;
    return (
        <div className="flex flex-col p-s4" style={{ width: 420 }}>
            <CardRow
                icon={ManagedIcon}
                tone="accent"
                name="im-contractor-rr-sw"
                detail="Client authentication · Keychain"
                trailing={trailing}
            />
            <CardRow
                icon={ManagedIcon}
                tone="fine"
                name="im-contractor-rr-sw"
                detail="Client authentication · Keychain"
                trailing={trailing}
                selected={current === 'second'}
                onSelect={() => setCurrent('second')}
            />
            <CardRow
                icon={ManagedIcon}
                tone="bad"
                name={longName}
                detail="A very long detail line that has to be cut off as well"
                nameExtra={<StatusDot tone="wait" />}
                trailing={trailing}
                selected={current === 'long'}
                onSelect={() => setCurrent('long')}
            />
        </div>
    );
}

export function FactRowStory() {
    return (
        <dl className="p-s4" style={{ width: 420 }}>
            <FactRow label="Issuer">{issuer}</FactRow>
            <FactRow label="Fingerprint">{unbroken}</FactRow>
        </dl>
    );
}

export function SectionHeadingStory() {
    return (
        <div className="flex flex-col gap-s4 p-s4">
            <SectionHeading title="Certificate" />
            <SectionHeading title="Where it is kept" caption="Stored on this computer" level={3} />
        </div>
    );
}

export function DetailHeaderStory() {
    return (
        <div className="flex flex-col gap-s5 p-s4" style={{ width: 420 }}>
            <DetailHeader
                icon={ManagedIcon}
                tone="accent"
                title="im-contractor-rr-sw"
                subtitle="Client authentication · Keychain"
                pills={
                    <>
                        <StatusPill tone="fine">Expires in 730 days</StatusPill>
                        <StatusPill tone="accent">Managed by ILM</StatusPill>
                    </>
                }
            />
            <DetailHeader icon={ManagedIcon} tone="bad" title={longTitle} />
        </div>
    );
}
