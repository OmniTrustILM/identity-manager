import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';

export const looks = (['macos', 'windows', 'linux'] as const).flatMap((os) =>
    (['light', 'dark'] as const).map((scheme) => ({ os, scheme })),
);
type Look = (typeof looks)[number];

export async function dress(page: Page, { os, scheme }: Look) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.evaluate((system) => {
        document.documentElement.dataset.os = system;
    }, os);
}

/** Saves a screenshot when DESIGN_SHOTS names a folder. */
export async function shoot(page: Page, part: string, { os, scheme }: Look) {
    const folder = process.env.DESIGN_SHOTS;
    if (folder) {
        mkdirSync(folder, { recursive: true });
        await page.screenshot({ path: `${folder}/${part}-${os}-${scheme}.png` });
    }
}

export const style = (locator: Locator, property: string) =>
    locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

export const longName = 'im-contractor-with-a-name-that-keeps-going-and-going-until-it-no-longer-fits-in-the-list-at-all';
export const longTitle = 'im-contractor-with-a-title-that-is-long-enough-to-have-to-wrap-onto-a-second-line';
export const issuer = 'CN=DemoClientSubCA_2307RSA, O=3Key Company s.r.o.';
export const unbroken = 'F'.repeat(120);

/**
 * Whether a dialog sits inside the viewport and none of its buttons or fields sticks out of it: across always, and
 * from top to bottom unless the control is in a part of the dialog that scrolls.
 */
export async function fits(page: Page, dialog: Locator) {
    return dialog.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const scrolls = (control: Element) => {
            for (let node = control.parentElement; node && node !== element; node = node.parentElement) {
                if (getComputedStyle(node).overflowY === 'auto' && node.scrollHeight > node.clientHeight + 1) {
                    return true;
                }
            }
            return false;
        };
        const outside = (control: Element) => {
            const inner = control.getBoundingClientRect();
            const across = inner.left < box.left - 1 || inner.right > box.right + 1;
            return across || (!scrolls(control) && (inner.top < box.top - 1 || inner.bottom > box.bottom + 1));
        };
        const clipped = [...element.querySelectorAll('button, input, select, textarea')]
            .filter((control) => control.getBoundingClientRect().width > 0 && outside(control))
            .map((control) => control.textContent || control.getAttribute('name') || control.id);
        const inViewport = box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
        return { clipped, inViewport };
    });
}
