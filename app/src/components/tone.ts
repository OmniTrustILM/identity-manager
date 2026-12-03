export type Tone = 'accent' | 'fine' | 'attention' | 'wait' | 'bad';

export const tones: Tone[] = ['accent', 'fine', 'attention', 'wait', 'bad'];

export const tint: Record<Tone, string> = {
    accent: 'bg-accent-tint',
    fine: 'bg-fine-tint',
    attention: 'bg-attention-tint',
    wait: 'bg-wait-tint',
    bad: 'bg-bad-tint',
};

export const iconColour: Record<Tone, string> = {
    accent: 'text-accent',
    fine: 'text-fine',
    attention: 'text-attention-text',
    wait: 'text-wait',
    bad: 'text-bad',
};

export const dotColour: Record<Tone, string> = {
    accent: 'bg-accent',
    fine: 'bg-fine',
    attention: 'bg-attention-text',
    wait: 'bg-wait',
    bad: 'bg-bad',
};

export const pillColour: Record<Tone, string> = {
    accent: 'text-pill-accent',
    fine: 'text-pill-fine',
    attention: 'text-pill-attention',
    wait: 'text-pill-wait',
    bad: 'text-pill-bad',
};
