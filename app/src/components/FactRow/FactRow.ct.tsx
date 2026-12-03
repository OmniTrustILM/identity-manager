import { expect, test } from '@playwright/experimental-ct-react';
import { dress, looks, shoot, style } from '../../../playwright/design';
import { FactRowStory } from '../../../playwright/parts';

for (const look of looks) {
    test(`fact row on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
        await dress(page, look);
        await mount(<FactRowStory />);

        const label = await page.locator('dt').first().boundingBox();
        const value = await page.locator('dd').first().boundingBox();
        const lineHeight = Number.parseFloat(await style(page.locator('dd').first(), 'line-height'));
        expect(value?.height).toBeGreaterThan(lineHeight * 1.5);
        expect(value?.x).toBeGreaterThan((label?.x ?? 0) + (label?.width ?? 0));
        const long = page.locator('dd').last();
        expect(await long.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await shoot(page, 'fact-row', look);
    });
}
