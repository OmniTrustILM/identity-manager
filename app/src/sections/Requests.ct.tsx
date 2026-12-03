import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from '@playwright/test';
import { dress, looks, shoot } from '../../playwright/design';
import { attributeField, attributeForm } from '../../playwright/attributes';
import { keyboardReady } from '../../playwright/focus';
import { inventory } from '../../playwright/ilm';
import { type Requesting, RequestsStory } from '../../playwright/stories';
import type { ApprovalView, InventoryView, Platform, PreparedView } from '../bridge';

type Scheme = 'light' | 'dark';

const day = 24 * 60 * 60 * 1000;
const prepared = (name: string, registration: PreparedView['registration'], profile = 'Corporate VPN'): PreparedView => ({
    uuid: `uuid-${name}`,
    name,
    raProfile: { uuid: 'ra-1', name: profile },
    registration,
    subject: [
        { kind: 'commonName', value: 'vpn-alice', oid: null },
        { kind: 'organization', value: 'Example Corp', oid: null },
    ],
});
const approval = (uuid: string, over: Partial<ApprovalView> = {}): ApprovalView => ({
    uuid,
    action: 'issue',
    requester: 'jnovak',
    requestedAt: Date.now() - 3600_000,
    certificateName: 'S/MIME email',
    raProfileName: 'Corporate S/MIME',
    ...over,
});
const full = () =>
    inventory({
        approvals: [approval('a1'), approval('a2', { action: 'renew', certificateName: 'www.example.com', requester: 'pkral' })],
        prepared: [
            prepared('VPN gateway access', { state: 'active', expiresAt: Date.now() + 5.5 * day }),
            prepared('Wi-Fi laptop', { state: 'expired', expiresAt: Date.now() - day }, 'Corporate Wi-Fi'),
            prepared('Remote desktop', { state: 'locked', expiresAt: null }),
        ],
        requests: [
            { uuid: 'r1', label: 'S/MIME email', since: Date.now() - day, state: 'pendingApproval' },
            { uuid: null, label: 'Developer signing', since: Date.now() - 3600_000, state: 'beingIssued' },
        ],
    });
const requesting: Requesting = {
    profiles: [],
    forms: {
        request: null,
        issue: attributeForm([attributeField('tag', { label: 'Device tag' })], { id: 'form-issue' }),
        custom: null,
    },
    offers: { storages: [{ storage: 'keychain', keyTypes: ['ecP256'], defaultKeyType: 'ecP256' }], defaultStorage: 'keychain' },
    follow: [{ state: 'installed', storage: 'keychain', validUntil: new Date(2027, 10, 10).getTime() }],
};
const surfaces: Record<'macos' | 'windows', Record<Scheme, string>> = {
    macos: { light: 'rgb(255, 255, 255)', dark: 'rgb(30, 30, 30)' },
    windows: { light: 'rgb(251, 251, 251)', dark: 'rgb(39, 39, 39)' },
};

