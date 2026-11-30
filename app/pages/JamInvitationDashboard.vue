<script setup lang="ts">
import { ref, shallowRef, reactive, computed, onMounted, watch } from 'vue'
import type { GatheringRecord, JamInvitationDesign } from '~/types/seating'
import {
  colorPalettes,
  typographySets,
  resolvePalette,
  resolveTypography,
  type ColorPalette,
  type TypographySet,
} from '~/utils/websiteTheme'
import {
  INVITATION_TEMPLATES,
  getTemplateForEventType,
  getTemplateById,
  type InvitationTemplatePreset,
} from '~/utils/invitationTemplates'
import JamInvitationCard from '~/components/JamInvitationCard.vue'
import { getApiErrorMessage } from '~/types/auth'
import { currentOriginPath } from '~/utils/seatingQr'
import { markJamStepCompletedLocally } from '~/composables/useJamFlowProgress'
import { compressImageForUpload } from '~/utils/imageCompression'

definePageMeta({
  layout: 'jam-sub-navbar',
  key: (route) => route.fullPath,
  title: 'Invitation Maker',
  bgClass: 'bg-blue-50',
  middleware: 'seating-enabled',
})

useWeddingFonts()

const route = useRoute()
const toast = useToast()
const { isUiOnlyMode } = useApiMode()
const { setActiveEvent } = useActiveEvent()
const { startPageTransition, finishPageTransition } = usePageTransition()
const seating = useSeating()
const { captureCardAsBlob, isCapturing: isCapturingCard } = useCardCapture()
const { ensureCurrentCard } = useJamEmailCard()
const stationeryCardRef = shallowRef<HTMLElement | null>(null)
const cardImageUrl = ref<string>('')
const isUploadingCard = ref(false)
const cardUploadFailed = ref(false)

const gatheringId = computed(() => String(route.params.gatheringId || route.query.gatheringId || ''))
const gathering = ref<GatheringRecord | null>(null)
const guests = ref<any[]>([])
const isLoading = ref(true)
const isSaving = ref(false)
const isPublished = ref(false)

const isCopiedPasscode = ref(false)
const isCopiedOpenInvite = ref(false)
const isCopiedRsvpLink = ref(false)

// Steps
const currentStep = ref(0)
const steps = [
  { id: 'banner-image', icon: 'i-lucide-image', shortLabel: 'Mode', label: '1. Presentation Mode', description: 'Upload your own invitation image or build with our maker' },
  { id: 'core-details', icon: 'i-lucide-info', shortLabel: 'Details', label: '2. Event Details', description: 'Template, headline, names, message, and RSVP label' },
  { id: 'schedule-location', icon: 'i-lucide-calendar-clock', shortLabel: 'Schedule', label: '3. Date & Schedule', description: 'Event date, schedule arrangement, and location' },
  { id: 'color-palette', icon: 'i-lucide-palette', shortLabel: 'Colors', label: '4. Color Palette', description: 'Choose a color palette for your invitation' },
  { id: 'typography', icon: 'i-lucide-type', shortLabel: 'Fonts', label: '5. Typography Pairing', description: 'Select a font pairing for your stationery' },
  { id: 'access-sharing', icon: 'i-lucide-lock', shortLabel: 'Access', label: '6. Access & Sharing', description: 'Passcode protection and public open invite link' },
]
const currentStepData = computed(() => steps[currentStep.value])

function isStepDisabledInRail(idx: number) {
  return designMode.value === 'IMAGE' && idx > 0 && idx < steps.length - 1
}

function handleRailStepClick(idx: number) {
  if (isStepDisabledInRail(idx)) return
  currentStep.value = idx
}

function goNextStep() {
  if (currentStep.value === 0 && designMode.value === 'IMAGE') {
    currentStep.value = steps.length - 1
    return
  }
  if (currentStep.value < steps.length - 1) {
    currentStep.value += 1
  }
}

function goPrevStep() {
  if (currentStep.value === steps.length - 1 && designMode.value === 'IMAGE') {
    currentStep.value = 0
    return
  }
  if (currentStep.value > 0) {
    currentStep.value -= 1
  }
}

const {
  containerRef: previewPaneRef,
  contentRef: previewScaleContentRef,
  scale: previewScale,
  scaledHeight: previewScaledHeight,
} = usePreviewFitScale(computed(() => !isPublished.value))

// Editor Form State
const rsvpData = reactive({
  templateId: 'wedding',
  headerLabel: 'WEDDING INVITATION',
  headline: '',
  hostName: '',
  requestLine: 'Together with their families,',
  primaryName: '',
  personalMessage: 'request the honor of your presence as they celebrate their marriage.',
  eventDate: '',
  eventTime: '18:00',
  eventVenue: '',
  scheduleType: 'dual' as 'single' | 'dual',
  ceremonyTitle: 'Ceremony',
  ceremonyTime: '2:00 PM',
  ceremonyVenue: '',
  receptionTitle: 'Reception',
  receptionTime: '5:00 PM',
  receptionVenue: '',
  celebrationTitle: 'Celebration',
  deadlineText: 'Kindly confirm your attendance by [RSVP Deadline].',
  ctaText: 'Confirm Attendance',
  passcode: '',
  emailSubject: 'You are warmly invited to celebrate with us!',
})

// Design Mode & Theme
const designMode = ref<'MAKER' | 'IMAGE'>('MAKER')
const ownImageUrl = ref('')
const bannerImageUrl = ref('')
const customPaletteName = ref('Gilded Flora')
const customTypographyName = ref('Modern Sans')
const invertColors = ref(false)

const fileInputRef = ref<HTMLInputElement | null>(null)
const bannerFileInputRef = ref<HTMLInputElement | null>(null)

// Effective Theme Resolvers
const effectivePalette = computed<ColorPalette>(() => {
  const base = resolvePalette(customPaletteName.value)
  if (invertColors.value) {
    return {
      name: `${base.name} (Inverted)`,
      colors: {
        primary: base.colors.text_color,
        text_color: base.colors.primary,
        secondary: base.colors.secondary_text_color,
        secondary_text_color: base.colors.secondary,
      },
    }
  }
  return base
})

const effectiveTypography = computed<TypographySet>(() => {
  return resolveTypography(customTypographyName.value)
})

const publicInvitationUrl = computed(() => {
  if (!gathering.value?.publicToken) return ''
  return currentOriginPath(`/jam/${gathering.value.publicToken}`)
})

const openInviteUrl = computed(() => {
  const token = gathering.value?.openInvite?.token
  if (!token) return ''
  return currentOriginPath(`/jam/open/${token}`)
})

