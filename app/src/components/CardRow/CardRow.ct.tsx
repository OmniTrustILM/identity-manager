import { expect, test } from '@playwright/experimental-ct-react';
import { dress, longName, looks, shoot, style } from '../../../playwright/design';
import { CardRowStory } from '../../../playwright/parts';
import { keyboardReady } from '../../../playwright/focus';

for (const look of looks) {
    test(`card row on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
        await dress(page, look);
        await mount(<CardRowStory />);

        const name = page.getByText(longName);
        const cut = await name.evaluate((element) => ({
            over: element.scrollWidth > element.clientWidth,
            overflow: getComputedStyle(element).textOverflow,
        }));
        expect(cut).toEqual({ over: true, overflow: 'ellipsis' });
        await expect(name).toHaveAttribute('title', longName);

        const trailing = page.getByText('Expires in 730 days').last();
        const height = (await trailing.boundingBox())?.height ?? 0;
        expect(height).toBeLessThan(Number.parseFloat(await style(trailing, 'line-height')) * 1.5);
        await shoot(page, 'card-row', look);
    });
}

test('Tab reaches a selectable row, which shows a focus ring and is selected with Enter', async ({ mount, page }) => {
    await dress(page, { os: 'macos', scheme: 'light' });
    await mount(<CardRowStory />);
    await keyboardReady(page);

    await page.keyboard.press('Tab');
    const second = page.getByRole('button').first();
    const long = page.getByRole('button').last();
    await expect(second).toBeFocused();
    expect(await style(second, 'outline-style')).not.toBe('none');
    await page.keyboard.press('Tab');
    await expect(long).toBeFocused();
    await expect(long).not.toHaveAttribute('aria-current');
    await page.keyboard.press('Enter');
    await expect(long).toHaveAttribute('aria-current', 'true');
    await expect(second).not.toHaveAttribute('aria-current');
});