async function open(
    page: Page,
    mount: (component: React.ReactElement) => Promise<Locator>,
    os: Platform,
    scheme: Scheme,
    view: InventoryView = full(),
    over: Partial<Requesting> = {},
) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.evaluate((system) => {
        document.documentElement.dataset.os = system;
    }, os);
    await mount(<RequestsStory platform={os} inventory={view} requesting={{ ...requesting, ...over }} />);
    await page.getByRole('heading', { name: 'Requests', level: 1 }).waitFor();
}

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} the section lists what is ready and what is in progress`, async ({ mount, page }) => {
            await open(page, mount, os, scheme);

            await expect(page.getByText('2 waiting for your approval, 1 ready to issue, 2 in progress')).toBeVisible();
            await expect(page.getByRole('heading', { level: 2 })).toHaveText([
                'Waiting for your approval',
                'Ready for you to issue',
                'My requests',
            ]);
            await expect(page.getByText('Issue within 6 days')).toBeVisible();
            await expect(page.getByText('Issue window ended')).toBeVisible();
            await expect(page.getByText('Locked after too many attempts')).toBeVisible();
            await expect(page.getByText(/Ask your administrator/)).toHaveCount(2);
            await expect(page.getByText('Waiting for approval')).toBeVisible();
            await expect(page.getByText('Being issued')).toBeVisible();
            await expect(page.getByRole('button')).toHaveCount(7);
            await expect(page.getByRole('button', { name: 'Stop waiting for Developer signing' })).toHaveText('Stop waiting…');
            await expect(page.getByRole('button', { name: 'Approve S/MIME email' })).toBeVisible();
            await expect(page.getByRole('button', { name: 'Reject www.example.com' })).toBeVisible();
            await expect(page.getByText('From pkral · Corporate S/MIME')).toBeVisible();
            const panel = page.getByRole('region', { name: 'Ready for you to issue' });
            expect(await panel.evaluate((element) => getComputedStyle(element.querySelector('ul') as Element).borderTopWidth)).toBe('1px');
            expect(await page.locator('main').evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(surfaces[os][scheme]);
        });
    }
}

const sizes = [
    { width: 1080, height: 720 },
    { width: 760, height: 480 },
    { width: 500, height: 800 },
];
const states: Record<string, () => InventoryView> = {
    full,
    prepared: () => inventory({ prepared: full().prepared }),
    mine: () => inventory({ requests: full().requests }),
    empty: () => inventory(),
    asked: () => inventory({ asked: [{ uuid: 'ra-r', name: 'Remote access' }] }),
    'asked-prepared': () => inventory({ asked: [{ uuid: 'ra-r', name: 'Remote access' }], prepared: full().prepared.slice(0, 1) }),
};

for (const look of looks.filter(({ os }) => os !== 'linux')) {
    for (const [state, view] of Object.entries(states)) {
        for (const { width, height } of sizes) {
            test(`on ${look.os} in ${look.scheme} the ${state} page fits ${width} by ${height}`, async ({ mount, page }) => {
                await page.setViewportSize({ width, height });
                await dress(page, look);
                await mount(<RequestsStory platform={look.os} inventory={view()} requesting={requesting} />);
                await page.getByRole('heading', { name: 'Requests', level: 1 }).waitFor();

                const overflow = await page.evaluate(() => {
                    const main = document.querySelector('main') as HTMLElement;
                    return main.scrollWidth - main.clientWidth;
                });
                expect(overflow).toBeLessThanOrEqual(0);
                await shoot(page, `requests-${state}-${width}`, look);
            });
        }
    }
}

test('with nothing prepared and nothing waiting the page says so', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', inventory());

    await expect(page.getByRole('heading', { name: 'Nothing to issue or follow' })).toBeVisible();
    await expect(page.getByText('Certificates your administrator prepares for you and the requests you send appear here.')).toBeVisible();
});

test('Issue… opens the sheet for the certificate and the steps reach the installed end', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light');
    await page.getByRole('button', { name: 'Issue VPN gateway access' }).click();

    const sheet = page.getByRole('dialog', { name: 'Issue VPN gateway access' });
    await expect(sheet.locator('[aria-current="step"]')).toHaveText('1Attributes');
    await expect(sheet.getByRole('heading', { name: 'Prepared by your administrator' })).toBeVisible();
    await expect(sheet.getByText('vpn-alice')).toBeVisible();
    await expect(sheet.getByLabel('Device tag')).toBeVisible();
    await sheet.getByRole('button', { name: 'Continue' }).click();
    await expect(sheet.getByText('Where should the private key live?')).toBeVisible();
    await sheet.getByRole('button', { name: 'Continue' }).click();

    await expect(sheet.getByLabel('Challenge')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Issue certificate' })).toBeDisabled();
    await sheet.getByLabel('Challenge').fill('secret');
    await sheet.getByRole('button', { name: 'Issue certificate' }).click();
    await expect(sheet.getByText('Your certificate is installed')).toBeVisible();
});

test('a refused challenge is shown under the field, which is marked invalid and focused', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'dark', full(), {
        refuse: { kind: 'refused', messages: ['The certificate registration challenge is invalid.'] },
    });
    await page.getByRole('button', { name: 'Issue VPN gateway access' }).click();
    const sheet = page.getByRole('dialog', { name: 'Issue VPN gateway access' });
    await sheet.getByRole('button', { name: 'Continue' }).click();
    await sheet.getByRole('button', { name: 'Continue' }).click();
    await sheet.getByLabel('Challenge').fill('wrong');
    await sheet.getByRole('button', { name: 'Issue certificate' }).click();

    const field = sheet.getByLabel('Challenge');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('');
    await expect(field).toHaveAccessibleDescription(/The certificate registration challenge is invalid\./);
    await expect(sheet.locator('[aria-current="step"]')).toHaveText('3Review');
});

test('the keyboard reaches Issue… and the sheet', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light');
    await keyboardReady(page);

    await page.getByRole('button', { name: 'Issue VPN gateway access' }).focus();
    await page.keyboard.press('Enter');

    const sheet = page.getByRole('dialog', { name: 'Issue VPN gateway access' });
    await expect(sheet.getByRole('heading', { name: 'Fill in the attributes' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(sheet.getByLabel('Device tag')).toBeFocused();
});

test('Reject… asks with the names, takes a comment and Escape closes the question', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light');
    await keyboardReady(page);

    await page.getByRole('button', { name: 'Reject S/MIME email' }).focus();
    await page.keyboard.press('Enter');

    const question = page.getByRole('dialog', { name: 'Reject the request for S/MIME email?' });
    await expect(question).toBeVisible();
    await expect(question).toContainText('jnovak asked for a new certificate in Corporate S/MIME. Rejecting ends the request.');
    await expect(question.getByLabel('Comment (optional)')).toHaveAccessibleDescription('ILM keeps the comment with the approval.');
    await expect(question.getByRole('button', { name: 'Reject' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question).toBeHidden();
    await expect(page.getByRole('button', { name: 'Reject S/MIME email' })).toBeFocused();
});

for (const os of ['macos', 'windows'] as const) {
    test(`on ${os} the question puts Cancel and Reject in the order of the system`, async ({ mount, page }) => {
        await open(page, mount, os, 'dark');
        await page.getByRole('button', { name: 'Reject S/MIME email' }).click();

        const names = await page.getByRole('dialog').getByRole('button').allTextContents();
        expect(names).toEqual(os === 'macos' ? ['Cancel', 'Reject'] : ['Reject', 'Cancel']);
    });
}

for (const os of ['macos', 'windows'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} Stop waiting… asks, red, in the order of the system`, async ({ mount, page }) => {
            await open(page, mount, os, scheme);
            await keyboardReady(page);

            await page.getByRole('button', { name: 'Stop waiting for S/MIME email' }).focus();
            await page.keyboard.press('Enter');

            const question = page.getByRole('dialog', { name: 'Stop waiting for S/MIME email?' });
            await expect(question).toContainText('ILM may still issue the certificate; it will not be installed here.');
            const names = await question.getByRole('button').allTextContents();
            expect(names).toEqual(os === 'macos' ? ['Keep waiting', 'Stop waiting'] : ['Stop waiting', 'Keep waiting']);
            const stop = question.getByRole('button', { name: 'Stop waiting' });
            await expect(stop).toBeFocused();
            expect(await stop.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(
                await question
                    .getByRole('button', { name: 'Keep waiting' })
                    .evaluate((element) => getComputedStyle(element).backgroundColor),
            );
            await page.keyboard.press('Escape');
            await expect(question).toBeHidden();
            await expect(page.getByRole('button', { name: 'Stop waiting for S/MIME email' })).toBeFocused();
        });
    }
}

