import type { ReactNode } from 'react';
import type { Icon } from '../../design-system/icons';
import { IconTile } from '../IconTile/IconTile';
import type { Tone } from '../tone';

interface DetailHeaderProps {
    icon: Icon;
    tone: Tone;
    title: string;
    /** Lets a section name itself by the title. */
    titleId?: string;
    subtitle?: string;
    /** StatusPills shown under the subtitle. */
    pills?: ReactNode;
}

export function DetailHeader({ icon, tone, title, titleId, subtitle, pills }: Readonly<DetailHeaderProps>) {
    return (
        <div className="flex items-start gap-s4">
            <IconTile icon={icon} tone={tone} size="large" />
            <div className="flex min-w-0 flex-1 flex-col">
                <h2 id={titleId} className="break-words text-title2 font-semibold text-primary">
                    {title}
                </h2>
                {subtitle && <p className="break-words text-body text-secondary">{subtitle}</p>}
                {pills && <div className="flex flex-wrap gap-s1 pt-s1">{pills}</div>}
            </div>
        </div>
    );
}
