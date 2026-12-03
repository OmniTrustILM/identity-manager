import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { SectionHeading } from './SectionHeading';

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

test('the heading is a level 2 heading by default and has no caption', async () => {
    await act(async () => root.render(<SectionHeading title="Certificate" />));

    expect(container.querySelector('h2')?.textContent).toBe('Certificate');
    expect(container.querySelector('p')).toBeNull();
});

test('level 3 makes an h3 and the caption is shown under it', async () => {
    await act(async () => root.render(<SectionHeading title="Certificate" caption="Where it is kept" level={3} />));

    expect(container.querySelector('h2')).toBeNull();
    expect(container.querySelector('h3')?.textContent).toBe('Certificate');
    expect(container.querySelector('p')?.textContent).toBe('Where it is kept');
});

test('the heading can carry an id for a section to be named by it', async () => {
    await act(async () => root.render(<SectionHeading title="Certificate" level={3} id="heading" />));

    expect(container.querySelector('h3')?.id).toBe('heading');
});
