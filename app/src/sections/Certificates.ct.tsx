import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from '@playwright/test';
import { dress, looks, shoot } from '../../playwright/design';
import { keyboardReady } from '../../playwright/focus';
import { ilmCertificate, inDays, inventory, summary } from '../../playwright/ilm';
import { CertificatesStory, UnreachableStory } from '../../playwright/stories';
import type { InventoryView, LocalCertificateView, Platform, RenewalView } from '../bridge';

type Scheme = 'light' | 'dark';

const day = 24 * 60 * 60 * 1000;
const certificate = (name: string, over: Partial<LocalCertificateView> = {}): LocalCertificateView => ({
    fingerprint: `${name.length.toString(16).padStart(2, '0')}:3F:9A:C1:07:5B:E2:48:D6:1C:A0:7E:93:2B:F5:60:8D:B4:19:E7:52:CA:36:0F:81:6D:A8:D3:44:9E:70:2C:F1`,
    name,
    subject: `CN=${name},OU=Engineering,O=Demo Org,C=CZ`,
    issuer: 'CN=Demo Issuing CA',
    issuerName: 'Demo Issuing CA',
    serial: '5E:2B:9A:01:7C:44:D3:18',
    notBefore: Date.now() - 100 * day,
    notAfter: inDays(212),
    uses: [{ kind: 'clientAuth' }],
    alternativeNames: ['client1@demo.example'],
    key: { kind: 'rsa', value: { bits: 2048 } },
    location: 'keychain',
    canSignIn: true,
    signInProblem: null,
    cardName: null,
    ...over,
});
const list = [
    certificate('CLIENT1'),
    certificate('Alex Novak', { uses: [{ kind: 'emailProtection' }], canSignIn: false, signInProblem: 'is not for client authentication' }),
    certificate('Build server', { notAfter: Date.now() - 30 * day, location: 'smartCard' }),
];

const surfaces: Record<'macos' | 'windows', Record<Scheme, string>> = {
    macos: { light: 'rgb(255, 255, 255)', dark: 'rgb(30, 30, 30)' },
    windows: { light: 'rgb(251, 251, 251)', dark: 'rgb(39, 39, 39)' },
};
const bad: Record<'macos' | 'windows', Record<Scheme, string>> = {
    macos: { light: 'rgb(200, 16, 28)', dark: 'rgb(255, 130, 121)' },
    windows: { light: 'rgb(189, 38, 25)', dark: 'rgb(255, 153, 164)' },
};

