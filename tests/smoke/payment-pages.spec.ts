import type { Page, Route } from '@playwright/test'
import { EVENT_ID, expect, signIn, stubApi, test } from './helpers'

/**
 * What a customer can do about an event that still owes money, or a PayMongo checkout they left
 * open. The server's numbers and payment states decide; the pages only show them.
 */

const TIERS = [
  { _id: 'tier-bread', code: 'BREAD', name: 'Bread', pricePhp: 5000, isEnabled: true },
  { _id: 'tier-butter', code: 'BUTTER', name: 'Butter', pricePhp: 6800, isEnabled: true },
  { _id: 'tier-both', code: 'BREAD_BUTTER', name: 'Bread + Butter', pricePhp: 10000, isEnabled: true },
]
const PACKS = [
  { _id: 'pack-small', name: 'Small pack', emailCredits: 100, pricePhp: 500, isEnabled: true },
  { _id: 'pack-large', name: 'Large pack', emailCredits: 300, pricePhp: 900, isEnabled: true },
]
const UNPAID = { fee: 9000, totalReceived: 0, balanceDue: 9000, isFullyPaid: false }
const PAID = { fee: 9000, totalReceived: 9000, balanceDue: 0, isFullyPaid: true }

const payment = (fields: object) => ({
  _id: 'pay-1',
  type: 'EVENT_CREATION_FEE',
  amount: 9000,
  transactionId: 'REF-1',
  proofOfPaymentURL: 'https://example.com/proof.png',
  provider: 'MANUAL',
  ...fields,
})

const eventRecord = (fields: object) => ({
  _id: EVENT_ID,
  eventName: 'Garden wedding',
  eventType: 'WEDDING',
  description: 'Planner event',
  venue: 'Manila',
  eventDate: '2030-06-01T00:00:00.000Z',
  status: 'ONGOING',
  priceTier: TIERS[2],
  tierPricePhp: 10000,
  paymentSummary: UNPAID,
  latestPayment: null,
  ...fields,
})

const json = (body: object) => (route: Route) => route.fulfill({ json: { success: true, status: 200, ...body } })

/** Signs in a customer whose only event is `event`. A function gives its state at each request. */
async function openWith(page: Page, event: object | (() => object), routes = {}) {
  await signIn(page)
  const current = () => (typeof event === 'function' ? event() : event)
  return stubApi(page, {
    routes: {
      'GET /user/events': route => json({ events: [current()] })(route),
      [`GET /events/${EVENT_ID}`]: (route: Route) => json({ event: current(), guestList: [] })(route),
      'GET /user/price-tiers': json({ tiers: TIERS }),
      ...routes,
    },
  })
}

/** PayMongo is off in the test build, so this turns it on in the page's own config. */
async function turnOnPaymongo(page: Page) {
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    const response = await route.fetch()
    const html = await response.text()
    expect(html).toContain('isPaymongoActivated:false')
    return route.fulfill({ response, body: html.replace('isPaymongoActivated:false', 'isPaymongoActivated:true') })
  })
}

test('a denied payment can be paid again, and says why it was denied', async ({ page }) => {
  await openWith(page, eventRecord({
    latestPayment: payment({ status: 'DENIED', denialReason: 'The receipt was unreadable.' }),
  }))
  await page.goto('/')
  await expect(page).toHaveURL(/\/user\/payment\?/)
  await expect(page.getByText('The receipt was unreadable.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Submit Proof of Payment' })).toBeEnabled()
})

test('a part-paid event asks for the rest', async ({ page }) => {
  await openWith(page, eventRecord({
    paymentSummary: { fee: 9000, totalReceived: 6500, balanceDue: 2500, isFullyPaid: false },
    latestPayment: payment({ status: 'APPROVED', amountReceived: 6500 }),
  }))
  await page.goto('/')
  await expect(page).toHaveURL(/\/user\/payment\?/)
  await expect(page.getByText('₱2,500')).toBeVisible()
  await expect(page.getByText('Php 2,500')).toBeVisible()
})

