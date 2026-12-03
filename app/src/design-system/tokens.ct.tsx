import { expect, test } from '@playwright/experimental-ct-react';

type Os = 'macos' | 'windows' | 'linux';
type Scheme = 'light' | 'dark';

const expected = {
    macos: {
        font: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif',
        radius: '6px',
        control: '28px',
        light: { surface: '#FFFFFF', sidebar: '#ECECEC', text: '#000000D9' },
        dark: { surface: '#1E1E1E', sidebar: '#2A2A2A', text: '#FFFFFFD9' },
    },
    windows: {
        font: '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
        radius: '4px',
        control: '32px',
        light: { surface: '#FBFBFB', sidebar: '#F3F3F3', text: '#1A1A1A' },
        dark: { surface: '#272727', sidebar: '#202020', text: '#FFFFFF' },
    },
    linux: {
        font: 'Cantarell, "Adwaita Sans", system-ui, sans-serif',
        radius: '6px',
        control: '34px',
        light: { surface: '#FAFAFB', sidebar: '#EBEBED', text: '#323232' },
        dark: { surface: '#222226', sidebar: '#2E2E32', text: '#FFFFFF' },
    },
} as const;

const perSystemTokens = [
    'font-family',
    'font-size-body',
    'font-size-caption',
    'font-size-title',
    'font-size-large-title',
    'radius-control',
    'radius-window',
    'control-height',
    'focus-width',
    'focus-offset',
    'font-size-title2',
    'size-tile',
    'size-tile-large',
    'radius-tile',
    'radius-tile-large',
    'radius-panel',
    'size-dot',
    'size-label-column',
    ...[
        'surface',
        'sidebar',
        'sidebar-tint',
        'titlebar',
        'text-primary',
        'text-secondary',
        'text-tertiary',
        'separator',
        'accent',
        'accent-text',
        'row-hover',
        'row-current',
        'focus-ring',
        'status-fine',
        'status-attention',
        'status-attention-text',
        'status-wait',
        'status-bad',
        'panel',
        'panel-edge',
        'accent-tint',
        'status-fine-tint',
        'status-attention-tint',
        'status-wait-tint',
        'status-bad-tint',
        'pill-accent',
        'pill-fine',
        'pill-attention',
        'pill-wait',
        'pill-bad',
    ].map((name) => `color-${name}`),
].map((name) => `--im-${name}`);

const globalTokens = ['space-0', 'radius-pill', 'font-weight-semibold', 'size-tile-icon', 'size-tile-icon-large', 'icon-size-small'].map(
    (name) => `--im-${name}`,
);

const systems = Object.keys(expected) as Os[];
const schemes: Scheme[] = ['light', 'dark'];

// A colour as [r, g, b, alpha to two places]: engines serialise alpha differently.
function channels(colour: string): number[] {
    const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(colour);
    if (hex?.[1]) {
        const value = Number.parseInt(hex[1], 16);
        const alpha = hex[2] ? Number.parseInt(hex[2], 16) / 255 : 1;
        return [value >> 16, (value >> 8) & 255, value & 255, Math.round(alpha * 100) / 100];
    }
    const [r = 0, g = 0, b = 0, a = 1] = (colour.match(/[\d.]+/g) ?? []).map(Number);
    return [r, g, b, Math.round(a * 100) / 100];
}

// Chromium serialises BlinkMacSystemFont, an alias of system-ui, as system-ui.
const plain = (family: string) =>
    family
        .replace(/["']/g, '')
        .split(',')
        .map((name) => name.trim())
        .join(',')
        .replace('BlinkMacSystemFont', 'system-ui');

const cases: { os: Os; media: Scheme; theme: Scheme | null; shown: Scheme }[] = systems.flatMap((os) => [
    { os, media: 'light', theme: null, shown: 'light' },
    { os, media: 'dark', theme: null, shown: 'dark' },
    { os, media: 'dark', theme: 'light', shown: 'light' },
    { os, media: 'light', theme: 'dark', shown: 'dark' },
]);

for (const { os, media, theme, shown } of cases) {
    const forced = theme ? ` with data-theme=${theme}` : '';
    test(`${os} shows ${shown} tokens for a ${media} system${forced}`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: media });
        await page.evaluate(
            ({ system, override }) => {
                document.documentElement.dataset.os = system;
                if (override) {
                    document.documentElement.dataset.theme = override;
                } else {
                    delete document.documentElement.dataset.theme;
                }
            },
            { system: os, override: theme },
        );
        await mount(
            <div data-testid="probe" className="h-control rounded-control bg-surface font-sans text-primary">
                <nav className="bg-sidebar">Sidebar</nav>
            </div>,
        );

        const style = await page.getByTestId('probe').evaluate((element) => {
            const computed = getComputedStyle(element);
            const sidebar = getComputedStyle(element.querySelector('nav') as Element);
            return {
                font: computed.fontFamily,
                radius: computed.borderTopLeftRadius,
                height: computed.height,
                surface: computed.backgroundColor,
                text: computed.color,
                sidebar: sidebar.backgroundColor,
            };
        });
        const want = expected[os];

        expect(plain(style.font)).toBe(plain(want.font));
        expect(style.radius).toBe(want.radius);
        expect(style.height).toBe(want.control);
        expect(channels(style.surface)).toEqual(channels(want[shown].surface));
        expect(channels(style.sidebar)).toEqual(channels(want[shown].sidebar));
        expect(channels(style.text)).toEqual(channels(want[shown].text));
    });
}

