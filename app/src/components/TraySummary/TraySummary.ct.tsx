import { expect, test } from '@playwright/experimental-ct-react';
import { type Renewing, TraySummaryStory } from '../../../playwright/stories';
import type { Locator, Page } from '@playwright/test';
import { dress, looks, shoot } from '../../../playwright/design';
import { keyboardReady } from '../../../playwright/focus';
import { attentionItems, summary } from '../../../playwright/ilm';
import type { AttentionItemView, Platform, SessionView, SummaryView } from '../../bridge';

type Scheme = 'light' | 'dark';

const day = 24 * 60 * 60 * 1000;

const controls: Record<Platform, string> = { macos: '28px', windows: '32px', linux: '34px' };
const surfaces: Record<Platform, Record<Scheme, string>> = {
    macos: { light: 'rgba(0, 0, 0, 0)', dark: 'rgba(0, 0, 0, 0)' },
    windows: { light: 'rgb(251, 251, 251)', dark: 'rgb(39, 39, 39)' },
    linux: { light: 'rgb(250, 250, 251)', dark: 'rgb(34, 34, 38)' },
};

type Story = {
    session?: SessionView;
    summary?: SummaryView | null;
    seen?: (command: string, args?: unknown) => void;
    renewing?: Renewing;
};

async function open(
    page: Page,
    mount: (component: React.ReactElement) => Promise<Locator>,
    os: Platform,
    scheme: Scheme,
    story: Story = {},
) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate((system) => {
        document.documentElement.dataset.os = system;
    }, os);
    return mount(<TraySummaryStory platform={os} {...story} />);
}

