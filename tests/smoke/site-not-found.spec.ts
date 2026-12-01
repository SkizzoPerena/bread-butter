import { expect, stubApi, test } from './helpers'

const SITE = 'gone-and-forgotten'

test('a website that is gone shows the Bread + Butter not-found page, not an error', async ({ page }) => {
  await stubApi(page, {
    routes: {
      // What the server answers for a wrong name, or a site whose event was deleted.
      [`GET /guest/custom-site/site/${SITE}`]: route => route.fulfill({
        status: 404,
        json: { success: false, status: 404, message: 'Site not found.' },
      }),
    },
  })

  await page.goto(`/sites/${SITE}`)

  const notFound = page.getByTestId('website-not-found')
  await expect(notFound.getByRole('heading', { name: 'Website not found' })).toBeVisible()
  await expect(notFound.getByText(`/sites/${SITE}`)).toBeVisible()
  await expect(notFound.getByRole('link', { name: 'Visit Bread + Butter' })).toHaveAttribute('href', '/')
  await expect(page).toHaveTitle('Website not found | Bread + Butter')
  // Neither the general 404 page nor an error toast.
  await expect(page.getByText('Looks like this slice is missing')).toHaveCount(0)
  await expect(page.getByText('Could not load site')).toHaveCount(0)
})
