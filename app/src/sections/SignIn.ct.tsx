import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from '@playwright/test';
import { dress, fits, looks, shoot } from '../../playwright/design';
import { keyboardReady } from '../../playwright/focus';
import { SignInStory } from '../../playwright/stories';
import type { CertificateChoice, Platform, ProviderChoice, SessionView } from '../bridge';

type Scheme = 'light' | 'dark';
type Idle = Extract<SessionView, { state: 'signedOut' }>;

const idle: Idle = { state: 'signedOut', address: 'ilm.example.com', locked: false, problem: null, again: false };
const managed: Idle = { ...idle, locked: true };
const failed: Idle = { ...idle, problem: 'This ILM does not publish how to sign in' };
const providers: ProviderChoice[] = [
    { id: '0', name: 'Company SSO' },
    { id: '1', name: 'Microsoft Entra ID' },
    { id: '2', name: 'Okta' },
];

const accents: Record<Platform, Record<Scheme, string>> = {
    macos: { light: 'rgb(0, 122, 255)', dark: 'rgb(10, 132, 255)' },
    windows: { light: 'rgb(0, 95, 184)', dark: 'rgb(96, 205, 255)' },
    linux: { light: 'rgb(53, 132, 228)', dark: 'rgb(53, 132, 228)' },
};

const certificateEntry: ProviderChoice = { id: 'certificate', name: 'Certificate on this computer' };
const alex: CertificateChoice = {
    fingerprint: '3F:A2:9C:01',
    subject: 'Alex Morgan',
    issuer: 'Example Client CA',
    notAfter: Date.UTC(2027, 2, 14, 12),
    remembered: false,
    ilmSignIn: false,
};
const second: CertificateChoice = {
    ...alex,
    fingerprint: 'AA:BB:CC:DD',
    subject: 'alex.morgan@example.com',
    notAfter: Date.UTC(2026, 8, 2, 12),
};
const third: CertificateChoice = { ...alex, fingerprint: '11:22:33:44', subject: 'Build agent 07', notAfter: Date.UTC(2028, 0, 21, 12) };
const several: CertificateChoice[] = [alex, { ...second, remembered: true }, third];

type Story = {
    view: Idle;
    providers?: ProviderChoice[];
    refuse?: string;
    certificates?: CertificateChoice[];
    refuseCertificate?: string;
    again?: ProviderChoice[];
};

const width = 520;
// The frames of Windows include the title bar of the system, which is not the page's.
const titleBar = 32;

async function open(
    page: Page,
    mount: (component: React.ReactElement) => Promise<Locator>,
    os: Platform,
    scheme: Scheme,
    story: Story = { view: idle },
    height = 460,
) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await page.evaluate((system) => {
        document.documentElement.dataset.os = system;
    }, os);
    await mount(<SignInStory platform={os} {...story} />);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** No sideways scroll, nothing below the window, every control inside the content. */
async function fitsWindow(page: Page, height: number) {
    const { clipped, inViewport } = await fits(page, page.getByRole('main'));
    expect(clipped).toEqual([]);
    const tall = await page.getByRole('main').evaluate((main) => main.getBoundingClientRect().height);
    expect(inViewport).toBe(true);
    expect(tall).toBeLessThanOrEqual(height + 1);
    const sizes = await page.evaluate(() => ({
        across: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        down: document.documentElement.scrollHeight - window.innerHeight,
    }));
    expect(sizes.across).toBeLessThanOrEqual(0);
    expect(sizes.down).toBeLessThanOrEqual(0);
    expect(height).toBeGreaterThan(0);
}

const refused = 'ILM does not know this certificate. It must be your sign-in certificate in ILM.';
const withCertificate = [...providers, certificateEntry];

type State = {
    name: string;
    height: number;
    story: Story;
    reach: (page: Page) => Promise<void>;
    heading: string;
    buttons: string[];
};

const proceed = async (page: Page) => {
    await page.getByRole('button', { name: 'Continue' }).click();
};

