import { h, nextTick, render } from 'vue'
import JamInvitationCard from '~/components/JamInvitationCard.vue'
import type { GatheringRecord } from '~/types/seating'
import { resolvePalette } from '~/utils/websiteTheme'

/*
 * The invitation email shows the card picture only while the backend's fingerprint of the
 * invitation still matches the one taken with the picture. These must stay the same as
 * JAM_DESIGN_KEYS and jamCardSource in the backend's src/shared/invitation_card.util.js.
 */
const JAM_DESIGN_KEYS = [
  'mode',
  'requestLine',
  'headline',
  'eventTime',
  'deadlineText',
  'paletteName',
  'typographyName',
  'accentColor',
  'bannerImageUrl',
  'templateId',
  'headerLabel',
  'hostName',
  'primaryName',
  'scheduleType',
  'ceremonyTitle',
  'ceremonyTime',
  'ceremonyVenue',
  'receptionTitle',
  'receptionTime',
  'receptionVenue',
  'celebrationTitle',
  'ctaText',
] as const

const CARD_WIDTH_PX = 580

const text = (value: unknown) => (value == null ? '' : String(value).trim())

const dateText = (value: unknown) => {
  if (!value) return ''
  const date = new Date(value as string)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

function jamCardSource(gathering: GatheringRecord) {
  const design = (gathering.invitationDesign ?? {}) as Record<string, unknown>
  return [
    text(gathering.name),
    text(gathering.venue),
    dateText(gathering.eventDate),
    text(gathering.invitationMessage),
    JAM_DESIGN_KEYS.map(key => text(design[key])),
    ...(design.invertColors ? ['inverted'] : []),
  ]
}

async function sha256Hex(value: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** True while the stored card still shows what the invitation says, so the email will use it. */
export async function isJamCardCurrent(gathering: GatheringRecord): Promise<boolean> {
  const design = gathering.invitationDesign
  if (!design?.cardImageUrl || !design.cardSourceHash) return false
  return (await sha256Hex(JSON.stringify(jamCardSource(gathering)))) === design.cardSourceHash
}

/** An own-image invitation emails that image, and one never designed has no card to keep. */
function wantsCard(gathering: GatheringRecord): boolean {
  const design = gathering.invitationDesign
  if (!design || design.mode === 'IMAGE') return false
  return Boolean(design.cardImageUrl || design.templateId)
}

/** The card's own background, so the picture has no stray border. */
function cardBackground(gathering: GatheringRecord): string {
  const colors = resolvePalette(gathering.invitationDesign?.paletteName).colors
  return gathering.invitationDesign?.invertColors ? colors.text_color : colors.primary
}

export function useJamEmailCard() {
  const nuxtApp = useNuxtApp()
  const seating = useSeating()
  const { captureCardAsBlob } = useCardCapture()

  /**
   * Draws the saved invitation off screen and takes its picture. Drawing from saved data, not
   * from an editor's form, keeps the picture in step with the fingerprint the backend stores.
   */
  async function captureSavedCard(gathering: GatheringRecord): Promise<Blob | null> {
    const container = document.createElement('div')
    container.style.cssText = `position:fixed;left:-99999px;top:0;width:${CARD_WIDTH_PX}px;pointer-events:none;`
    document.body.appendChild(container)
    try {
      const card = h(JamInvitationCard, {
        gatheringName: gathering.name || 'Gathering',
        venue: gathering.venue || '',
        // The editor passes the date as YYYY-MM-DD, so the picture shows the same day it does.
        eventDate: gathering.eventDate ? String(gathering.eventDate).slice(0, 10) : '',
        message: gathering.invitationMessage || '',
        design: gathering.invitationDesign,
        ctaHref: '#',
        showCta: true,
      })
      // A component rendered outside the app reads Nuxt from its own vnode, so the card must be the root.
      card.appContext = nuxtApp.vueApp._context
      render(card, container)
      await nextTick()
      const element = container.firstElementChild as HTMLElement | null
      return await captureCardAsBlob(element, {
        fixedWidth: CARD_WIDTH_PX,
        backgroundColor: cardBackground(gathering),
      })
    } finally {
      render(null, container)
      container.remove()
    }
  }

  /**
   * Retakes the card when the saved invitation has changed since it was taken. Pass the gathering
   * a save just returned to skip loading it again. `ok` is false only when a card is needed and
   * could not be made, so guests would get the standard email layout.
   */
  async function ensureCurrentCard(
    gatheringId: string,
    latest?: GatheringRecord,
  ): Promise<{ ok: boolean, gathering: GatheringRecord | null }> {
    let gathering = latest ?? null
    try {
      gathering = gathering ?? await seating.getGathering(gatheringId)
      if (!wantsCard(gathering) || await isJamCardCurrent(gathering)) {
        return { ok: true, gathering }
      }
      const blob = await captureSavedCard(gathering)
      if (!blob) return { ok: false, gathering }
      return { ok: true, gathering: await seating.uploadInvitationImage(gatheringId, 'card', blob) }
    } catch (error) {
      console.warn('Could not update the Jam email card:', error)
      return { ok: false, gathering }
    }
  }

  /** Before invites go out, makes sure they carry the card, or lets the host decide to send without it. */
  async function confirmCardBeforeSending(gatheringId: string): Promise<boolean> {
    const { ok } = await ensureCurrentCard(gatheringId)
    return ok || confirm(
      'Your invitation card could not be prepared for the email, so guests would get the standard '
      + 'email layout instead. Send anyway?',
    )
  }

  return { ensureCurrentCard, confirmCardBeforeSending }
}