async function open(
    page: Page,
    mount: (component: React.ReactElement) => Promise<Locator>,
    os: Platform,
    scheme: Scheme,
    width = 1000,
    certificates = list,
    extra: Partial<React.ComponentProps<typeof CertificatesStory>> = {},
) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.evaluate((system) => {
        document.documentElement.dataset.os = system;
    }, os);
    await mount(<CertificatesStory platform={os} certificates={certificates} width={width} {...extra} />);
    await page.getByRole('option').first().waitFor();
}

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} the section has its surface and shows an expired certificate in red`, async ({ mount, page }) => {
            await open(page, mount, os, scheme);

            const measured = await page.evaluate(() => {
                const main = document.querySelector('main') as HTMLElement;
                const expired = [...document.querySelectorAll('[role="option"] span')]
                    .reverse()
                    .find((span) => span.textContent?.startsWith('Expired'));
                const selected = document.querySelector('[aria-selected="true"]') as HTMLElement;
                return {
                    surface: getComputedStyle(main).backgroundColor,
                    expired: expired && getComputedStyle(expired).color,
                    highlighted: getComputedStyle(selected).backgroundColor !== 'rgba(0, 0, 0, 0)',
                };
            });
            expect(measured).toEqual({ surface: surfaces[os][scheme], expired: bad[os][scheme], highlighted: true });
        });
    }
}

test('the keyboard alone reaches the list, moves the selection and the detail follows', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light');
    await keyboardReady(page);

    await page.keyboard.press('Tab');
    await expect(page.getByRole('option', { name: /^CLIENT1/ })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: /^Alex Novak/ })).toBeFocused();
    await expect(page.getByRole('option', { name: /^Alex Novak/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { level: 2, name: 'Alex Novak' })).toBeVisible();
    await expect(page.getByText('Not for client authentication')).toBeVisible();
    await page.keyboard.press('End');
    await expect(page.getByRole('option', { name: /^Build server/ })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.getByRole('option', { name: /^CLIENT1/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('option').first()).not.toBeFocused();
});

test('at 1024 × 720 a long name is cut short in its row and the section does not scroll sideways', async ({ mount, page }) => {
    const long = 'very-long-client-certificate-name.windows-11-arm.example.com';
    await page.setViewportSize({ width: 1024, height: 720 });
    await open(page, mount, 'windows', 'light', 756, [certificate(long), ...list]);

    const name = page.getByRole('option').first().getByTitle(long);
    await expect(name).toHaveCSS('text-overflow', 'ellipsis');
    await expect(page.getByRole('heading', { level: 2, name: long })).toBeVisible();
    const overflow = await page.evaluate(() => {
        const main = document.querySelector('main') as HTMLElement;
        return main.scrollWidth - main.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
});

test('the list is a listbox whose options are named by certificate, use and status', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light');

    await expect(page.getByRole('listbox', { name: 'Certificates on this computer' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'CLIENT1, Client authentication, Keychain, Expires in 212 days' })).toBeVisible();
    await expect(page.getByRole('option', { name: /^Build server, Client authentication, Smart card, Expired/ })).toBeVisible();
});

test('a focused row shows a focus ring', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'dark');
    await keyboardReady(page);

    await page.keyboard.press('Tab');
    await expect(page.getByRole('option').first()).not.toHaveCSS('outline-style', 'none');
});

const placement = async (page: Page) => ({
    list: (await page.getByRole('listbox').boundingBox())!,
    detail: (await page.getByRole('heading', { level: 2, name: 'CLIENT1' }).boundingBox())!,
});

test('on a wide window the detail sits beside the list', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1100);

    const { list, detail } = await placement(page);
    expect(detail.x).toBeGreaterThanOrEqual(list.x + list.width);
});

test('on a narrow window the detail still sits beside the list', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 560);

    const { list, detail } = await placement(page);
    expect(detail.x).toBeGreaterThanOrEqual(list.x + list.width);
});

const managed = ilmCertificate('CLIENT1', { raProfile: { uuid: 'ra', name: 'Client certificates' } });
const known = (over: Parameters<typeof inventory>[0] = {}) =>
    inventory({
        checked: list.map((certificate) => certificate.fingerprint),
        matches: { [list[0]!.fingerprint]: managed },
        signIn: list[0]!.fingerprint,
        ...over,
    });
const fine: Record<'macos' | 'windows', Record<Scheme, string>> = {
    macos: { light: 'rgb(26, 116, 49)', dark: 'rgb(48, 209, 88)' },
    windows: { light: 'rgb(13, 114, 13)', dark: 'rgb(108, 203, 95)' },
};

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} Managed by ILM is in the fine colour and Not in ILM is quieter`, async ({ mount, page }) => {
            await open(page, mount, os, scheme, 1000, list, { inventory: known() });
            await expect(page.getByRole('listbox').getByText('Managed by ILM', { exact: true })).toBeVisible();

            const colours = await page.evaluate(() => {
                const colour = (text: string) => {
                    const found = [...document.querySelectorAll('[role="option"] span')].find((span) => span.textContent === text);
                    return found && getComputedStyle(found).color;
                };
                return {
                    managed: colour('Managed by ILM'),
                    absent: colour('Not in ILM'),
                    sizes: [...document.querySelectorAll('[role="option"] svg')]
                        .filter((icon) => !icon.closest('[data-size]'))
                        .map((icon) => icon.getBoundingClientRect().width),
                };
            });
            expect(colours.managed).toBe(fine[os][scheme]);
            expect(colours.absent).not.toBe(colours.managed);
            expect(colours.sizes.every((size) => size === 13 || size === 16)).toBe(true);
        });
    }
}

test('the row of the sign-in certificate carries a key icon named Sign-in certificate', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1000, list, { inventory: known() });

    await expect(page.getByRole('img', { name: 'Sign-in certificate' })).toHaveCount(1);
    await expect(page.getByRole('option', { name: /^CLIENT1.*Managed by ILM, Sign-in certificate$/ })).toBeVisible();
    await page.getByRole('img', { name: 'Sign-in certificate' }).hover();
    await expect(page.getByRole('img', { name: 'Sign-in certificate' })).toHaveAttribute('title', 'Sign-in certificate');
});

test('the header counts the certificates in ILM and says when ILM was asked', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1000, list, { inventory: known() });

    await expect(page.getByText('3 on this Mac, 1 of them in ILM')).toBeVisible();
    await expect(page.getByText(/^Checked with ILM at /)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sync now' })).toBeEnabled();
    await expect(page.getByRole('group', { name: 'Certificates to show' }).getByRole('button')).toHaveText(['On this Mac', 'In ILM']);
});

test('while ILM is checked the header says so and Sync now is off', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', 1000, list, { inventory: known({ checking: true }) });

    await expect(page.getByText('Checking ILM\u2026')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sync now' })).toBeDisabled();
    await expect(page.getByText('3 on this PC, 1 of them in ILM')).toBeVisible();
});

test('offline says ILM cannot be reached and keeps the last answers', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'dark', 1000, list, {
        inventory: known({ status: { state: 'offline', since: Date.now() - 3600_000, reason: 'down', unreachable: true } }),
    });

    await expect(page.getByText(/^Cannot reach ILM\. Shown as of /)).toBeVisible();
    await expect(page.getByRole('option', { name: /Managed by ILM/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Make this my sign-in certificate' })).toHaveCount(0);
});

test('before the first check and without the listing the local list stands alone', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1000, list, { inventory: inventory({ status: { state: 'never' }, checkedAt: null }) });
    await expect(page.getByText('3 on this Mac', { exact: true })).toBeVisible();
    await expect(page.getByText('Not in ILM')).toHaveCount(0);
    await expect(page.getByRole('option').first()).toHaveAccessibleName(/^CLIENT1, Client authentication, Keychain, Expires in 212 days$/);
});

