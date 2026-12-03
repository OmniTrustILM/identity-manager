import { expect, test } from '@playwright/experimental-ct-react';
import { dress, looks, shoot } from '../../../playwright/design';
import { StatusDotStory } from '../../../playwright/parts';

for (const look of looks) {
    test(`status dot on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
        await dress(page, look);
        await mount(<StatusDotStory />);

        const dots = page.locator('[aria-hidden="true"]');
        await expect(dots).toHaveCount(5);
        const box = await dots.first().boundingBox();
        expect(box?.width).toBe(box?.height);
        const colours = await dots.evaluateAll((all) => all.map((dot) => getComputedStyle(dot).backgroundColor));
        expect(new Set(colours).size).toBe(5);
        await shoot(page, 'status-dot', look);
    });
}
