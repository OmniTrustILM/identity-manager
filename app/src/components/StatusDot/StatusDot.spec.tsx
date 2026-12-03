import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { StatusDot } from './StatusDot';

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

const fills = [
    ['accent', 'bg-accent'],
    ['fine', 'bg-fine'],
    ['attention', 'bg-attention-text'],
    ['wait', 'bg-wait'],
    ['bad', 'bg-bad'],
] as const;

test.each(fills)('the %s dot is filled with %s and hidden from assistive technology', async (tone, fill) => {
    await act(async () => root.render(<StatusDot tone={tone} />));

    const dot = container.firstElementChild as HTMLElement;
    expect(dot.classList).toContain(fill);
    expect(dot.classList).toContain('size-dot');
    expect(dot.classList).toContain('rounded-pill');
    expect(dot.getAttribute('aria-hidden')).toBe('true');
});
