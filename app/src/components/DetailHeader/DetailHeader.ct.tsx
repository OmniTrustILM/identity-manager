import { expect, test } from '@playwright/experimental-ct-react';
import { dress, longTitle, looks, shoot } from '../../../playwright/design';
import { DetailHeaderStory } from '../../../playwright/parts';

for (const look of looks) {
    test(`detail header on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
        await dress(page, look);
        await mount(<DetailHeaderStory />);

        const heading = page.getByRole('heading', { level: 2, name: longTitle });
        const wrapped = await heading.boundingBox();
        const single = await page.getByRole('heading', { name: 'im-contractor-rr-sw' }).boundingBox();
        expect(wrapped?.height).toBeGreaterThan(single?.height ?? 0);
        expect(await heading.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await expect(page.getByText('Managed by ILM')).toBeVisible();
        await shoot(page, 'detail-header', look);
    });
}