for (const os of systems) {
    for (const scheme of schemes) {
        test(`${os} defines every per-system token in ${scheme}`, async ({ page, mount }) => {
            await page.emulateMedia({ colorScheme: scheme });
            await page.evaluate((system) => {
                document.documentElement.dataset.os = system;
            }, os);
            await mount(<div />);

            const missing = await page.evaluate(
                (names) => names.filter((name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() === ''),
                [...perSystemTokens, ...globalTokens],
            );

            expect(missing).toEqual([]);
        });
    }
}

// Runs in the page. Each background is a stack of colour tokens laid over one another;
// the lowest layer is opaque, so the stack composites to a solid colour. Returns the worst ratio per text token.
type ContrastPair = { text: string; backgrounds: string[][] };

function worstContrast(pairs: ContrastPair[]): Record<string, number> {
    const root = getComputedStyle(document.documentElement);
    const read = (name: string) => {
        const probe = document.createElement('i');
        probe.style.color = root.getPropertyValue(`--im-color-${name}`);
        document.body.append(probe);
        const [r = 0, g = 0, b = 0, a = 1] = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? []).map(Number);
        probe.remove();
        return { rgb: [r, g, b], a };
    };
    const luminance = (rgb: number[]) => {
        const [r = 0, g = 0, b = 0] = rgb.map((value) => {
            const channel = value / 255;
            return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const composite = (layers: string[]) =>
        layers.reduce<number[]>(
            (below, name) => {
                const { rgb, a } = read(name);
                return rgb.map((value, index) => value * a + (below[index] ?? 0) * (1 - a));
            },
            [0, 0, 0],
        );
    const ratios: Record<string, number> = {};
    for (const { text, backgrounds } of pairs) {
        const foreground = luminance(read(text).rgb);
        ratios[text] = Math.min(
            ...backgrounds.map((layers) => {
                const background = luminance(composite(layers));
                return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
            }),
        );
    }
    return ratios;
}

const grounds = ['surface', 'card', 'panel'];
const tints = ['accent-tint', 'status-fine-tint', 'status-attention-tint', 'status-wait-tint', 'status-bad-tint'];
const pills = [
    ['pill-accent', 'accent-tint'],
    ['pill-fine', 'status-fine-tint'],
    ['pill-attention', 'status-attention-tint'],
    ['pill-wait', 'status-wait-tint'],
    ['pill-bad', 'status-bad-tint'],
] as const;

const contrastPairs: ContrastPair[] = [
    {
        text: 'text-primary',
        backgrounds: [...grounds.map((ground) => [ground]), ...grounds.flatMap((ground) => tints.map((tint) => [ground, tint]))],
    },
    ...pills.map(([text, tint]) => ({ text, backgrounds: grounds.map((ground) => [ground, tint]) })),
];

for (const os of systems) {
    for (const scheme of schemes) {
        test(`${os} ${scheme} fine and bad text keep 4.5:1 on the surface and on hovered and current rows`, async ({ page, mount }) => {
            await page.emulateMedia({ colorScheme: scheme });
            await page.evaluate((system) => {
                document.documentElement.dataset.os = system;
            }, os);
            await mount(<div />);

            const worst = await page.evaluate(worstContrast, [
                { text: 'status-fine', backgrounds: [['surface'], ['surface', 'row-hover'], ['surface', 'row-current']] },
                { text: 'status-bad', backgrounds: [['surface'], ['surface', 'row-hover'], ['surface', 'row-current']] },
            ]);

            expect(worst['status-fine']).toBeGreaterThanOrEqual(4.5);
            expect(worst['status-bad']).toBeGreaterThanOrEqual(4.5);
        });

        test(`${os} ${scheme} primary text and pill labels keep 4.5:1 on cards, panels and tints`, async ({ page, mount }) => {
            await page.emulateMedia({ colorScheme: scheme });
            await page.evaluate((system) => {
                document.documentElement.dataset.os = system;
            }, os);
            await mount(<div />);

            const worst = await page.evaluate(worstContrast, contrastPairs);

            const low = Object.entries(worst).filter(([, ratio]) => ratio < 4.5);
            expect(low).toEqual([]);
        });
    }
}