for (const os of ['macos', 'windows', 'linux'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} the summary has the tray width, its surface and the control height`, async ({ mount, page }) => {
            const summary = await open(page, mount, os, scheme);

            const measured = await summary.evaluate((element) => {
                const style = getComputedStyle(element);
                const control = document.querySelector('button');
                const probe = document.createElement('span');
                probe.style.fontFamily = 'var(--im-font-family)';
                document.body.append(probe);
                const tokenFont = getComputedStyle(probe).fontFamily;
                probe.remove();
                return {
                    width: element.getBoundingClientRect().width,
                    background: style.backgroundColor,
                    usesTokenFont: style.fontFamily === tokenFont,
                    height: control ? getComputedStyle(control).height : null,
                };
            });

            expect(measured).toEqual({ width: 340, background: surfaces[os][scheme], usesTokenFont: true, height: controls[os] });
        });
    }
}

test('the summary fills the window height, so nothing shows below it', async ({ mount, page }) => {
    await page.setViewportSize({ width: 340, height: 300 });
    const summary = await open(page, mount, 'windows', 'light');

    const [outer, header, button] = await Promise.all([
        summary.boundingBox(),
        page.getByRole('heading').boundingBox(),
        page.getByRole('button').boundingBox(),
    ]);

    expect(outer?.height).toBeGreaterThan((header?.height ?? 0) + (button?.height ?? 0));
    expect(outer?.height).toBe(300);
});

test('the open button is reachable by role and name and has focus when the summary shows', async ({ mount, page }) => {
    await open(page, mount, 'linux', 'light');

    await expect(page.getByRole('button', { name: 'Open Identity Manager' })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Identity Manager' })).toBeVisible();
    await expect(page.getByText('Version 0.1.0')).toBeVisible();
});

test('the focused button shows a focus ring', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light');

    const button = page.getByRole('button', { name: 'Open Identity Manager' });
    await expect(button).toBeFocused();

    await expect(button).not.toHaveCSS('outline-style', 'none');
});

const signedOut: SessionView = { state: 'signedOut', address: null, locked: false, problem: 'Your sign-in has ended.', again: true };
const lines: [string, SessionView, string][] = [
    [
        'signed in',
        {
            state: 'signedIn',
            address: 'https://develop-02.example.com',
            person: { name: 'Alex Morgan', username: 'alex.morgan' },
            allowedListings: [],
            certificate: null,
            unreachable: false,
        },
        'Signed in to develop-02.example.com as Alex Morgan',
    ],
    [
        'unreachable',
        { state: 'unreachable', address: 'https://develop-02.example.com', problem: 'timed out' },
        'Cannot reach develop-02.example.com',
    ],
    ['signed out', signedOut, 'Signed out'],
    ['locked', { state: 'locked' }, 'Identity Manager is locked'],
];

for (const [name, session, line] of lines) {
    test(`the summary says "${line}" when ${name}`, async ({ mount, page }) => {
        await open(page, mount, 'macos', 'light', { session });

        await expect(page.getByText(line)).toBeVisible();
    });
}

for (const os of ['macos', 'windows', 'linux'] as const) {
    test(`on ${os} the action sits above Open, which turns secondary, and has the focus`, async ({ mount, page }) => {
        await open(page, mount, os, 'light', { session: { state: 'locked' } });

        const unlock = page.getByRole('button', { name: 'Unlock' });
        const openApp = page.getByRole('button', { name: 'Open Identity Manager' });
        await expect(unlock).toBeFocused();
        const [above, below] = await Promise.all([unlock.boundingBox(), openApp.boundingBox()]);
        expect(above?.y).toBeLessThan(below?.y ?? 0);
        const background = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);
        expect(await background(unlock)).not.toBe(await background(openApp));
    });
}

test('the keyboard alone reaches Sign in again and Open in that order and presses Sign in again', async ({ mount, page }) => {
    const seen: string[] = [];
    await open(page, mount, 'windows', 'light', { session: signedOut, seen: (command) => seen.push(command) });
    await keyboardReady(page);

    await expect(page.getByRole('button', { name: 'Sign in again' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Open Identity Manager' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');

    await expect.poll(() => seen).toContain('sign_in_again');
});

test('the keyboard alone presses Unlock', async ({ mount, page }) => {
    const seen: string[] = [];
    await open(page, mount, 'linux', 'dark', { session: { state: 'locked' }, seen: (command) => seen.push(command) });
    await keyboardReady(page);

    await expect(page.getByRole('button', { name: 'Unlock' })).toBeFocused();
    await page.keyboard.press('Space');

    await expect.poll(() => seen).toContain('unlock');
});

const signedIn: SessionView = {
    state: 'signedIn',
    address: 'https://develop-02.example.com',
    person: { name: 'Alex Morgan', username: 'alex.morgan' },
    allowedListings: [],
    certificate: null,
    unreachable: false,
};
const items = [
    attentionItems.revoked,
    attentionItems.expired,
    attentionItems.expiring,
    attentionItems.later,
    { kind: 'notInIlm' as const, count: 3 },
];
const bad: Record<'macos' | 'windows', Record<Scheme, string>> = {
    macos: { light: 'rgb(200, 16, 28)', dark: 'rgb(255, 130, 121)' },
    windows: { light: 'rgb(189, 38, 25)', dark: 'rgb(255, 153, 164)' },
};

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} the counts, three items and the rest are shown in the colours of the tokens`, async ({
            mount,
            page,
        }) => {
            await open(page, mount, os, scheme, { session: signedIn, summary: summary(items) });

            const counts = page.getByRole('list', { name: 'Certificates by state' }).getByRole('listitem');
            await expect(counts).toHaveText(['3Valid', '2Expiring soon', '2Expired', '3Not in ILM']);
            await expect(page.locator('button[data-item]')).toHaveCount(3);
            await expect(page.getByText('+2 more')).toBeVisible();
            await expect(page.getByText(/^Last checked with ILM at /)).toBeVisible();
            await expect(page.getByText('Needs attention')).toBeVisible();

            const colours = await page.evaluate(() => {
                const colour = (text: string) => {
                    const found = [...document.querySelectorAll('button[data-item] span, p')].find((span) => span.textContent === text);
                    return found && getComputedStyle(found).color;
                };
                const probe = (className: string) => {
                    const element = document.createElement('span');
                    element.className = className;
                    document.body.append(element);
                    const value = getComputedStyle(element).color;
                    element.remove();
                    return value;
                };
                const first = document.querySelector('button[data-item]') as HTMLElement;
                return {
                    revoked: colour('Revoked in ILM'),
                    note: colour('Needs attention'),
                    secondary: probe('text-secondary'),
                    list: getComputedStyle(first.closest('ul') as HTMLElement).backgroundColor,
                    width: first.getBoundingClientRect().width,
                };
            });
            expect(colours.revoked).toBe(bad[os][scheme]);
            expect(colours.note).toBe(colours.secondary);
            expect(colours.list).not.toBe('rgba(0, 0, 0, 0)');
            expect(colours.width).toBeGreaterThan(280);
        });
    }
}