test('without the certificates listing there is no segmented control, no line and no sync', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', 1000, list, { inventory: inventory({ listed: false }) });

    await expect(page.getByRole('group', { name: 'Certificates to show' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sync now' })).toHaveCount(0);
    await expect(page.getByText('Not in ILM')).toHaveCount(0);
});

test('the detail has the In ILM group and, at the bottom, the button for a certificate ILM manages', async ({ mount, page }) => {
    const other = ilmCertificate('Other');
    await open(page, mount, 'macos', 'light', 1100, list, {
        inventory: known({ signIn: null, matches: { [list[0]!.fingerprint]: managed, [list[1]!.fingerprint]: other } }),
    });

    const detail = page.getByRole('region', { name: 'CLIENT1' });
    await expect(detail.getByRole('heading', { level: 3, name: 'In ILM' })).toBeVisible();
    await expect(detail.getByText('Managed by ILM through Client certificates')).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Make this my sign-in certificate' })).toBeVisible();
    await page.getByRole('option', { name: /^Build server/ }).click();
    await expect(page.getByRole('region', { name: 'Build server' }).getByText('Not in ILM')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Make this my sign-in certificate' })).toHaveCount(0);
});

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} a certificate revoked in ILM is red in the list and in the detail`, async ({ mount, page }) => {
            const revoked = { ...managed, state: 'revoked' as const };
            await open(page, mount, os, scheme, 1100, list, {
                inventory: known({ signIn: null, matches: { [list[0]!.fingerprint]: revoked } }),
            });

            const row = page.getByRole('option', { name: /^CLIENT1/ });
            await expect(row).toHaveAccessibleName(/Revoked in ILM$/);
            await expect(row.getByText('Revoked in ILM')).toHaveCSS('color', bad[os][scheme]);
            const detail = page.getByRole('region', { name: 'CLIENT1' });
            await expect(detail.getByText('Revoked', { exact: true }).last()).toHaveCSS('color', bad[os][scheme]);
            await expect(detail.getByText('Revoked in ILM')).toHaveCount(3);
            await expect(detail.getByText('Can sign in to ILM')).toHaveCount(0);
            await expect(detail.getByRole('button', { name: 'Make this my sign-in certificate' })).toHaveCount(0);
        });
    }
}

for (const os of ['macos', 'windows'] as const) {
    test(`on ${os} the question has the buttons in the order of the system, names the old certificate and the keyboard works`, async ({
        mount,
        page,
    }) => {
        const other = ilmCertificate('Alex Novak');
        await open(page, mount, os, 'light', 1100, list, {
            inventory: known({ signIn: list[1]!.fingerprint, matches: { [list[0]!.fingerprint]: managed, [list[1]!.fingerprint]: other } }),
        });
        await keyboardReady(page);
        const open_ = page.getByRole('button', { name: 'Make this my sign-in certificate' });
        await open_.focus();
        await page.keyboard.press('Enter');

        const dialog = page.getByRole('dialog', { name: 'Use CLIENT1 to sign in to ILM?' });
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText('Alex Novak stops working for sign-in.');
        const names = await dialog.getByRole('button').allTextContents();
        expect(names).toEqual(os === 'macos' ? ['Cancel', 'Use this certificate'] : ['Use this certificate', 'Cancel']);
        await expect(dialog.getByRole('button', { name: 'Use this certificate' })).toBeFocused();
        await page.keyboard.press(os === 'macos' ? 'Shift+Tab' : 'Tab');
        await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
        await page.keyboard.press(os === 'macos' ? 'Tab' : 'Shift+Tab');
        await expect(dialog.getByRole('button', { name: 'Use this certificate' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(open_).toBeFocused();
    });
}

test('Use this certificate makes it the sign-in certificate', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'dark', 1100, list, { inventory: known({ signIn: null }) });
    await page.getByRole('button', { name: 'Make this my sign-in certificate' }).click();
    await expect(page.getByRole('dialog')).not.toContainText('stops working');
    await page.getByRole('button', { name: 'Use this certificate' }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Make this my sign-in certificate' })).toHaveCount(0);
    await expect(page.getByRole('img', { name: 'Sign-in certificate' })).toHaveCount(1);
});

test('an error from ILM is shown under the button in words', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'dark', 1100, list, {
        inventory: known({ signIn: null }),
        refuseSignIn: 'ILM does not allow this.',
    });
    await page.getByRole('button', { name: 'Make this my sign-in certificate' }).click();
    await page.getByRole('button', { name: 'Use this certificate' }).click();

    await expect(page.getByRole('alert')).toHaveText('ILM does not allow this.');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Make this my sign-in certificate' })).toBeVisible();
});

test('the keyboard keeps one tab stop in the list with the ILM line in the option name', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1100, list, { inventory: known() });
    await keyboardReady(page);

    await page.getByRole('button', { name: 'In ILM' }).focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('option', { name: /^CLIENT1/ })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: /^Alex Novak.*Not in ILM$/ })).toBeFocused();
});

test('the sync button spins only while checking', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1000, list, { inventory: known({ checking: true }) });
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    await expect(page.getByRole('button', { name: 'Sync now' }).locator('svg')).toHaveCSS('animation-name', 'spin');
});

const waiting = (os: Platform, scheme: Scheme, refuse?: string) =>
    async function mountWaiting({ mount, page }: { mount: (component: React.ReactElement) => Promise<Locator>; page: Page }) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.evaluate((system) => {
            document.documentElement.dataset.os = system;
        }, os);
        await page.setViewportSize({ width: 1000, height: 600 });
        await mount(
            <UnreachableStory
                platform={os}
                refuse={refuse}
                certificates={list}
                inventory={inventory({
                    status: { state: 'offline', since: Date.now() - 3600_000, reason: 'ILM cannot be reached.', unreachable: true },
                    matches: {
                        [list[0]?.fingerprint ?? '']: ilmCertificate('CLIENT1', { raProfile: { uuid: 'ra', name: 'Client certificates' } }),
                    },
                    checked: list.map((each) => each.fingerprint),
                })}
            />,
        );
        await page.getByRole('button', { name: 'Certificates' }).click();
        await page.getByRole('option').first().waitFor();
    };

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} a sign-in that waits for ILM shows the banner over the kept answer`, async ({ mount, page }) => {
            await waiting(os, scheme)({ mount, page });

            const banner = page.getByRole('region', { name: 'Connection' });
            await expect(banner).toContainText('Cannot reach ILM.');
            await expect(banner).toContainText('https://ilm.example.com');
            await expect(banner).toContainText('The identity provider cannot be reached.');
            await expect(page.getByText(/^Cannot reach ILM\. Shown as of /)).toBeVisible();
            await expect(page.getByRole('option', { name: /Managed by ILM/ })).toBeVisible();
            await expect(page.getByRole('button', { name: 'Sync now' })).toBeDisabled();
            await expect(page.getByRole('button', { name: 'Make this my sign-in certificate' })).toHaveCount(0);
            await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
        });
    }
}

