import { expect, test } from '@playwright/experimental-ct-react';
import { dress, looks, shoot, style } from '../../../playwright/design';
import { StatusPillStory } from '../../../playwright/parts';

for (const look of looks) {
    test(`status pill on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
        await dress(page, look);
        await mount(<StatusPillStory />);

        const pills = page.getByText('Expires in 12 days');
        await expect(pills).toHaveCount(5);
        for (const pill of await pills.all()) {
            const box = await pill.boundingBox();
            expect(Number.parseFloat(await style(pill, 'border-top-left-radius'))).toBeGreaterThanOrEqual((box?.height ?? 0) / 2);
            expect(await style(pill, 'white-space')).toBe('nowrap');
        }
        await shoot(page, 'status-pill', look);
    });
}
