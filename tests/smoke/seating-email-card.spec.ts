import { createHash, randomBytes } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { GATHERING_ID, expect, test } from './helpers'
import { openGuestsPage, openInvitationPage, png } from './seating-fixtures'

const API = `/gatherings/${GATHERING_ID}`

const saved = {
  _id: GATHERING_ID,
  name: 'Damson supper',
  venue: 'The Hall',
  eventDate: '2030-01-01T00:00:00.000Z',
  status: 'ACTIVE',
  tables: [],
  invitationMessage: 'Come eat with us.',
}

// A card taken before the invitation last changed. The email skips it.
const staleDesign = {
  mode: 'MAKER',
  templateId: 'birthday',
  headline: 'Ana turns 30',
  paletteName: 'Cabernet',
  cardImageUrl: 'https://files.example.com/old-card.jpg',
  cardSourceHash: 'taken-before-the-last-change',
}

const DESIGN_KEYS = ['mode', 'requestLine', 'headline', 'eventTime', 'deadlineText', 'paletteName', 'typographyName',
  'accentColor', 'bannerImageUrl', 'templateId', 'headerLabel', 'hostName', 'primaryName', 'scheduleType',
  'ceremonyTitle', 'ceremonyTime', 'ceremonyVenue', 'receptionTitle', 'receptionTime', 'receptionVenue',
  'celebrationTitle', 'ctaText']

/** The backend's fingerprint of what a Jam card shows (jamCardSource in invitation_card.util.js). */
function backendCardHash(gathering: typeof saved, design: Record<string, unknown>) {
  const text = (value: unknown) => (value == null ? '' : String(value).trim())
  const source = [
    text(gathering.name),
    text(gathering.venue),
    new Date(gathering.eventDate).toISOString(),
    text(gathering.invitationMessage),
    DESIGN_KEYS.map(key => text(design[key])),
    ...(design.invertColors ? ['inverted'] : []),
  ]
  return createHash('sha256').update(JSON.stringify(source)).digest('hex')
}

/** Random pixels don't compress, so this is a PNG of several megabytes, like a phone photo. */
function bigNoisyPng(width = 1200, height = 900) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc32 = (buffer: Buffer) => {
    let crc = 0xffffffff
    for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
    return (crc ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // RGB
  const rows = Buffer.concat(Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), randomBytes(width * 3)])))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

test('a big banner photo is shrunk to a small JPEG before it uploads', async ({ page }) => {
  const uploads: { contentType: string, bytes: number }[] = []
  await openInvitationPage(page, {
    routes: {
      [`PATCH ${API}/invitation/images/banner`]: (route) => {
        const body = route.request().postDataBuffer() ?? Buffer.alloc(0)
        uploads.push({
          contentType: body.includes(Buffer.from('Content-Type: image/jpeg')) ? 'image/jpeg' : 'other',
          bytes: body.length,
        })
        return route.fulfill({
          json: { success: true, status: 200, gathering: { ...saved, invitationDesign: { bannerImageUrl: 'https://files.example.com/banner.jpg' } } },
        })
      },
    },
  })
  const photo = bigNoisyPng()
  expect(photo.length).toBeGreaterThan(3 * 1024 * 1024)

  await page.locator('input[type="file"]').setInputFiles(png(photo, 'banner.png'))

  await expect.poll(() => uploads.length).toBe(1)
  expect(uploads[0]!.contentType).toBe('image/jpeg')
  expect(uploads[0]!.bytes).toBeLessThan(600 * 1024)
})

test('changing the banner retakes the email card from the saved invitation', async ({ page }) => {
  // No headline or message yet, so the page opens on the editor rather than the published view.
  const draft = { ...saved, invitationMessage: '' }
  const draftDesign = { ...staleDesign, headline: '' }
  const calls = await openInvitationPage(page, {
    gathering: { ...draft, invitationDesign: draftDesign },
    routes: {
      [`PATCH ${API}/invitation/images/banner`]: route => route.fulfill({
        json: {
          success: true,
          status: 200,
          gathering: { ...draft, invitationDesign: { ...draftDesign, bannerImageUrl: 'https://files.example.com/banner.jpg' } },
        },
      }),
      [`PATCH ${API}/invitation/images/card`]: route => route.fulfill({
        json: { success: true, status: 200, gathering: { ...draft, invitationDesign: { ...draftDesign, cardImageUrl: 'https://files.example.com/new-card.jpg' } } },
      }),
    },
  })

  // The card picture embeds the banner, so it has to load.
  await page.route('https://files.example.com/**', route => route.fulfill({
    contentType: 'image/png',
    body: bigNoisyPng(200, 100),
    headers: { 'Access-Control-Allow-Origin': '*' },
  }))
  await page.locator('input[type="file"]').setInputFiles(png(bigNoisyPng(200, 100), 'banner.png'))

  await expect.poll(() => calls.filter(call => call.url.endsWith('/invitation/images/card')).length).toBe(1)
  await expect(page.getByText('Email card could not be updated', { exact: true })).toHaveCount(0)
})