test('Sign out in the banner announces a refusal', async ({ mount, page }) => {
    await waiting('windows', 'light', 'Unlock Identity Manager first.')({ mount, page });

    await page.getByRole('button', { name: 'Sign out' }).click();

    await expect(page.getByRole('alert')).toHaveText('Unlock Identity Manager first.');
});

const attentionColour: Record<'macos' | 'windows', Record<Scheme, string>> = {
    macos: { light: 'rgb(201, 52, 0)', dark: 'rgb(255, 159, 10)' },
    windows: { light: 'rgb(157, 93, 0)', dark: 'rgb(252, 225, 0)' },
};
const soon = certificate('Soon', { notAfter: Date.now() + 12 * day });
const soonSummary = summary([
    { kind: 'expiring', fingerprint: soon.fingerprint, name: 'Soon', days: 12, on: soon.notAfter, renewable: false },
]);

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} the expiry within the warning days is in the colour of attention and expired stays red`, async ({
            mount,
            page,
        }) => {
            await open(page, mount, os, scheme, 1000, [certificate('Later'), soon, list[2]!], { summary: soonSummary });
            await expect(page.getByRole('option', { name: /^Soon/ })).toBeVisible();

            const colours = await page.evaluate(() => {
                const colour = (text: string) => {
                    const found = [...document.querySelectorAll('[role="option"] span')]
                        .reverse()
                        .find((span) => span.textContent?.startsWith(text));
                    return found && getComputedStyle(found).color;
                };
                return { soon: colour('Expires in 12'), later: colour('Expires in 212'), expired: colour('Expired') };
            });
            expect(colours.soon).toBe(attentionColour[os][scheme]);
            expect(colours.later).not.toBe(colours.soon);
            expect(colours.expired).toBe(bad[os][scheme]);
            await page.getByRole('option', { name: /^Soon/ }).click();
            await expect(page.locator('section .rounded-pill').first()).toHaveClass(/text-pill-attention/);
        });
    }
}

const unknown = certificate('Lab device');
const unknownInventory = (over: Parameters<typeof inventory>[0] = {}) => inventory({ checked: [unknown.fingerprint], ...over });

test('an unmatched certificate has Add to ILM under the In ILM group, which opens the dialog with it checked', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1000, [unknown], { inventory: unknownInventory(), adding: { results: [] } });

    const detail = page.getByRole('region').filter({ has: page.getByRole('heading', { name: 'Lab device', level: 2 }) });
    const ilm = detail.getByRole('region', { name: 'In ILM' });
    await expect(ilm).toBeVisible();
    const [group, button] = await Promise.all([ilm.boundingBox(), page.getByRole('button', { name: 'Add to ILM' }).boundingBox()]);
    expect(button?.y).toBeGreaterThanOrEqual((group?.y ?? 0) + (group?.height ?? 0));

    await page.getByRole('button', { name: 'Add to ILM' }).click();

    const dialog = page.getByRole('dialog', { name: 'Add 1 certificate to ILM' });
    await expect(dialog.getByRole('checkbox', { name: /Lab device/ })).toBeChecked();
});

test('there is no Add to ILM when ILM cannot be reached', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'dark', 1000, [unknown], {
        inventory: unknownInventory({ status: { state: 'offline', since: Date.now() - 60000, reason: 'no route', unreachable: true } }),
    });
    await expect(page.getByRole('heading', { name: 'Lab device', level: 2 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to ILM' })).toHaveCount(0);
});

test('the keyboard alone opens Add to ILM and closes it with Escape, returning the focus', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1000, [unknown], { inventory: unknownInventory(), adding: { results: [] } });
    await keyboardReady(page);

    const add = page.getByRole('button', { name: 'Add to ILM' });
    await add.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(add).toBeFocused();
});

const onCard = (name: string, cardName: string | null) => certificate(name, { location: 'smartCard', cardName });
const cardLists: Record<string, LocalCertificateView[]> = {
    'one card': [onCard('Alex Novak', 'YubiKey 5 NFC'), certificate('CLIENT1')],
    'two cards': [onCard('Alex Novak', 'YubiKey 5 NFC'), onCard('Smart card login', 'YubiKey 5C Nano'), certificate('CLIENT1')],
    'two cards with one name': [onCard('Alex Novak', 'YubiKey 5 NFC'), onCard('Smart card login', 'YubiKey 5 NFC')],
    'no name': [onCard('Alex Novak', null), onCard('Smart card login', null)],
};
const expectedCells: Record<string, string[]> = {
    'one card': ['Smart card', 'Keychain'],
    'two cards': ['YubiKey 5 NFC', 'YubiKey 5C Nano', 'Keychain'],
    'two cards with one name': ['Smart card', 'Smart card'],
    'no name': ['Smart card', 'Smart card'],
};

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        for (const [name, certificates] of Object.entries(cardLists)) {
            test(`on ${os} in ${scheme} with ${name} the list shows the card name only for several cards`, async ({ mount, page }) => {
                await open(page, mount, os, scheme, 1000, certificates);

                const cells = await page.evaluate(() =>
                    [...document.querySelectorAll('[role="option"]')].map((row) =>
                        row.querySelectorAll('[title]')[1]?.textContent?.split('\u00a0· ').pop(),
                    ),
                );
                expect(cells).toEqual(expectedCells[name]);
            });
        }

        test(`on ${os} in ${scheme} the detail of a smart-card certificate names the card`, async ({ mount, page }) => {
            await open(page, mount, os, scheme, 1000, cardLists['one card']);

            await expect(page.locator('dd').getByText('Smart card · YubiKey 5 NFC')).toBeVisible();
        });
    }
}

for (const os of ['macos', 'windows'] as const) {
    test(`on ${os} the toolbar has Request certificate when the person may request, and it opens the sheet`, async ({ mount, page }) => {
        await open(page, mount, os, 'light', 1000, list, {
            inventory: known({ canRequest: true }),
            requesting: {
                profiles: [{ uuid: 'ra-1', name: 'User mTLS', description: null, authority: 'Example CA', authority_uuid: 'ca-1' }],
            },
        });

        await expect(page.getByRole('button', { name: 'Request certificate' })).toBeVisible();
        await page.getByRole('button', { name: 'Request certificate' }).click();
        await expect(page.getByRole('dialog', { name: 'Request a certificate' })).toBeVisible();
    });
}

test('the toolbar has no Request certificate without the permission or without profiles', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1000, list, {
        inventory: known({ canRequest: false }),
        requesting: { profiles: [{ uuid: 'ra-1', name: 'User mTLS', description: null, authority: null, authority_uuid: null }] },
    });
    await expect(page.getByRole('button', { name: 'Request certificate' })).toHaveCount(0);
});

const renewable = certificate('Personal mTLS');
const renewalView = (over: Partial<RenewalView> = {}): RenewalView => ({
    renewable: true,
    automatic: true,
    locked: false,
    daysBefore: 30,
    from: null,
    newKey: true,
    replaced: false,
    replacedOn: null,
    replacedBy: null,
    canRevoke: false,
    waiting: false,
    revoking: null,
    ...over,
});
const withRenewal = (over: Partial<RenewalView> = {}, extra: Partial<InventoryView> = {}) =>
    known({ renewals: { [renewable.fingerprint]: renewalView(over) }, ...extra });
const renewalGroup = (page: Page) => page.getByRole('region', { name: 'Renewal' });

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} the Renewal group has the switch, the timing, the key and the hint`, async ({ mount, page }) => {
            await open(page, mount, os, scheme, 1100, [renewable], { inventory: withRenewal() });

            const group = renewalGroup(page);
            await expect(group.getByRole('heading', { level: 3, name: 'Renewal' })).toBeVisible();
            await expect(group.getByRole('switch', { name: 'Renew automatically' })).toBeChecked();
            await expect(group.getByText('30 days before expiry')).toBeVisible();
            await expect(group.getByText('New key each time')).toBeVisible();
            await expect(page.getByText('While you are signed in, the app renews this certificate.')).toBeVisible();
            await expect(page.getByRole('button', { name: 'Renew now' })).toBeVisible();
        });
    }
}

