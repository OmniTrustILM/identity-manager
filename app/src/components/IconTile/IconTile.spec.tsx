import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ManagedIcon } from '../../design-system/icons';
import { IconTile } from './IconTile';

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
    ['accent', 'bg-accent-tint', 'text-accent'],
    ['fine', 'bg-fine-tint', 'text-fine'],
    ['attention', 'bg-attention-tint', 'text-attention-text'],
    ['wait', 'bg-wait-tint', 'text-wait'],
    ['bad', 'bg-bad-tint', 'text-bad'],
] as const;

test.each(looks)(
    'the %s tile has the %s tint and the %s icon colour, and is hidden from assistive technology',
    async (tone, tint, colour) => {
        await act(async () => root.render(<IconTile icon={ManagedIcon} tone={tone} />));

        const tile = container.firstElementChild as HTMLElement;
        expect(tile.classList).toContain(tint);
        expect(tile.classList).toContain(colour);
        expect(tile.getAttribute('aria-hidden')).toBe('true');
        expect(tile.classList).toContain('size-tile');
        expect(tile.querySelector('svg')?.classList).toContain('size-tile-icon');
    },
);

test('the large tile uses the large sizes and radius', async () => {
    await act(async () => root.render(<IconTile icon={ManagedIcon} tone="fine" size="large" />));

    const tile = container.firstElementChild as HTMLElement;
    expect(tile.classList).toContain('size-tile-large');
    expect(tile.classList).toContain('rounded-tile-large');
    expect(tile.querySelector('svg')?.classList).toContain('size-tile-icon-large');
});

test('the small tile is a control-sized square with the small icon', async () => {
    await act(async () => root.render(<IconTile icon={ManagedIcon} tone="bad" size="small" />));

    const tile = container.firstElementChild as HTMLElement;
    expect(tile.dataset.size).toBe('small');
    expect(tile.classList).toContain('size-control');
    expect(tile.classList).toContain('rounded-control');
    expect(tile.querySelector('svg')?.classList).toContain('size-icon-small');
});