const states: State[] = [
    {
        name: 'connect',
        height: 380,
        story: { view: idle },
        reach: async () => undefined,
        heading: 'Connect to your ILM',
        buttons: ['Continue'],
    },
    {
        name: 'connect-error',
        height: 380,
        story: { view: failed },
        reach: async () => undefined,
        heading: 'Connect to your ILM',
        buttons: ['Continue'],
    },
    { name: 'welcome', height: 380, story: { view: managed }, reach: async () => undefined, heading: 'Welcome', buttons: ['Sign in'] },
    {
        name: 'choose-provider',
        height: 420,
        story: { view: idle, providers },
        reach: proceed,
        heading: 'Choose how to sign in',
        buttons: ['Company SSO', 'Microsoft Entra ID', 'Okta', 'Back'],
    },
    {
        name: 'choose-provider-certificate',
        height: 470,
        story: { view: idle, providers: withCertificate },
        reach: proceed,
        heading: 'Choose how to sign in',
        buttons: ['Company SSO', 'Microsoft Entra ID', 'Okta', 'Certificate on this computer', 'Back'],
    },
    {
        name: 'waiting',
        height: 380,
        story: { view: idle, providers },
        reach: async (page) => {
            await proceed(page);
            await page.getByRole('button', { name: 'Company SSO' }).click();
        },
        heading: 'Continue in your browser',
        buttons: ['Open the browser again', 'Cancel'],
    },
    {
        name: 'choose-certificate-one',
        height: 380,
        story: { view: idle, providers: [certificateEntry], certificates: [alex], refuseCertificate: refused },
        reach: async (page) => {
            await proceed(page);
            await expect(page.getByRole('alert')).toHaveText(refused);
        },
        heading: 'Choose a certificate',
        buttons: ['Sign in', 'Back'],
    },
    {
        name: 'choose-certificate',
        height: 460,
        story: { view: idle, providers: [certificateEntry], certificates: several },
        reach: proceed,
        heading: 'Choose a certificate',
        buttons: ['Sign in', 'Back'],
    },
    {
        name: 'waiting-certificate',
        height: 380,
        story: { view: idle, providers: [certificateEntry], certificates: several },
        reach: async (page) => {
            await proceed(page);
            await page.getByRole('button', { name: 'Sign in' }).click();
        },
        heading: 'Signing in with your certificate',
        buttons: ['Cancel'],
    },
    {
        name: 'certificate-error',
        height: 440,
        story: { view: idle, providers: [certificateEntry], certificates: [alex, second], refuseCertificate: refused },
        reach: async (page) => {
            await proceed(page);
            await page.getByRole('radio').nth(1).check();
            await page.getByRole('button', { name: 'Sign in' }).click();
            await expect(page.getByRole('alert')).toHaveText(refused);
        },
        heading: 'Choose a certificate',
        buttons: ['Sign in', 'Back'],
    },
    {
        name: 'ended',
        height: 380,
        story: { view: { ...idle, again: true, problem: null } },
        reach: async () => undefined,
        heading: 'Signed out',
        buttons: ['Sign in again'],
    },
];

for (const look of looks.filter(({ os }) => os !== 'linux')) {
    for (const state of states) {
        test(`on ${look.os} in ${look.scheme} ${state.name} fits the window`, async ({ mount, page }) => {
            const height = look.os === 'windows' ? state.height - titleBar : state.height;
            await open(page, mount, look.os, look.scheme, state.story, height);
            await state.reach(page);

            await expect(page.getByRole('heading', { level: 1, name: state.heading })).toBeVisible();
            await expect(page.getByRole('button')).toHaveText(state.buttons);
            await dress(page, look);
            await fitsWindow(page, height);
            await shoot(page, `signin-${state.name}`, look);
        });
    }
}

test('on macOS the main step is at the right and the others at the left, on Windows they follow each other from the right', async ({
    mount,
    page,
}) => {
    await open(page, mount, 'macos', 'light', { view: idle, providers: [certificateEntry], certificates: several });
    await proceed(page);
    const place = async (name: string) => (await page.getByRole('button', { name }).boundingBox())?.x ?? 0;
    expect(await place('Back')).toBeLessThan(await place('Sign in'));

    await page.evaluate(() => {
        document.documentElement.dataset.os = 'windows';
    });
    expect(await place('Sign in')).toBeLessThan(await place('Back'));
});

test('the keyboard alone goes through Connect, Choose provider and Waiting', async ({ mount, page }) => {
    await open(page, mount, 'linux', 'light', { view: { ...idle, address: null }, providers });
    await keyboardReady(page);
    const field = page.getByRole('textbox', { name: 'ILM address' });
    await expect(field).toBeFocused();

    await page.keyboard.type('ilm.example.com');
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { level: 1, name: 'Choose how to sign in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Company SSO' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Microsoft Entra ID' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { level: 1, name: 'Continue in your browser' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open the browser again' })).toBeFocused();
    await expect(page.getByRole('status')).toHaveText('Finish signing in with Microsoft Entra ID, then return to this window.');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Space');

    await expect(page.getByRole('heading', { level: 1, name: 'Choose how to sign in' })).toBeVisible();
});