test('the items are buttons named by their certificate, and Open Identity Manager keeps the focus', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', { session: signedIn, summary: summary(items) });

    await expect(page.getByRole('button', { name: /^Build server Revoked in ILM$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^3 certificates are not in ILM$/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open Identity Manager' })).toBeFocused();
});

test('the keyboard alone reaches an item and opens the main window at its certificate', async ({ mount, page }) => {
    const seen: { command: string; args: unknown }[] = [];
    await open(page, mount, 'windows', 'light', {
        session: signedIn,
        summary: summary(items.slice(0, 3)),
        seen: (command, args) => seen.push({ command, args }),
    });
    const item = page.getByRole('button', { name: /^vpn\.example\.com/ });
    // The summary is read after the page mounts and each render gives Open the focus again, so the keys wait for it.
    await expect(item).toBeVisible();
    await keyboardReady(page);
    await expect(page.getByRole('button', { name: 'Open Identity Manager' })).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(item).toBeFocused();
    await page.keyboard.press('Enter');

    await expect.poll(() => seen).toContainEqual({ command: 'open_main_window', args: { target: 'LO:vpn.example.com' } });
});

test('the item for certificates ILM does not know opens Overview', async ({ mount, page }) => {
    const seen: { command: string; args: unknown }[] = [];
    await open(page, mount, 'macos', 'dark', {
        session: signedIn,
        summary: summary([items[4] as (typeof items)[number]]),
        seen: (command, args) => seen.push({ command, args }),
    });

    await page.getByRole('button', { name: '3 certificates are not in ILM' }).click();

    await expect.poll(() => seen).toContainEqual({ command: 'open_main_window', args: { target: 'overview' } });
    await expect(page.getByText('Needs attention')).toHaveCount(0);
});

test('out of reach it says when the counts are from', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'dark', { session: { ...signedIn, unreachable: true }, summary: summary(items) });

    await expect(page.getByText('Cannot reach develop-02.example.com')).toBeVisible();
    await expect(page.getByText(/^Cannot reach ILM\. Shown as of /)).toBeVisible();
    await expect(page.getByText(/^Last checked/)).toHaveCount(0);
});

test('locked or signed out it shows no counts and no names', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', { session: { state: 'locked' }, summary: summary(items) });

    await expect(page.getByText('Identity Manager is locked')).toBeVisible();
    await expect(page.getByRole('list')).toHaveCount(0);
    await expect(page.getByText('Build server')).toHaveCount(0);
});

const renewableItem: AttentionItemView = {
    kind: 'expiring',
    fingerprint: 'LO:vpn.example.com',
    name: 'vpn.example.com',
    days: 13,
    on: Date.now() + 13 * day,
    renewable: true,
};

test('Renew sits after its item, keeps Open Identity Manager focused, and is reached and pressed by the keyboard', async ({
    mount,
    page,
}) => {
    const seen: { command: string; args: unknown }[] = [];
    await open(page, mount, 'windows', 'light', {
        session: signedIn,
        summary: summary([renewableItem]),
        seen: (command, args) => seen.push({ command, args }),
        renewing: { follow: { state: 'renewed', validUntil: Date.now() + 365 * day } },
    });
    const renew = page.getByRole('button', { name: 'Renew vpn.example.com' });
    await expect(renew).toBeVisible();
    await keyboardReady(page);
    await expect(page.getByRole('button', { name: 'Open Identity Manager' })).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(renew).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByText('Renewed. The new certificate is installed.')).toBeVisible();
    await expect.poll(() => seen.map((each) => each.command)).toContain('renew_now');
    expect(seen.map((each) => each.command)).not.toContain('open_main_window');
});

test('a refused Renew says why in the tray', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'dark', {
        session: signedIn,
        summary: summary([renewableItem]),
        renewing: { refuse: 'ILM does not allow this.' },
    });

    await page.getByRole('button', { name: 'Renew vpn.example.com' }).click();

    await expect(page.getByRole('alert')).toHaveText('ILM does not allow this.');
});