test('the ILM window and the same key are said, and a switch that is off shows off', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1100, [renewable], {
        inventory: withRenewal({ automatic: false, from: Date.now() + 5 * day, newKey: false }),
    });

    const group = renewalGroup(page);
    await expect(group.getByRole('switch', { name: 'Renew automatically' })).not.toBeChecked();
    await expect(group.getByText(/^From /)).toBeVisible();
    await expect(group.getByText('Same key')).toBeVisible();
});

test('a switch that policy fixes is disabled and described by the lock note', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', 1100, [renewable], { inventory: withRenewal({ automatic: false, locked: true }) });

    const toggle = page.getByRole('switch', { name: 'Renew automatically' });
    await expect(toggle).toBeDisabled();
    await expect(toggle).toHaveAccessibleDescription('Managed by your organization');
});

test('the keyboard alone turns the switch and the shown state follows the answer', async ({ mount, page }) => {
    const on = withRenewal();
    await open(page, mount, 'macos', 'light', 1100, [renewable], {
        inventory: on,
        renewing: { switched: withRenewal({ automatic: false }) },
    });
    await keyboardReady(page);
    const toggle = page.getByRole('switch', { name: 'Renew automatically' });
    await toggle.focus();
    await page.keyboard.press('Space');

    await expect(toggle).not.toBeChecked();
});

