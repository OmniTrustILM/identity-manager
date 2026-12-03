import { dotColour, type Tone } from '../tone';

export function StatusDot({ tone }: Readonly<{ tone: Tone }>) {
    return <span aria-hidden className={`inline-block size-dot shrink-0 rounded-pill ${dotColour[tone]}`} />;
}
