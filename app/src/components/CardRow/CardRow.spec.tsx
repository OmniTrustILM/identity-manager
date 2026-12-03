import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ManagedIcon } from '../../design-system/icons';
import { CardRow, CardRowBody, cardRowClass } from './CardRow';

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

const longName = 'a-certificate-name-that-is-much-too-long-to-fit-on-one-line-of-the-list';
const longDetail = 'Client authentication, signing and encryption on a hardware token in the Keychain';

test('a long name and detail are truncated and keep their full text in the title', async () => {
    await act(async () => root.render(<CardRow icon={ManagedIcon} tone="accent" name={longName} detail={longDetail} />));

    const name = container.querySelector(`[title="${longName}"]`);
    const detail = container.querySelector(`[title="${longDetail}"]`);
    expect(name?.classList).toContain('truncate');
    expect(name?.textContent).toBe(longName);
    expect(detail?.classList).toContain('truncate');
});

test('the detail, extra name content and trailing content are optional', async () => {
    await act(async () => root.render(<CardRow icon={ManagedIcon} tone="fine" name="Alex" />));
    expect(container.querySelectorAll('[title]')).toHaveLength(1);

    await act(async () =>
        root.render(
            <CardRow icon={ManagedIcon} tone="fine" name="Alex" detail="Keychain" nameExtra={<i>extra</i>} trailing={<b>Valid</b>} />,
        ),
    );
    expect(container.querySelector('i')?.textContent).toBe('extra');
    expect(container.querySelector('b')?.textContent).toBe('Valid');
    expect(container.querySelectorAll('[title]')).toHaveLength(2);
});

test('without onSelect the row is a plain element, not a button', async () => {
    await act(async () => root.render(<CardRow icon={ManagedIcon} tone="fine" name="Alex" />));

    expect(container.querySelector('button')).toBeNull();
    expect(container.firstElementChild?.tagName).toBe('DIV');
});

test('with onSelect the row is a button that selects on click', async () => {
    const onSelect = vi.fn();
    await act(async () => root.render(<CardRow icon={ManagedIcon} tone="fine" name="Alex" onSelect={onSelect} />));

    const button = container.querySelector('button') as HTMLButtonElement;
    expect(button.type).toBe('button');
    await act(async () => button.click());
    expect(onSelect).toHaveBeenCalledTimes(1);
});

test('a selected row is marked current, has the current background and no separator', async () => {
    await act(async () => root.render(<CardRow icon={ManagedIcon} tone="fine" name="Alex" selected onSelect={() => undefined} />));

    const row = container.querySelector('button') as HTMLElement;
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(row.classList).toContain('bg-row-current');
    expect(container.querySelector('.border-b')).toBeNull();

    await act(async () => root.render(<CardRow icon={ManagedIcon} tone="fine" name="Alex" onSelect={() => undefined} />));
    const idle = container.querySelector('button') as HTMLElement;
    expect(idle.hasAttribute('aria-current')).toBe(false);
    expect(idle.classList).toContain('hover:bg-row-hover');
    expect(container.querySelector('.border-b')).not.toBeNull();
});

test('the body alone has the tile, texts and trailing content for an element of the caller, which stack in a narrow container', async () => {
    await act(async () =>
        root.render(
            <div className={cardRowClass(false)} role="option" aria-selected="false" tabIndex={0}>
                <CardRowBody icon={ManagedIcon} tone="fine" name="Alex" detail="Keychain" trailing={<b>Valid</b>} />
            </div>,
        ),
    );

    const option = container.querySelector('[role="option"]') as HTMLElement;
    expect(option.classList).toContain('hover:bg-row-hover');
    expect(option.querySelector('[data-size="row"]')).not.toBeNull();
    expect(option.querySelector('b')?.parentElement?.classList).toContain('@max-sm:items-start');
    expect(cardRowClass(true)).toContain('bg-row-current');
});

test('the detail takes the given tone and the status sits under it', async () => {
    await act(async () =>
        root.render(
            <CardRow icon={ManagedIcon} tone="bad" name="Alex" detail="Revoked" detailTone="text-bad" status={<output>Waiting</output>} />,
        ),
    );

    const detail = container.querySelector('[title="Revoked"]');
    expect(detail?.classList).toContain('text-bad');
    expect(detail?.classList).not.toContain('text-secondary');
    expect(detail?.nextElementSibling?.tagName).toBe('OUTPUT');

    await act(async () => root.render(<CardRow icon={ManagedIcon} tone="bad" name="Alex" detail="Revoked" />));
    expect(container.querySelector('[title="Revoked"]')?.classList).toContain('text-secondary');
    expect(container.querySelector('output')).toBeNull();
});
