import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ManagedIcon } from '../../design-system/icons';
import { StatusPill } from '../StatusPill/StatusPill';
import { DetailHeader } from './DetailHeader';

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

test('the title is a level 2 heading beside a large tile, and the subtitle and pills are left out when not given', async () => {
    await act(async () => root.render(<DetailHeader icon={ManagedIcon} tone="accent" title="im-contractor" />));

    expect(container.querySelector('h2')?.textContent).toBe('im-contractor');
    expect(container.querySelector('[data-size="large"]')).not.toBeNull();
    expect(container.querySelector('p')).toBeNull();
    expect(container.querySelector('.flex-wrap')).toBeNull();
});

test('the subtitle and the pills are shown under the title', async () => {
    await act(async () =>
        root.render(
            <DetailHeader
                icon={ManagedIcon}
                tone="accent"
                title="im-contractor"
                subtitle="Keychain"
                pills={<StatusPill tone="fine">Valid</StatusPill>}
            />,
        ),
    );

    expect(container.querySelector('p')?.textContent).toBe('Keychain');
    expect(container.querySelector('.flex-wrap')?.textContent).toBe('Valid');
});

test('the title can name the section it heads', async () => {
    await act(async () => root.render(<DetailHeader icon={ManagedIcon} tone="accent" title="im-contractor" titleId="heading" />));

    expect(container.querySelector('h2')?.id).toBe('heading');
});