test('Stop waiting sends the request and closes the question', async ({ mount, page }) => {
    const seen: unknown[] = [];
    await open(page, mount, 'macos', 'light', full(), { seen: (command, args) => command === 'stop_waiting' && seen.push(args) });
    await page.getByRole('button', { name: 'Stop waiting for Developer signing' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Stop waiting' }).click();

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect.poll(() => seen).toEqual([{ uuid: null, since: expect.any(Number) }]);
});

test('a refused rejection is shown in the question with the comment kept', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', full(), { refuseDecision: { kind: 'noLongerWaiting' } });
    await page.getByRole('button', { name: 'Reject S/MIME email' }).click();
    const question = page.getByRole('dialog');
    await question.getByLabel('Comment (optional)').fill('Not needed.');
    await question.getByRole('button', { name: 'Reject' }).click();

    await expect(question.getByRole('alert')).toHaveText('This request no longer waits for your decision.');
    await expect(question.getByLabel('Comment (optional)')).toHaveValue('Not needed.');
});

test('a refused approval is announced under the group', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', full(), { refuseDecision: { kind: 'refused', messages: ['Already decided.'] } });
    await page.getByRole('button', { name: 'Approve S/MIME email' }).click();

    await expect(page.getByRole('alert')).toHaveText('Already decided.');
});

test('the profiles the organization asks for come before the prepared certificates, with the hint, and Request… opens the wizard at its attributes', async ({
    mount,
    page,
}) => {
    await open(page, mount, 'windows', 'light', {
        ...full(),
        asked: [
            { uuid: 'ra-s', name: 'Servers' },
            { uuid: 'ra-m', name: 'Mail' },
        ],
    });

    await expect(
        page.getByText('2 waiting for your approval, 2 asked by your organization, 1 ready to issue, 2 in progress'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 }).nth(1)).toHaveText('Asked by your organization');
    const group = page.getByRole('region', { name: 'Asked by your organization' });
    await expect(group.getByText('Your organization asks you to request this certificate.')).toHaveCount(2);
    await expect(group.getByRole('button')).toHaveText(['Request…', 'Request…']);
    await group.getByRole('button', { name: 'Request Servers' }).click();

    const sheet = page.getByRole('dialog', { name: 'Request a certificate' });
    await expect(sheet.locator('[aria-current="step"]')).toHaveText('2Attributes');
});

test('the keyboard reaches Request… of an asked profile and a lone asked profile is not the empty page', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'dark', inventory({ asked: [{ uuid: 'ra-s', name: 'Servers' }] }));
    await keyboardReady(page);

    await expect(page.getByRole('heading', { name: 'Nothing to issue or follow' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Request Servers' }).focus();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('dialog', { name: 'Request a certificate' })).toBeVisible();
});