const guestRsvpSampleUrl = computed(() => {
  const sampleGuest = guests.value[0]
  if (sampleGuest?.attendanceToken) {
    return currentOriginPath(`/jam/rsvp/${sampleGuest.attendanceToken}`)
  }
  return publicInvitationUrl.value
})

const activeTemplatePreset = computed<InvitationTemplatePreset>(() => {
  return getTemplateForEventType(gathering.value?.eventType)
})

function applyTemplate(templateId: string, force = false) {
  const tmpl = getTemplateById(templateId)
  rsvpData.templateId = tmpl.id
  if (force || !rsvpData.headerLabel) rsvpData.headerLabel = tmpl.headerLabel
  if (force || !rsvpData.headline) rsvpData.headline = tmpl.headline
  if (force || !rsvpData.hostName) rsvpData.hostName = tmpl.defaultHostName || ''
  if (force || !rsvpData.requestLine) rsvpData.requestLine = tmpl.requestLine
  if (force || !rsvpData.personalMessage) rsvpData.personalMessage = tmpl.defaultMessage
  if (force || !rsvpData.scheduleType) rsvpData.scheduleType = tmpl.scheduleType
  if (force || !rsvpData.ceremonyTitle) rsvpData.ceremonyTitle = tmpl.ceremonyTitle || 'Ceremony'
  if (force || !rsvpData.ceremonyTime) rsvpData.ceremonyTime = tmpl.ceremonyTime || '2:00 PM'
  if (force || !rsvpData.ceremonyVenue) rsvpData.ceremonyVenue = tmpl.ceremonyVenue || rsvpData.eventVenue || ''
  if (force || !rsvpData.receptionTitle) rsvpData.receptionTitle = tmpl.receptionTitle || 'Reception'
  if (force || !rsvpData.receptionTime) rsvpData.receptionTime = tmpl.receptionTime || '5:00 PM'
  if (force || !rsvpData.receptionVenue) rsvpData.receptionVenue = tmpl.receptionVenue || rsvpData.eventVenue || ''
  if (force || !rsvpData.celebrationTitle) rsvpData.celebrationTitle = tmpl.celebrationTitle || 'Celebration'
  if (force || !rsvpData.deadlineText) rsvpData.deadlineText = tmpl.deadlineText
  if (force || !rsvpData.ctaText) rsvpData.ctaText = tmpl.ctaButtonText
  if (force) {
    toast.add({ title: `${tmpl.name} template applied`, color: 'success' })
  }
}

