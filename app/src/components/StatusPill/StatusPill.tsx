import type { ReactNode } from 'react';
import { pillColour, type Tone, tint } from '../tone';

interface StatusPillProps {
    tone: Tone;
    children: ReactNode;
}

export function StatusPill({ tone, children }: Readonly<StatusPillProps>) {
    return (
        <span
            className={`inline-block max-w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-pill px-s2 py-s0 text-caption font-semibold ${tint[tone]} ${pillColour[tone]}`}
        >
            {children}
        </span>
    );
}