test('sending invites retakes an out-of-date card first', async ({ page }) => {
  let cardBytes = 0
  const calls = await openGuestsPage(page, {
    gathering: { ...saved, invitationDesign: staleDesign },
    guests: [{ rsvpStatus: 'PENDING', isAttending: false }],
    routes: {
      [`PATCH ${API}/invitation/images/card`]: (route) => {
        const body = route.request().postDataBuffer() ?? Buffer.alloc(0)
        cardBytes = body.length - Math.max(0, body.indexOf(Buffer.from([0xff, 0xd8, 0xff])))
        return route.fulfill({
          json: { success: true, status: 200, gathering: { ...saved, invitationDesign: { ...staleDesign, cardImageUrl: 'https://files.example.com/new-card.jpg' } } },
        })
      },
      [`POST ${API}/invites`]: route => route.fulfill({
        json: { success: true, status: 200, message: 'Sent 1 invitation.', sent: 1, skipped: 0 },
      }),
    },
  })

  await page.getByRole('button', { name: 'Invite All (1)' }).click()

  await expect.poll(() => calls.findIndex(call => call.method === 'POST' && call.url.endsWith('/invites'))).toBeGreaterThan(-1)
  const cardUpload = calls.findIndex(call => call.url.endsWith('/invitation/images/card'))
  const send = calls.findIndex(call => call.method === 'POST' && call.url.endsWith('/invites'))
  expect(cardUpload).toBeGreaterThan(-1)
  expect(cardUpload).toBeLessThan(send)
  // A blank picture is about 10 KB and a drawn card far more.
  expect(cardBytes).toBeGreaterThan(30_000)
})

test('a card that still matches the invitation is not taken again', async ({ page }) => {
  const currentDesign = { ...staleDesign, cardSourceHash: backendCardHash(saved, staleDesign) }
  const calls = await openGuestsPage(page, {
    gathering: { ...saved, invitationDesign: currentDesign },
    guests: [{ rsvpStatus: 'PENDING', isAttending: false }],
    routes: {
      [`POST ${API}/invites`]: route => route.fulfill({
        json: { success: true, status: 200, message: 'Sent 1 invitation.', sent: 1, skipped: 0 },
      }),
    },
  })

  await page.getByRole('button', { name: 'Invite All (1)' }).click()

  await expect.poll(() => calls.some(call => call.method === 'POST' && call.url.endsWith('/invites'))).toBe(true)
  expect(calls.some(call => call.url.endsWith('/invitation/images/card'))).toBe(false)
})

test('when the card cannot be made, the host decides whether to send without it', async ({ page }) => {
  const calls = await openGuestsPage(page, {
    gathering: { ...saved, invitationDesign: staleDesign },
    guests: [{ rsvpStatus: 'PENDING', isAttending: false }],
    routes: {
      [`PATCH ${API}/invitation/images/card`]: route => route.fulfill({
        status: 500,
        json: { success: false, status: 500, message: 'Upload failed.' },
      }),
      [`POST ${API}/invites`]: route => route.fulfill({
        json: { success: true, status: 200, message: 'Sent 1 invitation.', sent: 1, skipped: 0 },
      }),
    },
  })
  const sent = () => calls.filter(call => call.method === 'POST' && call.url.endsWith('/invites')).length

  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('standard email layout')
    void dialog.dismiss()
  })
  await page.getByRole('button', { name: 'Invite All (1)' }).click()
  await expect.poll(() => calls.filter(call => call.url.endsWith('/invitation/images/card')).length).toBe(1)
  await expect(page.getByRole('button', { name: 'Invite All (1)' })).toBeEnabled()
  expect(sent()).toBe(0)

  page.once('dialog', dialog => void dialog.accept())
  await page.getByRole('button', { name: 'Invite All (1)' }).click()
  await expect.poll(sent).toBe(1)
})
