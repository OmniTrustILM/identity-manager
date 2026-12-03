import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { StatusPill } from './StatusPill';

let container: HTMLElement;
let root: Root;

beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

const looks = [
    ['accent', 'bg-accent-tint', 'text-pill-accent'],
    ['fine', 'bg-fine-tint', 'text-pill-fine'],
    ['attention', 'bg-attention-tint', 'text-pill-attention'],
    ['wait', 'bg-wait-tint', 'text-pill-wait'],
    ['bad', 'bg-bad-tint', 'text-pill-bad'],
] as const;

test.each(looks)('the %s pill has the %s tint and the %s label colour', async (tone, tint, colour) => {
    await act(async () => root.render(<StatusPill tone={tone}>Valid</StatusPill>));

    const pill = container.firstElementChild as HTMLElement;
    expect(pill.textContent).toBe('Valid');
    expect(pill.classList).toContain(tint);
    expect(pill.classList).toContain(colour);
    expect(pill.classList).toContain('whitespace-nowrap');
});