test('on Welcome Enter signs in at once: focus is on Sign in, not in the locked address', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', { view: managed, providers });
    await keyboardReady(page);

    await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Choose how to sign in' })).toBeVisible();
});

test('on Welcome a failed sign-in gives the focus back to Sign in, so Enter tries again', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', { view: managed, refuse: 'Cannot reach ilm.example.com.' });
    await keyboardReady(page);

    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toHaveText('Cannot reach ilm.example.com.');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
});

test('Continue stays unavailable until there is an address, and the field is named for a screen reader', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', { view: { ...idle, address: null } });

    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await page.getByRole('textbox', { name: 'ILM address' }).fill('ilm.example.com');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test('a refused address is shown under the field and the person can try again', async ({ mount, page }) => {
    await open(page, mount, 'macos', 'light', { view: idle, refuse: 'The address must start with https://' });

    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('alert')).toHaveText('The address must start with https://');
    await page.getByRole('textbox', { name: 'ILM address' }).fill('ilm.example.org');
    await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the keyboard alone chooses a certificate, signs in and cancels', async ({ mount, page }) => {
    await open(page, mount, 'linux', 'light', {
        view: { ...idle, address: null },
        providers: [...providers, certificateEntry],
        certificates: several,
    });
    await keyboardReady(page);
    await page.keyboard.type('ilm.example.com');
    await page.keyboard.press('Enter');

    await expect(page.getByRole('button', { name: 'Company SSO' })).toBeFocused();
    for (let step = 0; step < 3; step++) {
        await page.keyboard.press('Tab');
    }
    await expect(page.getByRole('button', { name: 'Certificate on this computer' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { level: 1, name: 'Choose a certificate' })).toBeVisible();
    const radios = page.getByRole('radio');
    await expect(radios.nth(1)).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(radios.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(radios.nth(2)).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { level: 1, name: 'Signing in with your certificate' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Space');

    await expect(page.getByRole('heading', { level: 1, name: 'Choose a certificate' })).toBeVisible();
});

test('Back from the list of certificates returns to Choose provider', async ({ mount, page }) => {
    await open(page, mount, 'linux', 'light', { view: idle, providers: [...providers, certificateEntry], certificates: several });
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Certificate on this computer' }).click();
    await page.getByRole('button', { name: 'Back' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Choose how to sign in' })).toBeVisible();
});

test('a single certificate on this computer is used without asking', async ({ mount, page }) => {
    await open(page, mount, 'linux', 'light', { view: idle, providers: [certificateEntry], certificates: [alex] });
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Signing in with your certificate' })).toBeVisible();
});

const ended: Idle = { ...idle, problem: 'Your sign-in has ended.', again: true };

for (const os of ['macos', 'windows', 'linux'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
        test(`on ${os} in ${scheme} an ended sign-in shows the problem and Sign in again as the accent button`, async ({ mount, page }) => {
            await open(page, mount, os, scheme, { view: ended });

            await expect(page.getByRole('heading', { name: 'Signed out' })).toBeVisible();
            await expect(page.getByRole('alert')).toHaveText('Your sign-in has ended.');
            const again = page.getByRole('button', { name: 'Sign in again' });
            await expect(again).toBeFocused();
            await expect(again).toHaveCSS('background-color', accents[os][scheme]);
        });
    }
}

test('the keyboard alone repeats the sign-in, and a choice that comes back is made with the keyboard', async ({ mount, page }) => {
    await open(page, mount, 'windows', 'light', { view: ended, again: providers });
    await keyboardReady(page);

    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { name: 'Choose how to sign in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Company SSO' })).toBeFocused();
});

test('a refusal of Sign in again is announced', async ({ mount, page }) => {
    await open(page, mount, 'linux', 'light', { view: ended, refuse: 'Unlock Identity Manager first.' });

    await page.getByRole('button', { name: 'Sign in again' }).click();

    await expect(page.getByRole('alert')).toHaveText('Unlock Identity Manager first.');
});