test('an existing event shows what it owes, with its package, discounts and date settled', async ({ page }) => {
  await openWith(page, eventRecord({}))
  await page.goto('/')
  await expect(page).toHaveURL(/eventDate=2030-06-01(&|$)/)
  await expect(page.getByText('Jun 1, 2030')).toBeVisible()
  await expect(page.getByText('Php 9,000')).toBeVisible()
  await expect(page.getByPlaceholder('Enter voucher code')).toHaveCount(0)

  await page.getByRole('button', { name: 'Edit Event' }).click()
  await expect(page.getByText('Target Event Date')).toBeVisible()
  await expect(page.getByText('Package Choice')).toHaveCount(0)
})

test('an old link with a full date still shows the date', async ({ page }) => {
  await openWith(page, eventRecord({}))
  await page.goto(`/user/payment?eventId=${EVENT_ID}&eventDate=2030-06-01T00:00:00.000Z`)
  await expect(page.getByText('Jun 1, 2030')).toBeVisible()
  await expect(page.getByText('Invalid Date')).toHaveCount(0)
})

test('a new event shows the live package prices', async ({ page }) => {
  await signIn(page)
  await stubApi(page, { routes: { 'GET /user/price-tiers': json({ tiers: TIERS }) } })
  await page.goto('/user/payment?package=butter&eventName=Party&eventDate=2030-06-01&venue=Manila')
  await expect(page.getByText('Php 6,800')).toBeVisible()
  await page.getByRole('button', { name: 'Edit Event' }).click()
  await expect(page.getByRole('dialog').getByText('₱6,800')).toBeVisible()
})

test('a proof must be a PNG or JPG', async ({ page }) => {
  await openWith(page, eventRecord({}))
  await page.goto('/')
  await expect(page.getByText('Supports PNG or JPG (screenshots or photos)')).toBeVisible()
  await expect(page.locator('input[type="file"]')).toHaveAttribute('accept', 'image/png,image/jpeg')
})

test('an unfinished PayMongo checkout is not shown as being verified', async ({ page }) => {
  await openWith(page, eventRecord({
    latestPayment: payment({ status: 'PENDING', provider: 'PAYMONGO', transactionId: 'cs_1' }),
  }))
  await page.goto('/')
  await expect(page).toHaveURL(/\/user\/payment\?/)
})

for (const [name, fields, scope] of [
  ['event fee', { type: 'EVENT_CREATION_FEE' }, `event-fee:${EVENT_ID}`],
  ['upgrade', { type: 'TIER_UPGRADE', upgrade: { targetTierId: { _id: 'tier-both', name: 'Bread + Butter' } } }, `upgrade:${EVENT_ID}:tier-both`],
  ['email credit', { type: 'EMAIL_CREDIT_PURCHASE', upgrade: { emailCreditPackageId: 'pack-small' } }, `email-credits:${EVENT_ID}:pack-small`],
] as const) {
  test(`the success page confirms a paid ${name} checkout and forgets its key`, async ({ page }) => {
    // The events list still shows the event as unpaid: the webhook may not have arrived yet.
    await openWith(page, eventRecord({}), {
      'GET /payments/checkout/cs_1': json({
        payment: payment({ ...fields, status: 'APPROVED', provider: 'PAYMONGO', event: EVENT_ID }),
        eventId: EVENT_ID,
      }),
    })
    const key = `bpb_paymongo_idempotency:${scope}`
    await page.addInitScript(item => sessionStorage.setItem(item, 'used-key'), key)
    await page.goto('/user/payment/success?checkout_id=cs_1')
    await expect(page.getByText('Payment successful')).toBeVisible()
    await expect(page).toHaveURL(/\/user\/payment\/success/)
    expect(await page.evaluate(item => sessionStorage.getItem(item), key)).toBeNull()
  })
}