test('Renew now by keyboard shows that the renewal waits for approval and cannot be repeated', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1100, [renewable], {
        inventory: withRenewal(),
        renewing: { follow: { state: 'waiting', stage: 'pendingApproval' } },
    });
    await keyboardReady(page);
    const renew = page.getByRole('button', { name: 'Renew now' });
    await renew.focus();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('status').filter({ hasText: 'Renewal waiting for approval' })).toBeVisible();
    await expect(renew).toBeDisabled();
});

test('Renew now says that the new certificate is installed', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'dark', 1100, [renewable], {
        inventory: withRenewal(),
        renewing: { follow: { state: 'renewed', validUntil: Date.now() + 365 * day } },
    });
    await page.getByRole('button', { name: 'Renew now' }).click();

    await expect(page.getByText('Renewed. The new certificate is installed.')).toBeVisible();
});

test('a refused Renew now is an alert in words', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', 1100, [renewable], {
        inventory: withRenewal(),
        renewing: { refuse: 'ILM does not allow this.' },
    });
    await page.getByRole('button', { name: 'Renew now' }).click();

    await expect(page.getByRole('alert')).toHaveText('ILM does not allow this.');
    await expect(page.getByRole('button', { name: 'Renew now' })).toBeEnabled();
});

test('a replaced certificate says by what and when, with no switch and no Renew now', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1100, [renewable], {
        inventory: withRenewal({ renewable: false, replaced: true, replacedOn: Date.now() - 3 * day }),
    });

    await expect(renewalGroup(page).getByText(/^Replaced by renewal on /)).toBeVisible();
    await expect(page.getByRole('switch')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Renew now' })).toHaveCount(0);
});

