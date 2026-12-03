import { expect, test } from '@playwright/experimental-ct-react';
import { dress, fits, looks, shoot } from '../../../playwright/design';
import { keyboardReady } from '../../../playwright/focus';
import { ConfirmDialogStory } from '../../../playwright/stories';

const variants = [
    { name: 'plain', variant: 'plain', busy: false },
    { name: 'destructive', variant: 'destructive', busy: false },
    { name: 'field', variant: 'field', busy: false },
    { name: 'busy', variant: 'field', busy: true },
] as const;

for (const look of looks.filter(({ os }) => os !== 'linux')) {
    for (const { name, variant, busy } of variants) {
        test(`confirm dialog ${name} on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
            await page.setViewportSize({ width: 760, height: 480 });
            await dress(page, look);
            await mount(<ConfirmDialogStory platform={look.os} variant={variant} busy={busy} />);
            const dialog = page.getByRole('dialog');
            const buttons = dialog.getByRole('button');

            await expect(dialog).toHaveCSS('box-shadow', /rgba?\(.+\)/);
            await expect(dialog.getByRole('heading')).toHaveCSS('font-weight', '600');
            const { clipped, inViewport } = await fits(page, dialog);
            expect(clipped).toEqual([]);
            expect(inViewport).toBe(true);

            const order = await buttons.allTextContents();
            expect(order.at(look.os === 'macos' ? 0 : -1)).toBe('Cancel');
            if (!busy) {
                await expect(
                    dialog.getByRole('button', { name: variant === 'plain' ? 'Use this certificate' : 'Cancel', exact: true }),
                ).toBeFocused();
            }

            if (busy) {
                await expect(buttons.first()).toBeDisabled();
                await expect(buttons.last()).toBeDisabled();
            } else {
                await keyboardReady(page);
                for (let index = 0; index < order.length; index += 1) {
                    await buttons.nth(index).focus();
                    await page.keyboard.press('Shift+Tab');
                    await page.keyboard.press('Tab');
                    await expect(buttons.nth(index)).toBeFocused();
                    await expect(buttons.nth(index)).not.toHaveCSS('outline-style', 'none');
                    await expect(buttons.nth(index)).not.toHaveCSS('outline-width', '0px');
                }
            }
            await shoot(page, `confirm-${name}`, look);
        });
    }
}
