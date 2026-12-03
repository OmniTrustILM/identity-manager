import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { FactRow } from './FactRow';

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

test('the label is the term and the value is the description, and the value can be selected and wrapped', async () => {
    await act(async () =>
        root.render(
            <dl>
                <FactRow label="Issuer">CN=DemoClientSubCA</FactRow>
            </dl>,
        ),
    );

    const term = container.querySelector('dt') as HTMLElement;
    const description = container.querySelector('dd') as HTMLElement;
    expect(term.textContent).toBe('Issuer');
    expect(term.classList).toContain('w-label-column');
    expect(term.classList).toContain('@max-xs:w-label-column-compact');
    expect(description.textContent).toBe('CN=DemoClientSubCA');
    expect(description.classList).toContain('select-text');
    expect(description.classList).toContain('break-words');
});
