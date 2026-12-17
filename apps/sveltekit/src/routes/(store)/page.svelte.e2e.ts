import { expect, test } from '../../../tests/e2e/fixtures';

test('has expected h1', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('h1')).toBeVisible();
});
