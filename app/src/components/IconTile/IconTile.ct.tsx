import { expect, test } from '@playwright/experimental-ct-react';
import { dress, looks, shoot, style } from '../../../playwright/design';
import { IconTileStory } from '../../../playwright/parts';

for (const look of looks) {
    test(`icon tile on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
        await dress(page, look);
        await mount(<IconTileStory />);

        const tiles = page.locator('[data-size]');
        await expect(tiles).toHaveCount(15);
        const row = await tiles.first().boundingBox();
        const large = await tiles.nth(9).boundingBox();
        const small = await tiles.last().boundingBox();
        expect(row?.width).toBe(row?.height);
        expect(large?.width).toBe(large?.height);
        expect(small?.width).toBe(small?.height);
        expect(large?.width).toBeGreaterThan(row?.width ?? 0);
        expect(small?.width).toBeLessThan(row?.width ?? 0);
        expect(Number.parseFloat(await style(tiles.first(), 'border-top-left-radius'))).toBeGreaterThan(0);
        await expect(tiles.first().locator('svg')).toBeVisible();
        await shoot(page, 'icon-tile', look);
    });
}