test('a profile the organization asks for says so under its name, has the bell icon in the accent colour and opens the requests', async ({
    mount,
    page,
}) => {
    const seen: { command: string; args: unknown }[] = [];
    await open(page, mount, 'macos', 'light', {
        session: signedIn,
        summary: summary([{ kind: 'asked', uuid: 'ra-1', name: 'Servers' }]),
        seen: (command, args) => seen.push({ command, args }),
    });
    const item = page.getByRole('button', { name: /^Servers Asked by your organization$/ });

    await expect(item).toBeVisible();
    const colours = await item.evaluate((element) => {
        const icon = element.querySelector('svg') as SVGElement;
        const tile = element.querySelector('[data-size]') as HTMLElement;
        const colour = (className: string) => {
            const probe = document.createElement('span');
            probe.className = className;
            document.body.append(probe);
            const value = getComputedStyle(probe).color;
            probe.remove();
            return value;
        };
        const caption = element.querySelector('.text-caption') as HTMLElement;
        return {
            icon: getComputedStyle(tile).color,
            accent: colour('text-accent'),
            caption: getComputedStyle(caption).color,
            secondary: colour('text-secondary'),
            bell: icon.classList.contains('lucide-bell'),
        };
    });
    expect(colours.bell).toBe(true);
    expect(colours.icon).toBe(colours.accent);
    expect(colours.caption).toBe(colours.secondary);
    await expect(page.getByText('Needs attention')).toHaveCount(0);
    await item.click();
    await expect.poll(() => seen).toContainEqual({ command: 'open_main_window', args: { target: 'requests' } });
});

const proof: AttentionItemView[] = [
    attentionItems.revoked,
    attentionItems.expired,
    { ...renewableItem, name: 'localhost', fingerprint: 'LO:localhost' },
    attentionItems.later,
    { kind: 'notInIlm', count: 3 },
];
const unreachableView: SessionView = { state: 'unreachable', address: 'https://develop-02.example.com', problem: 'timed out' };
const shown = { session: signedIn, summary: summary(proof) };

const states: [string, Story, string?][] = [
    ['not-signed-in', { session: { ...signedOut, problem: null, again: false } }],
    ['signed-in', { session: signedIn, summary: summary([]) }],
    ['cannot-reach', { session: unreachableView, summary: summary([], { checkedAt: null }) }],
    ['signed-out', { session: signedOut }],
    ['locked', { session: { state: 'locked' } }],
    ['counts', { session: signedIn, summary: summary([]) }],
    ['attention', shown],
    ['offline', { session: { ...signedIn, unreachable: true }, summary: summary(proof) }],
    ['renew', { ...shown, renewing: { follow: { state: 'waiting', stage: 'pendingApproval' } } }, 'Renew localhost'],
    ['asked', { session: signedIn, summary: summary([{ kind: 'asked', uuid: 'ra-1', name: 'Servers' }, ...proof.slice(0, 1)]) }],
];

for (const [state, story, press] of states) {
    for (const look of looks.filter(({ os }) => os !== 'linux')) {
        test(`${state} on ${look.os} in ${look.scheme} clips no text and is as high as it reports`, async ({ mount, page }) => {
            const reported: number[] = [];
            await page.setViewportSize({ width: 340, height: 700 });
            await dress(page, look);
            await mount(
                <TraySummaryStory
                    platform={look.os}
                    {...story}
                    seen={(command, args) => {
                        if (command === 'report_ready') reported.push((args as { report: { height?: number } }).report.height ?? 0);
                    }}
                />,
            );
            await page.getByRole('heading', { name: 'Identity Manager' }).waitFor();
            if (story.summary) {
                await page.getByRole('list', { name: 'Certificates by state' }).waitFor();
            }
            if (press) {
                await page.getByRole('button', { name: press }).click();
                await expect(page.getByRole('status')).toBeVisible();
            }

            const measured = await page.evaluate(() => {
                const clipped = [...document.querySelectorAll<HTMLElement>('h1, p, span, output, button')]
                    .filter((element) => element.scrollWidth > element.clientWidth && !element.title)
                    .map((element) => element.textContent);
                const content = document.querySelector('header')?.parentElement as HTMLElement;
                return { clipped, height: Math.ceil(content.getBoundingClientRect().height) };
            });
            expect(measured.clipped).toEqual([]);
            expect(reported.at(-1)).toBe(measured.height);
            // The native tray window is at most 600 tall.
            expect(measured.height).toBeLessThanOrEqual(600);
            await shoot(page, `tray-${state}`, look);
        });
    }
}