test('Show the new certificate selects the certificate that replaced it', async ({ mount, page }) => {
    const successor = certificate('Renewed mTLS');
    await open(page, mount, 'macos', 'light', 1100, [renewable, successor], {
        inventory: withRenewal({ renewable: false, replaced: true, replacedBy: successor.fingerprint }),
    });
    await page.getByRole('option', { name: /Personal mTLS/ }).click();
    await page.getByRole('button', { name: 'Show the new certificate' }).click();

    await expect(page.getByRole('heading', { level: 2, name: 'Renewed mTLS' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show the new certificate' })).toHaveCount(0);
});

test('there is no Renewal group without an entry for the certificate', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', 1100, [renewable], { inventory: known({}) });

    await expect(page.getByRole('heading', { level: 3, name: 'Private key' })).toBeVisible();
    await expect(renewalGroup(page)).toHaveCount(0);
});

const revocable = (over: Partial<LocalCertificateView> = {}) => certificate('Personal mTLS', over);
const withRevoke = (cert: LocalCertificateView) => known({ renewals: { [cert.fingerprint]: renewalView({ canRevoke: true }) } });

for (const [name, os, cert, checkbox] of [
    ['a keychain certificate', 'macos', revocable(), 'Delete it and its private key from this Mac'],
    ['a smart-card certificate', 'windows', revocable({ location: 'smartCard', cardName: 'YubiKey 5 NFC' }), 'Remove it from this PC'],
] as const) {
    test(`the keyboard reaches the Revoke question over ${name} and Escape cancels it`, async ({ mount, page }) => {
        await open(page, mount, os, 'light', 1100, [cert], { inventory: withRevoke(cert) });
        await keyboardReady(page);

        const revoke = page.getByRole('button', { name: 'Revoke…' });
        await revoke.focus();
        await page.keyboard.press('Enter');

        const dialog = page.getByRole('dialog', { name: 'Revoke Personal mTLS?' });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
        const reason = dialog.getByRole('combobox', { name: 'Reason' });
        await expect(reason).toHaveValue('cessationOfOperation');
        const remove = dialog.getByRole('checkbox', { name: checkbox });
        await expect(remove).not.toBeChecked();

        await reason.focus();
        await page.keyboard.press('Tab');
        await expect(remove).toBeFocused();
        await page.keyboard.press('Space');
        await expect(remove).toBeChecked();

        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(revoke).toBeFocused();
    });
}

test('a refused revocation is an alert in the question, which stays open', async ({ mount, page }) => {
    const cert = revocable();
    await open(page, mount, 'windows', 'dark', 1100, [cert], {
        inventory: withRevoke(cert),
        renewing: { refuse: 'ILM does not allow this.' },
    });
    await page.getByRole('button', { name: 'Revoke…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Revoke Personal mTLS?' });
    await dialog.getByRole('button', { name: 'Revoke', exact: true }).click();

    await expect(dialog.getByRole('alert')).toHaveText('ILM does not allow this.');
});

test('a revocation that ILM took is followed under the button', async ({ mount, page }) => {
    const cert = revocable();
    await open(page, mount, 'macos', 'light', 1100, [cert], { inventory: withRevoke(cert), renewing: { follow: { state: 'revoked' } } });
    await page.getByRole('button', { name: 'Revoke…' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke', exact: true }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Revoked.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Revoke…' })).toBeDisabled();
});

test('a revocation waiting for approval is told from the view, with Revoke… off', async ({ mount, page }) => {
    const cert = revocable();
    await open(page, mount, 'macos', 'light', 1100, [cert], {
        inventory: known({
            renewals: { [cert.fingerprint]: renewalView({ renewable: false, canRevoke: false, revoking: 'pendingApproval' }) },
        }),
    });

    await expect(page.getByRole('status').filter({ hasText: 'Revocation waiting for approval' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Revoke…' })).toBeDisabled();
});

const proofNames: [string, Partial<LocalCertificateView>][] = [
    ['admin', {}],
    ['cd646262-5a70-4cd3-9f1e-2b7a6c0d51aa', {}],
    ['CLIENT1', { uses: [] }],
    ['demo220', { uses: [{ kind: 'serverAuth' }] }],
    ['demo220', { uses: [{ kind: 'serverAuth' }] }],
    ['demo220', { uses: [{ kind: 'serverAuth' }] }],
    ['id-test', { uses: [{ kind: 'serverAuth' }] }],
    ['id-test', { uses: [{ kind: 'serverAuth' }] }],
    ['id-test', { uses: [{ kind: 'serverAuth' }] }],
    ['id-test', { uses: [{ kind: 'serverAuth' }] }],
    ['im-contractor-mac-1', {}],
    ['im-contractor-mac-2', {}],
    ['im-contractor-se', { location: 'secureEnclave' }],
    ['localhost', { uses: [{ kind: 'serverAuth' }] }],
    // Fixed, so that the width of the shown date does not depend on the day the test runs.
    ['old-vpn', { notAfter: new Date(2026, 10, 28, 12).getTime() }],
    ['piv-auth', { location: 'smartCard' }],
    ['smime-test', { uses: [{ kind: 'emailProtection' }] }],
    ['vpn-client', {}],
    ['web-dev', { uses: [{ kind: 'serverAuth' }] }],
    ['wifi-8021x', {}],
    ['tpm-key', { location: 'tpm' }],
    ['soft-key', { location: 'software' }],
    ['unknown-store', { location: 'unknown' }],
];
const proofList = proofNames.map(([name, over], index) =>
    certificate(name, {
        fingerprint: `${index.toString(16).padStart(2, '0')}:3F:9A:C1:07:5B:E2:48`,
        serial: `04:09:04:9A:D0:E6:6B:90:BA:0C:25:43:8E:2F:FD:89:36:C2:CC:${index}`,
        issuerName: 'CN=DemoClientSubCA_2307RSA, O=3Key Company s.r.o.',
        ...over,
    }),
);
const proofInventory = () =>
    inventory({
        checked: proofList.map((item) => item.fingerprint),
        matches: {
            [proofList[10]!.fingerprint]: ilmCertificate('im-contractor-mac-1', { state: 'revoked' }),
            [proofList[11]!.fingerprint]: ilmCertificate('im-contractor-mac-2', { raProfile: { uuid: 'ra', name: 'im-contractor-mtls' } }),
        },
        signIn: proofList[11]!.fingerprint,
    });
const proofSummary = summary([
    { kind: 'expiring', fingerprint: proofList[13]!.fingerprint, name: 'localhost', days: 12, on: inDays(12), renewable: false },
]);
const sidebar = 220;

for (const size of [
    { width: 1080, height: 720 },
    { width: 760, height: 480 },
]) {
    for (const look of looks.filter(({ os }) => os !== 'linux')) {
        test(`23 certificates at ${size.width} × ${size.height} on ${look.os} in ${look.scheme} fit without scrolling sideways`, async ({
            mount,
            page,
        }) => {
            await page.setViewportSize(size);
            await dress(page, look);
            await mount(
                <CertificatesStory
                    platform={look.os}
                    certificates={proofList}
                    width={size.width - sidebar}
                    inventory={proofInventory()}
                    summary={proofSummary}
                />,
            );
            await page.getByRole('option').first().waitFor();

            await expect(page.getByRole('option')).toHaveCount(proofList.length);
            const overflow = await page.evaluate(() => {
                const main = document.querySelector('main') as HTMLElement;
                const root = main.firstElementChild as HTMLElement;
                return { main: main.scrollWidth - main.clientWidth, root: root.scrollWidth - root.clientWidth };
            });
            expect(overflow.main).toBeLessThanOrEqual(0);
            expect(overflow.root).toBeLessThanOrEqual(0);
            const rows = await page
                .getByRole('option')
                .evaluateAll((options) =>
                    options.map((option) =>
                        [...option.querySelectorAll('span')].every(
                            (span) => span.getBoundingClientRect().right <= option.getBoundingClientRect().right,
                        ),
                    ),
                );
            expect(rows.every(Boolean)).toBe(true);
            await shoot(page, `certificates-list-${size.width}`, look);
        });

        test(`at ${size.width} × ${size.height} on ${look.os} in ${look.scheme} list and detail scroll on their own`, async ({
            mount,
            page,
        }) => {
            await page.setViewportSize(size);
            await dress(page, look);
            await mount(
                <CertificatesStory
                    platform={look.os}
                    certificates={proofList}
                    width={size.width - sidebar}
                    windowHeight
                    inventory={proofInventory()}
                    summary={proofSummary}
                />,
            );
            await page.getByRole('option').first().waitFor();
            const detail = page.locator('section[aria-labelledby="certificate-title"]').locator('..');
            const scrolled = await detail.evaluate((pane) => {
                pane.scrollTo({ top: pane.scrollHeight });
                return pane.scrollTop;
            });
            expect(scrolled).toBeGreaterThan(0);

            const main = await page.evaluate(() => {
                const main = document.querySelector('main') as HTMLElement;
                return { scrolled: main.scrollTop, overflow: main.scrollHeight - main.clientHeight };
            });
            expect(main).toEqual({ scrolled: 0, overflow: 0 });
            await expect(page.getByRole('heading', { level: 1, name: 'Certificates' })).toBeInViewport();
            await expect(page.getByRole('option').first()).toBeInViewport();
            await shoot(page, `certificates-detail-end-${size.width}`, look);

            await page.getByRole('option').first().hover();
            await page.mouse.wheel(0, 20_000);
            await expect(page.getByRole('option').last()).toBeInViewport();
            expect(await detail.evaluate((pane) => pane.scrollTop)).toBe(scrolled);
        });
    }
}

test('at 760 × 480 the keyboard reaches the detail after the list and scrolls it', async ({ mount, page }) => {
    await page.setViewportSize({ width: 760, height: 480 });
    await mount(<CertificatesStory platform="macos" certificates={proofList} width={760 - sidebar} windowHeight />);
    await keyboardReady(page);
    const detail = page.locator('section[aria-labelledby="certificate-title"]').locator('..');

    await page.getByRole('option').first().focus();
    await page.keyboard.press('Tab');
    await expect(detail).toBeFocused();
    await page.keyboard.press('End');

    await expect.poll(() => detail.evaluate((pane) => pane.scrollTop)).toBeGreaterThan(0);
    await expect(page.getByRole('option').first()).toBeInViewport();
});

const renewalShots: [string, Partial<RenewalView>, (page: Page) => Promise<void>][] = [
    ['on', {}, async () => undefined],
    [
        'refused',
        {},
        async (page) => {
            await page.getByRole('button', { name: 'Renew now' }).click();
            await expect(page.getByRole('alert')).toBeVisible();
        },
    ],
    ['replaced', { renewable: false, replaced: true, replacedOn: Date.now() - 3 * day, replacedBy: 'x' }, async () => undefined],
];

for (const look of [
    { os: 'macos', scheme: 'light' },
    { os: 'windows', scheme: 'dark' },
] as const) {
    for (const [state, over, act] of renewalShots) {
        test(`the Renewal group, ${state}, on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
            await page.setViewportSize({ width: 1080, height: 1100 });
            await dress(page, look);
            await mount(
                <CertificatesStory
                    platform={look.os}
                    certificates={[renewable]}
                    width={860}
                    inventory={withRenewal(over)}
                    renewing={state === 'refused' ? { refuse: 'Failed to submit certificate request for certificate rekey' } : undefined}
                />,
            );
            await page.getByRole('option').first().waitFor();
            await act(page);
            await expect(renewalGroup(page)).toBeVisible();
            await shoot(page, `certificates-renewal-${state}`, look);
        });
    }
}