async function load() {
  if (!gatheringId.value) return
  isLoading.value = true
  try {
    const [gatheringData, guestsData] = await Promise.all([
      seating.getGathering(gatheringId.value),
      seating.listGuests(gatheringId.value),
    ])
    gathering.value = gatheringData
    guests.value = guestsData.guests

    // Template is constant depending on the event type
    const defaultTemplate = getTemplateForEventType(gatheringData.eventType)
    const d = gatheringData.invitationDesign

    rsvpData.templateId = defaultTemplate.id
    rsvpData.headerLabel = d?.headerLabel ?? defaultTemplate.headerLabel
    rsvpData.headline = d?.headline ?? defaultTemplate.headline
    rsvpData.hostName = d?.hostName ?? defaultTemplate.defaultHostName ?? ''
    rsvpData.requestLine = d?.requestLine ?? defaultTemplate.requestLine
    rsvpData.primaryName = d?.primaryName ?? gatheringData.name ?? ''
    rsvpData.personalMessage = gatheringData.invitationMessage || defaultTemplate.defaultMessage
    rsvpData.eventVenue = gatheringData.venue || ''
    rsvpData.eventDate = gatheringData.eventDate ? gatheringData.eventDate.slice(0, 10) : ''
    rsvpData.eventTime = d?.eventTime || defaultTemplate.eventTime || '18:00'
    rsvpData.scheduleType = d?.scheduleType || defaultTemplate.scheduleType
    rsvpData.ceremonyTitle = d?.ceremonyTitle || defaultTemplate.ceremonyTitle || 'Ceremony'
    rsvpData.ceremonyTime = d?.ceremonyTime || defaultTemplate.ceremonyTime || '2:00 PM'
    rsvpData.ceremonyVenue = d?.ceremonyVenue || gatheringData.venue || defaultTemplate.ceremonyVenue || ''
    rsvpData.receptionTitle = d?.receptionTitle || defaultTemplate.receptionTitle || 'Reception'
    rsvpData.receptionTime = d?.receptionTime || defaultTemplate.receptionTime || '5:00 PM'
    rsvpData.receptionVenue = d?.receptionVenue || gatheringData.venue || defaultTemplate.receptionVenue || ''
    rsvpData.celebrationTitle = d?.celebrationTitle || defaultTemplate.celebrationTitle || 'Celebration'
    rsvpData.deadlineText = d?.deadlineText || defaultTemplate.deadlineText
    rsvpData.ctaText = d?.ctaText || defaultTemplate.ctaButtonText
    rsvpData.passcode = gatheringData.passcode || ''
    rsvpData.emailSubject = gatheringData.invitationSubject || `You are warmly invited to ${gatheringData.name}!`

    if (d) {
      designMode.value = d.mode || 'MAKER'
      ownImageUrl.value = d.imageUrl || ''
      bannerImageUrl.value = d.bannerImageUrl || ''
      cardImageUrl.value = d.cardImageUrl || ''
      if (d.paletteName) customPaletteName.value = d.paletteName
      if (d.typographyName) customTypographyName.value = d.typographyName
      if (d.invertColors !== undefined) {
        invertColors.value = Boolean(d.invertColors)
      }
    }

    if (typeof window !== 'undefined' && d?.invertColors === undefined) {
      try {
        const storedInvert = localStorage.getItem(`bpb_jam_invert_colors_${gatheringId.value}`)
        if (storedInvert !== null) {
          invertColors.value = storedInvert === 'true'
        }
      } catch {
        // ignore storage errors
      }
    }

    isPublished.value = Boolean(
      d?.headline ||
      d?.imageUrl ||
      d?.primaryName ||
      gatheringData.invitationMessage
    )

    setActiveEvent({
      _id: gatheringData._id,
      eventName: gatheringData.name,
      name: gatheringData.name,
      title: gatheringData.name,
      location: gatheringData.venue,
      date: gatheringData.eventDate,
      eventDate: gatheringData.eventDate,
      status: gatheringData.status,
      maxGuests: gatheringData.maxGuests,
    } as any)
  } catch (error) {
    toast.add({ title: 'Could not load invitation', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    isLoading.value = false
    finishPageTransition()
  }
}

onMounted(load)

watch(gatheringId, load)

/**
 * Retakes the email card from what is saved, so it matches what the email checks against. The
 * banner is saved as soon as it changes and is part of the card. Edits still in the form wait
 * for the next save.
 */
async function refreshCardFromSaved(updated?: GatheringRecord): Promise<boolean> {
  isUploadingCard.value = true
  try {
    const { ok, gathering: latest } = await ensureCurrentCard(gatheringId.value, updated)
    cardUploadFailed.value = !ok
    if (latest) {
      gathering.value = latest
      cardImageUrl.value = latest.invitationDesign?.cardImageUrl || ''
    }
    if (!ok) {
      toast.add({
        title: 'Email card could not be updated',
        description: 'Guest emails will use the standard layout until the card is updated. Use Retry Email Card or save again.',
        color: 'warning',
      })
    }
    return ok
  } finally {
    isUploadingCard.value = false
  }
}

// Upload banner image
async function handleBannerUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !gatheringId.value) return
  isSaving.value = true
  try {
    const updated = await seating.uploadInvitationImage(gatheringId.value, 'banner', await compressImageForUpload(file))
    gathering.value = updated
    bannerImageUrl.value = updated.invitationDesign?.bannerImageUrl || ''
    toast.add({ title: 'Panoramic banner uploaded', color: 'success' })
    await refreshCardFromSaved(updated)
  } catch (error) {
    toast.add({ title: 'Could not upload banner', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    isSaving.value = false
    input.value = ''
  }
}

async function removeBanner() {
  if (!gatheringId.value) return
  isSaving.value = true
  try {
    const updated = await seating.removeInvitationImage(gatheringId.value, 'banner')
    gathering.value = updated
    bannerImageUrl.value = ''
    toast.add({ title: 'Banner removed', color: 'success' })
    await refreshCardFromSaved(updated)
  } catch (error) {
    toast.add({ title: 'Could not remove banner', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    isSaving.value = false
  }
}

// Upload custom stationery image
async function handleImageUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !gatheringId.value) return
  isSaving.value = true
  try {
    const updated = await seating.uploadInvitationImage(gatheringId.value, 'invitation', await compressImageForUpload(file))
    gathering.value = updated
    ownImageUrl.value = updated.invitationDesign?.imageUrl || ''
    designMode.value = 'IMAGE'
    currentStep.value = steps.length - 1
    toast.add({ title: 'Stationery image uploaded', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not upload image', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    isSaving.value = false
    input.value = ''
  }
}

async function removeImage() {
  if (!gatheringId.value) return
  isSaving.value = true
  try {
    const updated = await seating.removeInvitationImage(gatheringId.value, 'invitation')
    gathering.value = updated
    ownImageUrl.value = ''
    designMode.value = 'MAKER'
    toast.add({ title: 'Custom image removed', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not remove image', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    isSaving.value = false
  }
}

function choosePalette(name: string) {
  customPaletteName.value = name
}

async function captureAndUploadJamCard() {
  if (designMode.value !== 'MAKER' || !gatheringId.value) return
  try {
    if (!stationeryCardRef.value) return
    isUploadingCard.value = true
    cardUploadFailed.value = false
    const blob = await captureCardAsBlob(stationeryCardRef.value, {
      fixedWidth: 580,
      backgroundColor: effectivePalette.value.colors.primary
    })
    if (!blob) throw new Error('Could not capture card')
    const updated = await seating.uploadInvitationImage(gatheringId.value, 'card', blob)
    gathering.value = updated
    if (updated?.invitationDesign?.cardImageUrl) {
      cardImageUrl.value = updated.invitationDesign.cardImageUrl
    }
  } catch (err) {
    console.warn('Could not upload Jam card image:', err)
    cardUploadFailed.value = true
    toast.add({
      title: 'Email card could not be generated',
      description: 'Your invitation is saved! Guest emails will use standard layout until card upload succeeds.',
      color: 'warning'
    })
  } finally {
    isUploadingCard.value = false
  }
}

async function retryUploadJamCard() {
  if (await refreshCardFromSaved()) {
    toast.add({ title: 'Email card ready!', description: 'Your invitation card has been prepared for guest emails.', color: 'success' })
  }
}

async function saveInvitation() {
  if (!gatheringId.value) return
  isSaving.value = true
  try {
    const updated = await seating.saveInvitation(gatheringId.value, {
      passcode: rsvpData.passcode.trim(),
      invitationSubject: rsvpData.emailSubject.trim(),
      invitationMessage: rsvpData.personalMessage.trim(),
      venue: rsvpData.eventVenue.trim() || undefined,
      eventDate: rsvpData.eventDate.trim() || undefined,
      invitationDesign: {
        mode: designMode.value,
        imageUrl: ownImageUrl.value,
        bannerImageUrl: bannerImageUrl.value,
        paletteName: customPaletteName.value,
        typographyName: customTypographyName.value,
        invertColors: invertColors.value,
        accentColor: '',
        templateId: activeTemplatePreset.value.id,
        // An empty field is sent as '' so the server clears it. Leaving it out would keep the old text in the email.
        headerLabel: rsvpData.headerLabel.trim(),
        headline: rsvpData.headline.trim(),
        hostName: rsvpData.hostName.trim(),
        requestLine: rsvpData.requestLine.trim(),
        primaryName: rsvpData.primaryName.trim(),
        scheduleType: rsvpData.scheduleType,
        ceremonyTitle: rsvpData.ceremonyTitle.trim(),
        ceremonyTime: rsvpData.ceremonyTime.trim(),
        ceremonyVenue: rsvpData.ceremonyVenue.trim(),
        receptionTitle: rsvpData.receptionTitle.trim(),
        receptionTime: rsvpData.receptionTime.trim(),
        receptionVenue: rsvpData.receptionVenue.trim(),
        celebrationTitle: rsvpData.celebrationTitle.trim(),
        eventTime: rsvpData.eventTime.trim(),
        deadlineText: rsvpData.deadlineText.trim(),
        ctaText: rsvpData.ctaText.trim(),
      },
    })
    gathering.value = updated
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`bpb_jam_invert_colors_${gatheringId.value}`, String(invertColors.value))
      } catch {
        // ignore storage errors
      }
    }
    markJamStepCompletedLocally(gatheringId.value, 'invite', true)
    if (designMode.value === 'MAKER') {
      await captureAndUploadJamCard()
    }
    toast.add({ title: 'Draft saved successfully', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not save draft', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    isSaving.value = false
  }
}

async function togglePublish() {
  if (isPublished.value) {
    isPublished.value = false
    return
  }
  isSaving.value = true
  try {
    await saveInvitation()
    isPublished.value = true
    markJamStepCompletedLocally(gatheringId.value, 'invite', true)
    toast.add({ title: '✨ Your invitation is live!', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not publish', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    isSaving.value = false
  }
}

async function copyPasscode() {
  if (!rsvpData.passcode) return
  try {
    await navigator.clipboard.writeText(rsvpData.passcode)
    isCopiedPasscode.value = true
    toast.add({ title: 'Passcode copied to clipboard', color: 'success' })
    setTimeout(() => {
      isCopiedPasscode.value = false
    }, 2000)
  } catch {
    toast.add({ title: 'Could not copy passcode', color: 'warning' })
  }
}

async function copyOpenInvite() {
  if (!openInviteUrl.value) return
  try {
    await navigator.clipboard.writeText(openInviteUrl.value)
    isCopiedOpenInvite.value = true
    toast.add({ title: 'Open invite link copied to clipboard', color: 'success' })
    setTimeout(() => {
      isCopiedOpenInvite.value = false
    }, 2000)
  } catch {
    toast.add({ title: 'Could not copy link', color: 'warning' })
  }
}

async function copyRsvpLink() {
  const target = openInviteUrl.value || publicInvitationUrl.value
  if (!target) return
  try {
    await navigator.clipboard.writeText(target)
    isCopiedRsvpLink.value = true
    toast.add({ title: 'Invitation link copied', color: 'success' })
    setTimeout(() => {
      isCopiedRsvpLink.value = false
    }, 2000)
  } catch {
    toast.add({ title: 'Could not copy link', color: 'warning' })
  }
}


// A link that reached the wrong people can only be stopped by replacing it.
async function replaceOpenInvite() {
  if (!gatheringId.value) return
  if (!window.confirm('Replace this link? The current link will stop working for anyone who has it.')) return
  try {
    gathering.value = await seating.setOpenInvite(gatheringId.value, { regenerate: true })
    toast.add({ title: 'Open invite link replaced', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not replace the link', description: getApiErrorMessage(error), color: 'error' })
  }
}

async function updateOpenInvite(enabled: boolean) {
  if (!gatheringId.value) return
  try {
    gathering.value = await seating.setOpenInvite(gatheringId.value, { enabled })
    toast.add({ title: enabled ? 'Open invite enabled' : 'Open invite disabled', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not update open invite', description: getApiErrorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div>
    <!-- Navbar Actions Teleport -->
    <ClientOnly>
      <!-- Desktop Navbar Actions (Right Side) -->
      <Teleport to="#navbar-actions">
        <div class="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
          <!-- Cohesion Status Badge -->
          <div
            class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-blue-50 text-blue-800 border-blue-200"
          >
            <UIcon name="i-lucide-palette" class="w-3.5 h-3.5 text-blue-600" />
            <span>{{ designMode === 'IMAGE' ? 'Custom Stationery' : effectivePalette.name }}</span>
          </div>

          <div v-if="isPublished" class="text-xs md:text-sm font-medium text-blue-600">
            ✨ Your invitation is live!
          </div>

          <UButton
            v-if="isPublished && (openInviteUrl || publicInvitationUrl)"
            icon="i-lucide-copy"
            color="blue"
            variant="outline"
            size="sm"
            @click="copyRsvpLink"
          >
            Copy Link
          </UButton>

          <UButton
            v-if="isPublished && publicInvitationUrl"
            icon="i-lucide-external-link"
            color="blue"
            variant="soft"
            size="sm"
            :to="publicInvitationUrl"
            target="_blank"
          >
            View Invitation
          </UButton>

          <UButton
            v-if="cardUploadFailed"
            icon="i-lucide-refresh-cw"
            color="warning"
            variant="soft"
            size="sm"
            :loading="isUploadingCard"
            @click="retryUploadJamCard"
          >
            Retry Email Card
          </UButton>

          <UButton
            v-if="!isPublished"
            icon="i-lucide-save"
            color="blue"
            variant="outline"
            size="sm"
            :loading="isSaving"
            @click="saveInvitation"
          >
            Save Draft
          </UButton>

          <UButton
            :icon="isPublished ? 'i-lucide-pencil' : 'i-lucide-check-circle'"
            color="blue"
            size="sm"
            :loading="isSaving"
            @click="togglePublish"
          >
            {{ isPublished ? 'Edit Invitation' : 'Save & Publish' }}
          </UButton>
        </div>
      </Teleport>

      <!-- Mobile Navbar Actions (Left Toggle Button Menu) -->
      <Teleport to="#navbar-mobile-actions">
        <div class="space-y-2 w-full">
          <div v-if="isPublished" class="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200/80 rounded-xl p-2.5 text-center">
            ✨ Your invitation is live!
          </div>
          <UButton
            :icon="isPublished ? 'i-lucide-pencil' : 'i-lucide-check-circle'"
            color="blue"
            size="md"
            block
            :loading="isSaving"
            class="w-full justify-center font-bold shadow-xs cursor-pointer"
            @click="togglePublish"
          >
            {{ isPublished ? 'Edit Invitation' : 'Save & Publish' }}
          </UButton>
          <UButton
            v-if="cardUploadFailed"
            icon="i-lucide-refresh-cw"
            color="warning"
            variant="soft"
            size="sm"
            :loading="isUploadingCard"
            @click="retryUploadJamCard"
          >
            Retry Email Card
          </UButton>

          <UButton
            v-if="!isPublished"
            icon="i-lucide-save"
            color="blue"
            variant="outline"
            size="sm"
            block
            :loading="isSaving"
            class="w-full justify-center cursor-pointer"
            @click="saveInvitation"
          >
            Save Draft
          </UButton>
          <UButton
            v-if="isPublished && publicInvitationUrl"
            icon="i-lucide-external-link"
            color="blue"
            variant="soft"
            size="sm"
            block
            :to="publicInvitationUrl"
            target="_blank"
            class="w-full justify-center cursor-pointer"
          >
            View Live Invitation
          </UButton>
          <UButton
            v-if="isPublished && (openInviteUrl || publicInvitationUrl)"
            icon="i-lucide-copy"
            color="blue"
            variant="outline"
            size="sm"
            block
            class="w-full justify-center cursor-pointer"
            @click="copyRsvpLink"
          >
            Copy RSVP Link
          </UButton>
        </div>
      </Teleport>
    </ClientOnly>

    <!-- Main Content Layout (WebsiteMaker Sidebar + Live Preview) -->
    <div v-if="isLoading" class="flex items-center justify-center py-20 text-muted">
      <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-blue-600" />
      <span class="ml-2 text-sm font-medium">Loading invitation maker...</span>
    </div>

    <div
      v-else
      class="w-full items-start"
      :class="isPublished ? 'flex flex-col' : 'grid grid-cols-1 lg:grid-cols-3 lg:h-[calc(100vh-64px)] lg:overflow-hidden'"
    >
      <!-- LEFT SIDE: Step Navigation Sidebar with Vertical Steps Rail -->
      <UDashboardSidebar
        v-if="!isPublished"
        id="jam-invitation-maker-sidebar"
        :resizable="false"
        :collapsible="false"
        :toggle="false"
        class="col-span-1 lg:col-span-1 w-full rounded-none overflow-hidden flex flex-row lg:sticky lg:top-16 h-145 sm:h-160 lg:h-[calc(100vh-64px)] z-20"
        :ui="{
          root: 'flex! flex-row! w-full! h-145 sm:h-160 lg:h-[calc(100vh-64px)] lg:sticky lg:top-16 bg-white border-r border-toast-200/80 rounded-none z-20 min-h-0 shadow-none overflow-hidden',
          header: 'hidden',
          body: 'p-0 overflow-hidden flex flex-row flex-1 min-h-0 w-full h-full bg-white',
          footer: 'hidden'
        }"
      >
        <!-- 1. LEFTMOST PART: Vertical Steps Rail -->
        <div class="w-14 -mr-4 sm:w-16 shrink-0 h-full border-r border-bread-400 bg-white flex flex-col items-center justify-center select-none z-10 font-sans">
          <div class="w-full max-h-full overflow-y-auto p-1 sm:p-1.5 my-auto flex flex-col items-center justify-start gap-1 sm:gap-1.5 scrollbar-none font-sans">
            <button
              v-for="(step, idx) in steps"
              :key="step.id"
              type="button"
              :title="step.label"
              :disabled="isStepDisabledInRail(idx)"
              class="w-full aspect-square flex flex-col items-center justify-center p-1 rounded-xl transition-all duration-150 relative group text-center font-sans shrink-0"
              :class="isStepDisabledInRail(idx)
                ? 'text-stone-300 opacity-50 cursor-not-allowed'
                : currentStep === idx
                  ? 'bg-blue-500 text-white font-semibold shadow-xs hover:bg-blue-600 cursor-pointer'
                  : 'text-toast-600 hover:text-blue-600 hover:bg-blue-50/70 cursor-pointer'"
              @click="handleRailStepClick(idx)"
            >
              <div class="relative flex items-center justify-center">
                <UIcon
                  :name="step.icon"
                  class="size-4 shrink-0 transition-transform duration-150 group-hover:scale-110"
                />
                <span
                  v-if="currentStep === idx"
                  class="absolute -top-1 -right-2 size-3.5 rounded-full bg-white text-blue-600 text-[8px] font-bold flex items-center justify-center shadow-xs"
                >
                  {{ idx + 1 }}
                </span>
              </div>
              <span class="text-[9px] sm:text-[10px] font-sans leading-tight mt-1 truncate max-w-12 sm:max-w-14">
                {{ step.shortLabel }}
              </span>
            </button>
          </div>
        </div>

        <!-- 2. RIGHT PART OF CONTAINER: Separated Step Header + Scrollable Controls + Footer -->
        <div class="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-white m-0 p-0">
          <!-- Separated Step Header -->
          <div class="px-6 pt-6 pb-4 shrink-0 border-b border-toast-200/60 bg-white text-left">
            <h3 class="text-lg sm:text-xl font-bold font-serif text-toast-900 text-left">
              {{ currentStepData?.label }}
            </h3>
            <p class="text-left text-xs text-toast-600 line-clamp-2 mt-1">
              {{ currentStepData?.description }}
            </p>
          </div>

          <!-- Scrollable Body -->
          <UScrollArea
            class="w-full flex-1 min-h-0 m-0 p-0"
            :ui="{ root: 'w-full flex-1 min-h-0 m-0 p-0', viewport: 'w-full h-full m-0 p-0' }"
          >
            <div class="w-full p-4 sm:p-6">
              <!-- Step 1: Presentation Mode & Image Upload -->
              <div v-if="currentStepData?.id === 'banner-image'" class="flex flex-col gap-4">
                <div class="space-y-2">
                  <label class="text-xs font-semibold uppercase tracking-wider text-stone-600">
                    Invitation Presentation Mode
                  </label>
                  <div class="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      class="p-3 rounded-xl border text-left cursor-pointer transition-all"
                      :class="designMode === 'MAKER'
                        ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-500/20'
                        : 'bg-white border-stone-200 hover:border-stone-300'"
                      @click="designMode = 'MAKER'"
                    >
                      <div class="flex items-center justify-between mb-1">
                        <span class="font-semibold text-xs text-stone-900">Built-in Maker</span>
                        <span v-if="designMode === 'MAKER'" class="w-2 h-2 rounded-full bg-blue-600"></span>
                      </div>
                      <p class="text-[10.5px] text-stone-500">
                        Design your stationery step-by-step with an optional 1:5 banner.
                      </p>
                    </button>

                    <button
                      type="button"
                      class="p-3 rounded-xl border text-left cursor-pointer transition-all"
                      :class="designMode === 'IMAGE'
                        ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-500/20'
                        : 'bg-white border-stone-200 hover:border-stone-300'"
                      @click="designMode = 'IMAGE'"
                    >
                      <div class="flex items-center justify-between mb-1">
                        <span class="font-semibold text-xs text-stone-900">Custom Image</span>
                        <span v-if="designMode === 'IMAGE'" class="w-2 h-2 rounded-full bg-blue-600"></span>
                      </div>
                      <p class="text-[10.5px] text-stone-500">
                        Upload your own stationery artwork and skip straight to sharing.
                      </p>
                    </button>
                  </div>
                </div>

                <!-- Banner image upload section for Maker mode -->
                <div v-if="designMode === 'MAKER'" class="space-y-3 pt-1">
                  <input
                    ref="bannerFileInputRef"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    class="hidden"
                    @change="handleBannerUpload"
                  />

                  <div class="flex items-center justify-between text-xs font-semibold text-stone-700">
                    <span>1:5 Header Banner Image (Optional)</span>
                    <span v-if="bannerImageUrl" class="text-blue-600 font-medium">Active</span>
                  </div>

                  <div v-if="bannerImageUrl" class="space-y-2">
                    <div class="rounded-xl overflow-hidden border border-stone-200 shadow-2xs">
                      <img :src="bannerImageUrl" alt="Banner" class="w-full aspect-5/1 object-cover" />
                    </div>
                    <div class="flex items-center gap-2">
                      <UButton size="xs" variant="outline" color="neutral" @click="bannerFileInputRef?.click()">
                        Replace Banner
                      </UButton>
                      <UButton size="xs" variant="ghost" color="error" @click="removeBanner">
                        Remove
                      </UButton>
                    </div>
                  </div>

                  <div
                    v-else
                    class="p-5 rounded-xl border-2 border-dashed border-stone-300 hover:border-blue-400 transition-colors text-center cursor-pointer space-y-1.5 bg-stone-50/50"
                    @click="bannerFileInputRef?.click()"
                  >
                    <UIcon name="i-lucide-upload" class="w-6 h-6 text-blue-600 mx-auto" />
                    <p class="text-xs font-semibold text-stone-800">Upload 1:5 Panoramic Banner</p>
                    <p class="text-[11px] text-stone-500">PNG, JPG or WEBP (Wide horizontal)</p>
                  </div>
                </div>

                <!-- Custom stationery image upload section for IMAGE mode -->
                <div v-else class="space-y-3 pt-1">
                  <input
                    ref="fileInputRef"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    class="hidden"
                    @change="handleImageUpload"
                  />

                  <div class="flex items-center justify-between text-xs font-semibold text-stone-700">
                    <span>Full Invitation Graphic</span>
                    <span v-if="ownImageUrl" class="text-blue-600 font-medium">Active</span>
                  </div>

                  <div v-if="ownImageUrl" class="space-y-2">
                    <div class="rounded-xl overflow-hidden border border-stone-200 shadow-2xs max-h-56">
                      <img :src="ownImageUrl" alt="Stationery" class="w-full h-auto object-contain mx-auto" />
                    </div>
                    <div class="flex items-center gap-2">
                      <UButton size="xs" variant="outline" color="neutral" @click="fileInputRef?.click()">
                        Replace Image
                      </UButton>
                      <UButton size="xs" variant="ghost" color="error" @click="removeImage">
                        Remove
                      </UButton>
                    </div>
                  </div>

                  <div
                    v-else
                    class="p-6 rounded-xl border-2 border-dashed border-stone-300 hover:border-blue-400 transition-colors text-center cursor-pointer space-y-2 bg-stone-50/50"
                    @click="fileInputRef?.click()"
                  >
                    <UIcon name="i-lucide-image-up" class="w-7 h-7 text-blue-600 mx-auto" />
                    <p class="text-xs font-semibold text-stone-800">Upload Invitation Graphic</p>
                    <p class="text-[11px] text-stone-500">Uploading jumps straight to Passcode &amp; Public Open Invite</p>
                  </div>
                </div>
              </div>

              <!-- Step 2: Event Details -->
              <div v-else-if="currentStepData?.id === 'core-details'" class="flex flex-col gap-4">
                <!-- Constant Event Template Indicator -->
                <div class="rounded-xl border border-blue-200/80 bg-blue-50/70 p-3 flex items-center justify-between">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <div class="size-8 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                      <UIcon :name="activeTemplatePreset.icon" class="w-4 h-4 text-blue-700" />
                    </div>
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-xs font-bold text-blue-950 truncate">{{ activeTemplatePreset.name }} Template</span>
                        <span class="text-[10px] px-1.5 py-0.5 rounded bg-blue-200/80 text-blue-900 font-semibold">{{ gathering?.eventType || activeTemplatePreset.name }}</span>
                      </div>
                      <p class="text-[11px] text-blue-700 truncate">
                        Template is fixed based on your event type
                      </p>
                    </div>
                  </div>
                  <UButton
                    size="xs"
                    variant="ghost"
                    color="blue"
                    icon="i-lucide-rotate-ccw"
                    @click="applyTemplate(activeTemplatePreset.id, true)"
                  >
                    Reset Defaults
                  </UButton>
                </div>

                <!-- Header Label -->
                <UFormField label="Header Tagline" help="Top uppercase label (e.g. WEDDING INVITATION, 18TH BIRTHDAY INVITATION)">
                  <UInput v-model="rsvpData.headerLabel" placeholder="e.g. WEDDING INVITATION" class="w-full uppercase text-xs" />
                </UFormField>

                <!-- Headline -->
                <UFormField label="Event Headline" help="E.g. A Night to Remember, A Blessed Celebration, Let's Celebrate!, You're Invited!">
                  <UInput v-model="rsvpData.headline" placeholder="e.g. You're Invited!" class="w-full font-bold" />
                </UFormField>

                <!-- Host / Company / Organization Name (prominent for Corporate Events) -->
                <UFormField
                  v-if="activeTemplatePreset.id === 'corporate-event' || rsvpData.hostName"
                  label="Company / Organization Name"
                  help="Host presenting the invitation (e.g. [Company / Organization Name])"
                >
                  <UInput v-model="rsvpData.hostName" placeholder="e.g. [Company / Organization Name]" class="w-full font-bold" />
                </UFormField>

                <!-- Introductory Request Line -->
                <UFormField label="Introductory Request Line" help="Opening invitation text">
                  <UTextarea v-model="rsvpData.requestLine" :rows="2" placeholder="e.g. Together with their families," class="w-full" />
                </UFormField>

                <!-- Primary Name(s) -->
                <UFormField label="Celebrant / Couple / Honoree Names" help="The primary focal name(s)">
                  <UInput v-model="rsvpData.primaryName" placeholder="e.g. Sarah & Michael or Chloe" size="lg" class="w-full font-bold" />
                </UFormField>

                <!-- Personal / Narrative Message -->
                <UFormField label="Invitation Message" help="Narrative invitation text">
                  <UTextarea v-model="rsvpData.personalMessage" :rows="3" placeholder="e.g. request the honor of your presence as they celebrate their marriage." class="w-full" />
                </UFormField>

                <UFormField label="RSVP Button Label">
                  <UInput v-model="rsvpData.ctaText" placeholder="Confirm Attendance" class="w-full" />
                </UFormField>

                <UFormField label="RSVP Deadline Message">
                  <UTextarea v-model="rsvpData.deadlineText" placeholder="e.g., Kindly confirm your attendance by [RSVP Deadline]." class="w-full" />
                </UFormField>
              </div>

              <!-- Step 3: Event Date & Schedule with Location -->
              <div v-else-if="currentStepData?.id === 'schedule-location'" class="flex flex-col gap-4">
                <!-- Event Date -->
                <UFormField label="Event Date">
                  <UInput type="date" v-model="rsvpData.eventDate" icon="i-lucide-calendar" class="w-full" />
                </UFormField>

                <!-- Schedule & Venue Arrangement -->
                <div class="space-y-3 pt-2 border-t border-stone-200">
                  <div class="flex items-center justify-between">
                    <label class="text-xs font-semibold uppercase tracking-wider text-stone-600">
                      Schedule &amp; Location
                    </label>
                    <div class="inline-flex rounded-lg border border-stone-200 p-0.5 bg-stone-100 text-xs">
                      <button
                        type="button"
                        class="px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors"
                        :class="rsvpData.scheduleType === 'single' ? 'bg-white shadow-2xs text-stone-900 font-semibold' : 'text-stone-500 hover:text-stone-800'"
                        @click="rsvpData.scheduleType = 'single'"
                      >
                        Single Location
                      </button>
                      <button
                        type="button"
                        class="px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors"
                        :class="rsvpData.scheduleType === 'dual' ? 'bg-white shadow-2xs text-stone-900 font-semibold' : 'text-stone-500 hover:text-stone-800'"
                        @click="rsvpData.scheduleType = 'dual'"
                      >
                        Ceremony + Reception
                      </button>
                    </div>
                  </div>

                  <!-- Dual Schedule (Ceremony & Reception) -->
                  <div v-if="rsvpData.scheduleType === 'dual'" class="space-y-3">
                    <div class="p-3.5 rounded-xl border border-stone-200 bg-stone-50/70 space-y-2">
                      <div class="font-bold text-xs text-stone-800 flex items-center gap-1.5">
                        <UIcon name="i-lucide-church" class="w-3.5 h-3.5 text-blue-600" />
                        <span>Ceremony Details</span>
                      </div>
                      <UFormField label="Ceremony Section Title">
                        <UInput v-model="rsvpData.ceremonyTitle" placeholder="Section Title (e.g. Ceremony)" class="w-full" />
                      </UFormField>
                      <div class="grid grid-cols-2 gap-2">
                        <UFormField label="Ceremony Time">
                          <UInput v-model="rsvpData.ceremonyTime" placeholder="e.g. 2:00 PM" icon="i-lucide-clock" class="w-full" />
                        </UFormField>
                        <UFormField label="Ceremony Venue">
                          <UInput v-model="rsvpData.ceremonyVenue" placeholder="Ceremony Venue / Church" icon="i-lucide-map-pin" class="w-full" />
                        </UFormField>
                      </div>
                    </div>

                    <div class="p-3.5 rounded-xl border border-stone-200 bg-stone-50/70 space-y-2">
                      <div class="font-bold text-xs text-stone-800 flex items-center gap-1.5">
                        <UIcon name="i-lucide-party-popper" class="w-3.5 h-3.5 text-blue-600" />
                        <span>Reception Details</span>
                      </div>
                      <UFormField label="Reception Section Title">
                        <UInput v-model="rsvpData.receptionTitle" placeholder="Section Title (e.g. Reception)" class="w-full" />
                      </UFormField>
                      <div class="grid grid-cols-2 gap-2">
                        <UFormField label="Reception Time">
                          <UInput v-model="rsvpData.receptionTime" placeholder="e.g. 5:00 PM" icon="i-lucide-clock" class="w-full" />
                        </UFormField>
                        <UFormField label="Reception Venue">
                          <UInput v-model="rsvpData.receptionVenue" placeholder="Reception Venue / Ballroom" icon="i-lucide-map-pin" class="w-full" />
                        </UFormField>
                      </div>
                    </div>
                  </div>

                  <!-- Single Schedule (Celebration) -->
                  <div v-else class="p-3.5 rounded-xl border border-stone-200 bg-stone-50/70 space-y-2">
                    <div class="font-bold text-xs text-stone-800 flex items-center gap-1.5">
                      <UIcon name="i-lucide-calendar-clock" class="w-3.5 h-3.5 text-blue-600" />
                      <span>Celebration Details</span>
                    </div>
                    <UFormField label="Celebration Section Title">
                      <UInput v-model="rsvpData.celebrationTitle" placeholder="Section Title (e.g. Celebration)" class="w-full" />
                    </UFormField>
                    <div class="grid grid-cols-2 gap-2">
                      <UFormField label="Event Time">
                        <UInput v-model="rsvpData.eventTime" placeholder="e.g. 6:00 PM" icon="i-lucide-clock" class="w-full" />
                      </UFormField>
                      <UFormField label="Venue / Location">
                        <UInput v-model="rsvpData.eventVenue" placeholder="Event Venue / Location" icon="i-lucide-map-pin" class="w-full" />
                      </UFormField>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Step 4: Color Palette -->
              <div v-else-if="currentStepData?.id === 'color-palette'" class="flex flex-col gap-4">
                <div class="space-y-2">
                  <label class="text-xs font-semibold uppercase tracking-wider text-stone-600">
                    Color Palette
                  </label>
                  <div class="grid grid-cols-2 gap-2">
                    <button
                      v-for="palette in colorPalettes"
                      :key="palette.name"
                      type="button"
                      class="p-2.5 rounded-xl border text-left cursor-pointer transition-all"
                      :class="customPaletteName === palette.name
                        ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/20'
                        : 'border-stone-200 bg-white hover:border-stone-300'"
                      @click="choosePalette(palette.name)"
                    >
                      <span class="text-xs font-semibold text-stone-900 block truncate">{{ palette.name }}</span>
                      <div class="flex items-center gap-1 mt-1.5">
                        <div
                          v-for="(hex, key) in palette.colors"
                          :key="key"
                          class="size-3.5 rounded-full border border-black/10"
                          :style="{ backgroundColor: hex }"
                        />
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Step 5: Typography Pairing -->
              <div v-else-if="currentStepData?.id === 'typography'" class="flex flex-col gap-4">
                <div class="space-y-2">
                  <label class="text-xs font-semibold uppercase tracking-wider text-stone-600">
                    Typography Pairing
                  </label>
                  <div class="grid grid-cols-1 gap-2">
                    <button
                      v-for="typo in typographySets"
                      :key="typo.name"
                      type="button"
                      class="p-3 rounded-xl border text-left cursor-pointer transition-all flex items-center justify-between"
                      :class="customTypographyName === typo.name
                        ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/20'
                        : 'border-stone-200 bg-white hover:border-stone-300'"
                      @click="customTypographyName = typo.name"
                    >
                      <div>
                        <span class="text-xs font-bold text-stone-900 block">{{ typo.name }}</span>
                        <span class="text-[11px] text-stone-500">{{ typo.headerFont }} + {{ typo.subheaderFont }}</span>
                      </div>
                      <span class="text-xl" :style="{ fontFamily: typo.headerFont }">Aa</span>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Step 6 (Last Step): Passcode Protection & Public Open Invite -->
              <div v-else-if="currentStepData?.id === 'access-sharing'" class="flex flex-col gap-4">
                <!-- Passcode Protection -->
                <div class="rounded-xl p-4 border border-stone-200 bg-stone-50/70 space-y-2">
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-1.5 font-semibold text-xs text-stone-800">
                      <UIcon name="i-lucide-key-round" class="w-4 h-4 text-blue-600" />
                      <span>Passcode Protection</span>
                    </div>
                    <UButton
                      v-if="rsvpData.passcode"
                      size="xs"
                      color="blue"
                      variant="ghost"
                      @click="copyPasscode"
                    >
                      {{ isCopiedPasscode ? 'Copied' : 'Copy' }}
                    </UButton>
                  </div>
                  <p class="text-[11px] text-stone-500 leading-relaxed">
                    Require guests to type a code before reading or replying to the invitation. Leave blank for public access.
                  </p>
                  <UInput v-model="rsvpData.passcode" placeholder="e.g. CELEBRATE2026" class="w-full font-mono font-bold" />
                </div>

                <!-- Open Invite Shareable Link -->
                <div class="rounded-xl p-4 border border-stone-200 bg-stone-50/70 space-y-2.5">
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-1.5 font-semibold text-xs text-stone-800">
                      <UIcon name="i-lucide-link" class="w-4 h-4 text-blue-600" />
                      <span>Public Open Invite Link</span>
                    </div>
                    <UButton
                      v-if="gathering?.openInvite?.enabled"
                      size="xs"
                      color="blue"
                      variant="ghost"
                      @click="copyOpenInvite"
                    >
                      {{ isCopiedOpenInvite ? 'Copied' : 'Copy Link' }}
                    </UButton>
                  </div>
                  <p class="text-[11px] text-stone-500">
                    Allow anyone with the link to self-register as an attending guest up to plan capacity.
                  </p>
                  <div class="flex items-center justify-between pt-1">
                    <span class="text-xs font-medium text-stone-700">Open Registration:</span>
                    <USwitch
                      :model-value="Boolean(gathering?.openInvite?.enabled)"
                      color="blue"
                      aria-label="Open Registration"
                      @update:model-value="updateOpenInvite($event)"
                    />
                  </div>
                  <div v-if="gathering?.openInvite?.enabled && openInviteUrl" class="space-y-1.5 pt-1">
                    <p data-testid="open-invite-link" class="text-[11px] font-mono break-all text-stone-700">
                      {{ openInviteUrl }}
                    </p>
                    <UButton size="xs" color="neutral" variant="outline" @click="replaceOpenInvite">
                      Replace Link
                    </UButton>
                  </div>
                </div>
              </div>
            </div>
          </UScrollArea>

          <!-- Static Invert Colors Footer (pinned at bottom of scroll area on Color Palette step) -->
          <div
            v-if="currentStepData?.id === 'color-palette'"
            class="px-6 py-3 shrink-0 border-t border-stone-200 bg-stone-50/80 flex items-center justify-between gap-3"
          >
            <div class="flex items-center gap-2 min-w-0">
              <UIcon name="i-lucide-arrow-left-right" class="w-4 h-4 text-blue-600 shrink-0" />
              <div class="min-w-0">
                <p class="text-xs font-semibold text-stone-900">Invert Colors</p>
                <p class="text-[11px] text-stone-500 truncate">Swap background and text colors</p>
              </div>
            </div>
            <USwitch
              v-model="invertColors"
              color="blue"
              aria-label="Invert Colors"
            />
          </div>

          <!-- Separated Footer: Action Controls -->
          <div class="w-full p-3 border-t border-bread-400 bg-white flex items-center gap-2 shrink-0">
            <UButton
              v-if="currentStep > 0"
              icon="i-lucide-arrow-left"
              variant="outline"
              color="neutral"
              block
              class="flex-1 cursor-pointer justify-center"
              @click="goPrevStep"
            >
              Back
            </UButton>
            <UButton
              v-if="currentStep < steps.length - 1"
              icon="i-lucide-arrow-right"
              color="blue"
              block
              class="flex-1 text-white font-semibold cursor-pointer justify-center"
              @click="goNextStep"
            >
              Next
            </UButton>
            <UButton
              v-else
              icon="i-lucide-check-circle"
              color="blue"
              block
              class="flex-1 text-white font-semibold cursor-pointer justify-center"
              :loading="isSaving"
              @click="saveInvitation"
            >
              Save &amp; Publish
            </UButton>
          </div>
        </div>
      </UDashboardSidebar>

      <!-- RIGHT SIDE: Live Preview (col-span-2) -->
      <div
        ref="previewPaneRef"
        :class="isPublished
          ? 'max-w-3xl mx-auto w-full p-4 sm:p-6 lg:p-8 flex flex-col gap-4'
          : 'col-span-1 lg:col-span-2 w-full p-4 sm:p-6 flex flex-col items-center justify-center lg:h-[calc(100vh-64px)] lg:overflow-hidden'"
      >
        <div v-if="cardUploadFailed" class="w-full flex items-center justify-end px-1 shrink-0">
          <UButton
            icon="i-lucide-refresh-cw"
            color="warning"
            variant="soft"
            size="xs"
            :loading="isUploadingCard"
            @click="retryUploadJamCard"
          >
            Retry Email Card
          </UButton>
        </div>

        <!-- Proportionally scaled wrapper so the stationery card fits viewport without scrollbars -->
        <div
          class="w-full flex items-center justify-center"
          :style="!isPublished && previewScaledHeight ? { height: `${previewScaledHeight}px` } : undefined"
        >
          <div
            ref="previewScaleContentRef"
            class="w-full max-w-xl transition-transform duration-150 origin-center"
            :style="!isPublished && previewScale < 1 ? { transform: `scale(${previewScale})` } : undefined"
          >
            <!-- Luxury Stationery Invitation Card (Web View) -->
            <div
              ref="stationeryCardRef"
              class="w-full transition-all duration-300"
              :class="isPublished ? 'my-4' : ''"
            >
            <JamInvitationCard
              :gathering-name="gathering?.name || 'Gathering'"
              :venue="rsvpData.eventVenue || gathering?.venue || ''"
              :event-date="rsvpData.eventDate"
              :message="rsvpData.personalMessage"
              :design="{
                mode: designMode,
                imageUrl: ownImageUrl,
                bannerImageUrl: bannerImageUrl,
                paletteName: customPaletteName,
                typographyName: customTypographyName,
                invertColors: invertColors,
                templateId: activeTemplatePreset.id,
                headerLabel: rsvpData.headerLabel,
                headline: rsvpData.headline,
                hostName: rsvpData.hostName,
                requestLine: rsvpData.requestLine,
                primaryName: rsvpData.primaryName,
                scheduleType: rsvpData.scheduleType,
                ceremonyTitle: rsvpData.ceremonyTitle,
                ceremonyTime: rsvpData.ceremonyTime,
                ceremonyVenue: rsvpData.ceremonyVenue,
                receptionTitle: rsvpData.receptionTitle,
                receptionTime: rsvpData.receptionTime,
                receptionVenue: rsvpData.receptionVenue,
                celebrationTitle: rsvpData.celebrationTitle,
                eventTime: rsvpData.eventTime,
                deadlineText: rsvpData.deadlineText,
                ctaText: rsvpData.ctaText,
              }"
              :cta-href="openInviteUrl || publicInvitationUrl || '#'"
              :show-cta="true"
            />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