test.describe('an open email credit checkout', () => {
  const pendingPayment = payment({
    status: 'PENDING', provider: 'PAYMONGO', type: 'EMAIL_CREDIT_PURCHASE', amount: 500, emailCreditPackageId: 'pack-small',
  })

  test('can be cancelled', async ({ page }) => {
    let open = true
    const calls = await openWith(
      page,
      () => eventRecord({ paymentSummary: PAID, pendingPayment: open ? pendingPayment : null }),
      {
        'GET /email-credit-packages': json({ packages: PACKS }),
        'POST /payments/pay-1/cancel': (route: Route) => {
          open = false
          return json({})(route)
        },
      },
    )
    await page.goto(`/event/email-credits?eventId=${EVENT_ID}`)
    await expect(page.getByText('Checkout not finished')).toBeVisible()
    await page.getByRole('button', { name: 'Cancel checkout' }).click()
    await expect(page.getByText('Checkout not finished')).toHaveCount(0)
    expect(calls.filter(call => call.url.endsWith('/payments/pay-1/cancel'))).toHaveLength(1)
  })

  test('can be continued or replaced by another package', async ({ page }) => {
    await turnOnPaymongo(page)
    const calls = await openWith(page, eventRecord({ paymentSummary: PAID, pendingPayment }), {
      'GET /email-credit-packages': json({ packages: PACKS }),
      'POST /email-credits/checkout-session': json({ checkoutUrl: '/faqs', checkoutId: 'cs_1', paymentId: 'pay-1' }),
    })
    const bought = () => calls
      .filter(call => call.url.includes('/email-credits/checkout-session'))
      .map(call => (call.body as { emailCreditPackageId: string }).emailCreditPackageId)

    await page.goto(`/event/email-credits?eventId=${EVENT_ID}`)
    await page.getByRole('button', { name: 'Continue to checkout' }).click()
    await expect(page).toHaveURL(/\/faqs/)
    expect(bought()).toEqual(['pack-small'])

    await page.goto(`/event/email-credits?eventId=${EVENT_ID}`)
    await page.getByRole('button', { name: 'Select Package' }).nth(1).click()
    await page.getByRole('button', { name: 'Proceed to checkout' }).click()
    await expect(page).toHaveURL(/\/faqs/)
    expect(bought()).toEqual(['pack-small', 'pack-large'])
  })
})

test('an open upgrade checkout can be cancelled, or replaced by another plan', async ({ page }) => {
  const plan = (tier: typeof TIERS[number], priceDifferencePhp: number) => ({
    tierId: tier._id, targetTierId: tier._id, name: tier.name, code: tier.code, pricePhp: tier.pricePhp,
    status: 'available', eligible: true, reason: null, priceDifferencePhp, emailCreditsDelta: 0,
    paymentSummary: { requiredAmount: priceDifferencePhp, totalReceived: 0, balanceDue: priceDifferencePhp, isFullyPaid: false },
  })
  const plans = [plan(TIERS[1]!, 1800), plan(TIERS[2]!, 5000)]
  let pendingUpgrade: object | null = {
    _id: 'pay-1', type: 'TIER_UPGRADE', status: 'PENDING', amount: 1800, provider: 'PAYMONGO',
    targetTierId: 'tier-butter', targetTierName: 'Butter',
  }
  await openWith(page, () => eventRecord({ priceTier: TIERS[0], paymentSummary: PAID, pendingPayment: pendingUpgrade }), {
    [`GET /events/${EVENT_ID}/tier-upgrade-options`]: (route: Route) => json({
      eventFullyPaid: true, pendingUpgrade, upgrades: plans, allPlans: plans,
      currentTier: { tierId: 'tier-bread', name: 'Bread', code: 'BREAD', pricePhp: 5000 },
    })(route),
    'POST /payments/pay-1/cancel': (route: Route) => {
      pendingUpgrade = null
      return json({})(route)
    },
  })
  await page.goto(`/event/upgrade?eventId=${EVENT_ID}`)
  await expect(page.getByText('Checkout not finished')).toBeVisible()

  await page.getByRole('button', { name: 'Upgrade to Bread + Butter' }).click()
  await expect(page.getByRole('button', { name: 'Submit Proof of Payment' })).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).last().click()

  await page.getByRole('button', { name: 'Cancel checkout' }).click()
  await expect(page.getByText('Checkout not finished')).toHaveCount(0)
})
