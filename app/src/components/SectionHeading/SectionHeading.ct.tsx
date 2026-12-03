import { expect, test } from '@playwright/experimental-ct-react';
import { dress, looks, shoot } from '../../../playwright/design';
import { SectionHeadingStory } from '../../../playwright/parts';

for (const look of looks) {
    test(`section heading on ${look.os} in ${look.scheme}`, async ({ mount, page }) => {
        await dress(page, look);
        await mount(<SectionHeadingStory />);

        await expect(page.getByRole('heading', { level: 2, name: 'Certificate' })).toHaveCSS('font-weight', '600');
        await expect(page.getByRole('heading', { level: 3, name: 'Where it is kept' })).toBeVisible();
        await expect(page.getByText('Stored on this computer')).toBeVisible();
        await shoot(page, 'section-heading', look);
    });
}
