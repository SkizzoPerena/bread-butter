<script setup lang="ts">
import { DateFormatter } from '@internationalized/date'
import type { GatheringRecord, RsvpStatus, SeatingGuestRecord } from '~/types/seating'
import { guestDisplayName, guestNeedsName } from '~/types/seating'
import { getApiErrorMessage } from '~/types/auth'
import JamBulkInvite from '~/components/JamBulkInvite.vue'
import JamGuestImport from '~/components/JamGuestImport.vue'
import { markJamStepCompletedLocally } from '~/composables/useJamFlowProgress'

definePageMeta({
  layout: 'jam-sub-navbar',
  middleware: 'seating-enabled',
  title: 'Guest List',
  bgClass: 'bg-red-50',
})

const df = new DateFormatter('en-US', { dateStyle: 'medium' })

const route = useRoute()
const toast = useToast()
const { isUiOnlyMode } = useApiMode()
const { setActiveEvent } = useActiveEvent()
const { followLink, finishPageTransition } = usePageTransition()
const seating = useSeating()
const { confirmCardBeforeSending } = useJamEmailCard()

const gatheringId = computed(() => String(route.params.gatheringId || route.query.gatheringId || ''))
const gathering = ref<GatheringRecord | null>(null)
const guests = ref<SeatingGuestRecord[]>([])
const loading = ref(true)
const saving = ref(false)
const sendingInvites = ref(false)
const exportingCsv = ref(false)

// Active View Tab
type JamGuestTab = 'guest-list' | 'groups' | 'checked-in'
const selectedTab = ref<JamGuestTab>('guest-list')

// Search & Filter
const searchQuery = ref('')
type RsvpFilter = 'ALL' | 'GOING' | 'PENDING' | 'NOT_GOING'
const rsvpFilter = ref<RsvpFilter>('ALL')

const rsvpFilterOptions: { key: RsvpFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'GOING', label: 'Attending' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'NOT_GOING', label: 'Declined' },
]

const selectedGuestIds = ref<Set<string>>(new Set())

// Modals
const jamModalUi = {
  content: 'border-none ring-transparent w-[calc(100vw-2rem)] sm:w-full max-w-sm sm:max-w-lg rounded-2xl',
}
const jamCompactModalUi = {
  content: 'border-none ring-transparent w-[calc(100vw-2rem)] sm:w-full max-w-sm sm:max-w-md rounded-2xl',
}
const isAddGuestModalOpen = ref(false)
const isEditGuestModalOpen = ref(false)
const isBulkInviteOpen = ref(false)
const isImportOpen = ref(false)
const isDeleteConfirmOpen = ref(false)
const guestToDelete = ref<SeatingGuestRecord | null>(null)

// Add Guest Form
const addForm = reactive({
  firstName: '',
  lastName: '',
  email: '',
  partyName: '',
  rsvpStatus: 'PENDING' as RsvpStatus,
  pax: 1,
})

// Edit Guest Form
const editingGuestId = ref('')
const editForm = reactive({
  firstName: '',
  lastName: '',
  email: '',
  partyName: '',
  rsvpStatus: 'PENDING' as RsvpStatus,
})

// Event Details
const eventTitle = computed(() => gathering.value?.name ?? '')
const eventDateLabel = computed(() => {
  const dateValue = gathering.value?.eventDate
  return dateValue ? df.format(new Date(dateValue)) : ''
})

// Computed stats
const maxGuests = computed(() => gathering.value?.maxGuests ?? 0)
const guestCount = computed(() => guests.value.length)
const guestListFull = computed(() => Boolean(gathering.value) && guestCount.value >= maxGuests.value)
const emailCreditsRemaining = computed(() => {
  if (!gathering.value) return 0
  return Math.max(gathering.value.maxGuests - guests.value.length, 0)
})

const goingCount = computed(() => guests.value.filter((g) => g.rsvpStatus === 'GOING').length)
const pendingCount = computed(() => guests.value.filter((g) => !g.rsvpStatus || g.rsvpStatus === 'PENDING').length)
const notGoingCount = computed(() => guests.value.filter((g) => g.rsvpStatus === 'NOT_GOING').length)
const seatedCount = computed(() => guests.value.filter((g) => g.tableId && g.seatNumber).length)
const unseatedAttendingCount = computed(() => guests.value.filter((g) => (g.isAttending || g.rsvpStatus === 'GOING') && (!g.tableId || !g.seatNumber)).length)
const checkedInCount = computed(() => guests.value.filter((g) => g.checkedInAt).length)
const invitesSentCount = computed(() => guests.value.filter((g) => Boolean(g.inviteSentAt)).length)

const responseCount = computed(() => goingCount.value + notGoingCount.value)
const responseRate = computed(() => {
  if (guestCount.value === 0) return 0
  return Math.min(100, Math.round((responseCount.value / guestCount.value) * 100))
})

// Filtered List for Table
const filteredGuests = computed(() => {
  return guests.value.filter((guest) => {
    // RSVP filter
    if (rsvpFilter.value === 'GOING' && guest.rsvpStatus !== 'GOING') return false
    if (rsvpFilter.value === 'PENDING' && guest.rsvpStatus !== 'PENDING' && guest.rsvpStatus) return false
    if (rsvpFilter.value === 'NOT_GOING' && guest.rsvpStatus !== 'NOT_GOING') return false

    // Search query
    if (!searchQuery.value.trim()) return true
    const q = searchQuery.value.toLowerCase().trim()
    const name = guestDisplayName(guest).toLowerCase()
    const email = (guest.email || '').toLowerCase()
    const party = (guest.partyName || '').toLowerCase()
    const table = getTableLabel(guest.tableId).toLowerCase()
    return name.includes(q) || email.includes(q) || party.includes(q) || table.includes(q)
  })
})

const hasActiveFilters = computed(() => {
  return Boolean(searchQuery.value.trim().length > 0 || rsvpFilter.value !== 'ALL')
})

function clearFilters() {
  searchQuery.value = ''
  rsvpFilter.value = 'ALL'
}

// Party Groups computed
const partyGroups = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  const map = new Map<string, SeatingGuestRecord[]>()
  for (const g of guests.value) {
    const party = g.partyName?.trim() || 'Ungrouped Guests'
    if (!map.has(party)) map.set(party, [])
    map.get(party)!.push(g)
  }
  return Array.from(map.entries())
    .map(([partyName, partyGuests]) => {
      let filtered = partyGuests
      if (q) {
        filtered = partyGuests.filter((g) => {
          const name = guestDisplayName(g).toLowerCase()
          const email = (g.email || '').toLowerCase()
          return name.includes(q) || email.includes(q) || partyName.toLowerCase().includes(q)
        })
      }
      return {
        name: partyName,
        guests: filtered,
        totalGuests: partyGuests.length,
      }
    })
    .filter((group) => group.guests.length > 0)
})

const isSearchModalOpen = ref(false)

const areAllAccordionsCollapsed = computed(() => {
  if (selectedTab.value === 'groups') {
    const names = partyGroups.value.map((p) => p.name)
    return names.length > 0 && names.every((name) => isPartyCollapsed(name))
  }
  if (selectedTab.value === 'checked-in') {
    const labels = checkedInSections.value.map((s) => s.label)
    return labels.length > 0 && labels.every((label) => isCheckedInSectionCollapsed(label))
  }
  return false
})

function toggleAllJamAccordions() {
  if (selectedTab.value === 'groups') {
    const collapse = !areAllAccordionsCollapsed.value
    const next = { ...collapsedParties.value }
    for (const p of partyGroups.value) {
      next[p.name] = collapse
    }
    collapsedParties.value = next
    return
  }
  if (selectedTab.value === 'checked-in') {
    const collapse = !areAllAccordionsCollapsed.value
    const next = { ...collapsedCheckedInSections.value }
    for (const s of checkedInSections.value) {
      next[s.label] = collapse
    }
    collapsedCheckedInSections.value = next
  }
}

// Collapsible party groups state (default closed like tasks)
const collapsedParties = ref<Record<string, boolean>>({})

function togglePartyCollapse(partyName: string) {
  collapsedParties.value = {
    ...collapsedParties.value,
    [partyName]: !isPartyCollapsed(partyName),
  }
}

function isPartyCollapsed(partyName: string): boolean {
  return collapsedParties.value[partyName] ?? true
}

// Collapsible checked-in sections state (default closed like tasks)
const collapsedCheckedInSections = ref<Record<string, boolean>>({})

function toggleCheckedInSection(label: string) {
  collapsedCheckedInSections.value = {
    ...collapsedCheckedInSections.value,
    [label]: !isCheckedInSectionCollapsed(label),
  }
}

function isCheckedInSectionCollapsed(label: string): boolean {
  return collapsedCheckedInSections.value[label] ?? true
}

// Checked-In Sections computed
const checkedInSections = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  const checkedIn = guests.value.filter((g) => Boolean(g.checkedInAt))
  const awaiting = guests.value.filter((g) => !g.checkedInAt && (g.isAttending || g.rsvpStatus === 'GOING'))
  const filterList = (list: SeatingGuestRecord[]) => {
    if (!q) return list
    return list.filter((g) => {
      const name = guestDisplayName(g).toLowerCase()
      const email = (g.email || '').toLowerCase()
      return name.includes(q) || email.includes(q)
    })
  }
  return [
    { label: 'Checked In', count: checkedIn.length, guests: filterList(checkedIn), isCheckedIn: true },
    { label: 'Awaiting Check-in (Attending)', count: awaiting.length, guests: filterList(awaiting), isCheckedIn: false },
  ]
})

// Tab Navigation Buttons
const tabButtons = computed(() => [
  {
    key: 'guest-list' as const,
    label: 'Guest List',
    count: guestCount.value,
    icon: 'i-lucide-users',
  },
  {
    key: 'groups' as const,
    label: 'Parties',
    count: partyGroups.value.filter((p) => p.name !== 'Ungrouped Guests').length,
    icon: 'i-lucide-users-round',
  },
  {
    key: 'checked-in' as const,
    label: 'Checked In',
    count: checkedInCount.value,
    icon: 'i-lucide-qr-code',
  },
])

// Multi-selection helpers
const allFilteredSelected = computed(() => {
  if (!filteredGuests.value.length) return false
  return filteredGuests.value.every((g) => selectedGuestIds.value.has(g._id))
})

const someFilteredSelected = computed(() => {
  if (!filteredGuests.value.length) return false
  const selected = filteredGuests.value.filter((g) => selectedGuestIds.value.has(g._id))
  return selected.length > 0 && selected.length < filteredGuests.value.length
})

function toggleSelectAll(val?: boolean) {
  const shouldSelect = typeof val === 'boolean' ? val : !allFilteredSelected.value
  if (shouldSelect) {
    for (const g of filteredGuests.value) {
      selectedGuestIds.value.add(g._id)
    }
  } else {
    for (const g of filteredGuests.value) {
      selectedGuestIds.value.delete(g._id)
    }
  }
}

function toggleGuestSelection(guestId: string) {
  if (selectedGuestIds.value.has(guestId)) {
    selectedGuestIds.value.delete(guestId)
  } else {
    selectedGuestIds.value.add(guestId)
  }
}

function clearSelection() {
  selectedGuestIds.value.clear()
}

// Data Loading
async function load() {
  if (!gatheringId.value) return
  loading.value = true
  try {
    const [gatheringData, guestsData] = await Promise.all([
      seating.getGathering(gatheringId.value),
      seating.listGuests(gatheringId.value),
    ])
    gathering.value = gatheringData
    guests.value = guestsData.guests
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
    toast.add({ title: 'Could not load guest list', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    loading.value = false
    finishPageTransition()
  }
}

onMounted(() => {
  load()
})

// Guest Actions
function openAddGuestModal() {
  if (guestListFull.value) {
    toast.add({
      title: 'Guest List Full',
      description: 'Your plan guest limit has been reached. Please upgrade to add more guests.',
      color: 'warning',
    })
    return
  }
  addForm.firstName = ''
  addForm.lastName = ''
  addForm.email = ''
  addForm.partyName = ''
  addForm.rsvpStatus = 'PENDING'
  addForm.pax = 1
  isAddGuestModalOpen.value = true
}

async function handleAddGuest() {
  if (!addForm.email.trim()) {
    toast.add({ title: 'Email is required', color: 'warning' })
    return
  }
  saving.value = true
  try {
    const primaryFullName = `${addForm.firstName.trim()} ${addForm.lastName.trim()}`.trim() || addForm.email.trim()
    const primaryParty = addForm.partyName.trim() || (addForm.pax > 1 ? `${primaryFullName}'s Party` : undefined)
    const paxCount = Math.max(1, Math.min(addForm.pax || 1, 20))

    // 1. Create primary guest
    const newGuest = await seating.createGuest(gatheringId.value, {
      firstName: addForm.firstName.trim(),
      lastName: addForm.lastName.trim(),
      email: addForm.email.trim().toLowerCase(),
      partyName: primaryParty,
    })
    markJamStepCompletedLocally(gatheringId.value, 'guests', true)

    if (addForm.rsvpStatus && addForm.rsvpStatus !== 'PENDING') {
      await seating.updateGuest(gatheringId.value, newGuest._id, {
        rsvpStatus: addForm.rsvpStatus,
        isAttending: addForm.rsvpStatus === 'GOING',
      })
    }

    // 2. Companions need no email, and follow the guest's reply
    if (paxCount > 1) {
      await seating.saveGuestCompanions(
        gatheringId.value,
        newGuest._id,
        Array.from({ length: paxCount - 1 }, () => ({})),
      )
    }

    toast.add({
      title: 'Guest registered',
      description: paxCount > 1
        ? `Added ${primaryFullName} + ${paxCount - 1} companion(s) (${paxCount} pax total).`
        : 'Guest added successfully',
      color: 'success',
    })
    isAddGuestModalOpen.value = false
    await load()
  } catch (error) {
    toast.add({ title: 'Could not add guest', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    saving.value = false
  }
}

const editingIsCompanion = computed(() => Boolean(
  guests.value.find((guest) => guest._id === editingGuestId.value)?.companionOf,
))

function companionOfName(guest: SeatingGuestRecord): string {
  const primary = guests.value.find((item) => item._id === guest.companionOf)
  return primary ? guestDisplayName(primary) : 'a guest'
}

function companionCount(guest: SeatingGuestRecord): number {
  return guests.value.filter((item) => item.companionOf === guest._id).length
}

function openEditGuestModal(guest: SeatingGuestRecord) {
  editingGuestId.value = guest._id
  editForm.firstName = guest.firstName || ''
  editForm.lastName = guest.lastName || ''
  editForm.email = guest.email || ''
  editForm.partyName = guest.partyName || ''
  editForm.rsvpStatus = guest.rsvpStatus || 'PENDING'
  isEditGuestModalOpen.value = true
}

async function handleEditGuest() {
  if (!editingGuestId.value) return
  saving.value = true
  try {
    await seating.updateGuest(gatheringId.value, editingGuestId.value, {
      firstName: editForm.firstName.trim() || undefined,
      lastName: editForm.lastName.trim() || undefined,
      email: editForm.email.trim().toLowerCase() || undefined,
      partyName: editForm.partyName.trim(),
      // A companion follows the reply of the guest who brought them.
      ...(editingIsCompanion.value
        ? {}
        : { rsvpStatus: editForm.rsvpStatus, isAttending: editForm.rsvpStatus === 'GOING' }),
    })
    toast.add({ title: 'Guest updated successfully', color: 'success' })
    isEditGuestModalOpen.value = false
    await load()
  } catch (error) {
    toast.add({ title: 'Could not update guest', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    saving.value = false
  }
}

async function handleQuickStatusChange(guest: SeatingGuestRecord, select: HTMLSelectElement) {
  const status = select.value as RsvpStatus
  // A guest invited by email alone can't be marked as coming until they have a name.
  if (status === 'GOING' && guestNeedsName(guest)) {
    select.value = guest.rsvpStatus || 'PENDING'
    openEditGuestModal(guest)
    editForm.rsvpStatus = 'GOING'
    toast.add({ title: 'Add their name first', description: 'A guest needs a name to be marked as going.', color: 'warning' })
    return
  }
  try {
    await seating.updateGuest(gatheringId.value, guest._id, {
      rsvpStatus: status,
      isAttending: status === 'GOING',
    })
    toast.add({ title: `RSVP updated to ${status}`, color: 'success' })
    await load()
  } catch (error) {
    toast.add({ title: 'Could not update RSVP status', description: getApiErrorMessage(error), color: 'error' })
  }
}

function promptDeleteGuest(guest: SeatingGuestRecord) {
  const companions = companionCount(guest)
  if (companions && !confirm(`Removing ${guestDisplayName(guest)} also removes their ${companions === 1 ? 'companion' : `${companions} companions`}. Continue?`)) {
    return
  }
  guestToDelete.value = guest
  isDeleteConfirmOpen.value = true
}

async function confirmDeleteGuest() {
  if (!guestToDelete.value) return
  saving.value = true
  try {
    await seating.deleteGuest(gatheringId.value, guestToDelete.value._id)
    selectedGuestIds.value.delete(guestToDelete.value._id)
    toast.add({ title: 'Guest removed', color: 'success' })
    isDeleteConfirmOpen.value = false
    guestToDelete.value = null
    await load()
  } catch (error) {
    toast.add({ title: 'Could not delete guest', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    saving.value = false
  }
}

async function deleteSelectedGuests() {
  if (!selectedGuestIds.value.size) return
  const count = selectedGuestIds.value.size
  if (!confirm(`Are you sure you want to remove ${count} selected guest(s)?`)) return

  saving.value = true
  try {
    for (const id of selectedGuestIds.value) {
      await seating.deleteGuest(gatheringId.value, id).catch(() => {})
    }
    selectedGuestIds.value.clear()
    toast.add({ title: `Removed ${count} guest(s)`, color: 'success' })
    await load()
  } catch (error) {
    toast.add({ title: 'Could not remove all selected guests', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    saving.value = false
  }
}

async function sendInviteToGuest(guestId: string) {
  try {
    if (!await confirmCardBeforeSending(gatheringId.value)) return
    const res = await seating.sendInvites(gatheringId.value, [guestId])
    toast.add({ title: 'Invitation sent', description: res.message, color: 'success' })
    await load()
  } catch (error) {
    toast.add({ title: 'Could not send invitation', description: getApiErrorMessage(error), color: 'error' })
  }
}

async function sendInvitesToSelected() {
  if (!selectedGuestIds.value.size) return
  sendingInvites.value = true
  try {
    if (!await confirmCardBeforeSending(gatheringId.value)) return
    const ids = Array.from(selectedGuestIds.value)
    const res = await seating.sendInvites(gatheringId.value, ids)
    toast.add({ title: 'Invitations dispatched', description: `Sent to ${res.sent} guests`, color: 'success' })
    await load()
  } catch (error) {
    toast.add({ title: 'Could not send invitations', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    sendingInvites.value = false
  }
}

// Add to Party Modal state & actions
const isAddToPartyModalOpen = ref(false)
const partyInputName = ref('')

const existingPartyNames = computed(() => {
  const set = new Set<string>()
  for (const g of guests.value) {
    if (g.partyName?.trim() && g.partyName.trim() !== 'Ungrouped Guests') {
      set.add(g.partyName.trim())
    }
  }
  return Array.from(set).sort()
})

function openAddToPartyModal() {
  if (!selectedGuestIds.value.size) return
  partyInputName.value = ''
  isAddToPartyModalOpen.value = true
}

async function submitAddToParty() {
  const targetParty = partyInputName.value.trim()
  if (!targetParty || !selectedGuestIds.value.size) return
  saving.value = true
  const count = selectedGuestIds.value.size
  try {
    for (const id of selectedGuestIds.value) {
      await seating.updateGuest(gatheringId.value, id, { partyName: targetParty })
    }
    toast.add({
      title: 'Party Assigned',
      description: `Added ${count} guest${count === 1 ? '' : 's'} to party "${targetParty}"`,
      color: 'success',
    })
    isAddToPartyModalOpen.value = false
    selectedGuestIds.value.clear()
    await load()
  } catch (error) {
    toast.add({
      title: 'Could not update party',
      description: getApiErrorMessage(error),
      color: 'error',
    })
  } finally {
    saving.value = false
  }
}

async function sendInvitesToAllPending() {
  sendingInvites.value = true
  try {
    if (!await confirmCardBeforeSending(gatheringId.value)) return
    const res = await seating.sendInvites(gatheringId.value)
    toast.add({ title: 'Invitations dispatched', description: `Sent: ${res.sent}, Skipped: ${res.skipped}`, color: 'success' })
    await load()
  } catch (error) {
    toast.add({ title: 'Could not send invitations', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    sendingInvites.value = false
  }
}

async function resendQrPass(guestId: string) {
  try {
    await seating.resendPass(gatheringId.value, guestId)
    toast.add({ title: 'Personal QR pass sent to guest email', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not send QR pass', description: getApiErrorMessage(error), color: 'error' })
  }
}

async function exportGuestsCsv() {
  exportingCsv.value = true
  try {
    const blob = await seating.exportGuests(gatheringId.value)
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `guest-list-${gathering.value?.name || 'jam'}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
    toast.add({ title: 'Guest list exported to CSV', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Could not export guest list', description: getApiErrorMessage(error), color: 'error' })
  } finally {
    exportingCsv.value = false
  }
}

function getTableLabel(tableId: string | null): string {
  if (!tableId || !gathering.value) return 'Not seated'
  const table = gathering.value.tables?.find((t) => t._id === tableId)
  return table?.label || 'Not seated'
}
</script>

<template>
  <div
    class="guests-page-root w-full h-[calc(100dvh-64px)] grid grid-cols-1 lg:grid-cols-4 overflow-hidden bg-bread-50/30"
  >
    <!-- Navbar Teleport Actions -->
    <ClientOnly>
      <!-- Desktop Navbar Actions (Right Side) -->
      <Teleport to="#navbar-actions">
        <div class="flex items-center gap-2">
          <UButton
            :to="`/jam/rsvps/${gatheringId}`"
            icon="i-lucide-calendar"
            color="neutral"
            variant="ghost"
            size="sm"
            class="cursor-pointer font-sans"
            @click="followLink($event, `/jam/rsvps/${gatheringId}`)"
          >
            RSVP Manager
          </UButton>
          <UButton
            icon="i-lucide-download"
            color="neutral"
            variant="outline"
            size="sm"
            :loading="exportingCsv"
            class="cursor-pointer font-sans"
            @click="exportGuestsCsv"
          >
            Export CSV
          </UButton>
          <UButton
            v-if="pendingCount > 0"
            icon="i-lucide-mail"
            color="red"
            variant="soft"
            size="sm"
            :loading="sendingInvites"
            :disabled="sendingInvites"
            class="cursor-pointer font-sans"
            @click="sendInvitesToAllPending"
          >
            Invite All ({{ pendingCount }})
          </UButton>
          <UButton
            icon="i-lucide-mails"
            color="neutral"
            variant="outline"
            size="sm"
            class="lg:hidden cursor-pointer font-sans"
            @click="isBulkInviteOpen = true"
          >
            Bulk Invite
          </UButton>
          <UButton
            icon="i-lucide-copy"
            color="neutral"
            variant="outline"
            size="sm"
            class="lg:hidden cursor-pointer font-sans"
            @click="isImportOpen = true"
          >
            Import CSV
          </UButton>
          <UButton
            icon="i-lucide-user-plus"
            color="red"
            size="sm"
            class="cursor-pointer font-sans"
            @click="openAddGuestModal"
          >
            Add Guest
          </UButton>
        </div>
      </Teleport>

      <!-- Mobile Navbar Actions (Left Toggle Button Menu) -->
      <Teleport to="#navbar-mobile-actions">
        <div class="space-y-2 w-full">
          <UButton
            icon="i-lucide-user-plus"
            color="red"
            size="md"
            block
            class="w-full justify-center font-bold shadow-xs cursor-pointer"
            @click="openAddGuestModal"
          >
            Add New Guest
          </UButton>
          <UButton
            v-if="pendingCount > 0"
            icon="i-lucide-mail"
            color="red"
            variant="soft"
            size="sm"
            block
            :loading="sendingInvites"
            :disabled="sendingInvites"
            class="w-full justify-center cursor-pointer font-sans"
            @click="sendInvitesToAllPending"
          >
            Invite All Pending ({{ pendingCount }})
          </UButton>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <UButton
              icon="i-lucide-mails"
              color="neutral"
              variant="outline"
              size="sm"
              class="w-full justify-center cursor-pointer"
              @click="isBulkInviteOpen = true"
            >
              Bulk Invite
            </UButton>
            <UButton
              icon="i-lucide-copy"
              color="neutral"
              variant="outline"
              size="sm"
              class="w-full justify-center cursor-pointer"
              @click="isImportOpen = true"
            >
              Import CSV
            </UButton>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <UButton
              icon="i-lucide-download"
              color="neutral"
              variant="outline"
              size="sm"
              :loading="exportingCsv"
              class="w-full justify-center cursor-pointer"
              @click="exportGuestsCsv"
            >
              Export CSV
            </UButton>
            <UButton
              icon="i-lucide-calendar"
              color="neutral"
              variant="outline"
              size="sm"
              class="w-full justify-center cursor-pointer"
              @click.prevent="startPageTransition(`/jam/rsvps/${gatheringId}`)"
            >
              RSVPs
            </UButton>
          </div>
        </div>
      </Teleport>
    </ClientOnly>

    <!-- ================= LEFT DIVISION (col-span-1): Navigation & Guest Metrics (Hidden on Mobile) ================= -->
    <aside
      class="hidden lg:flex lg:col-span-1 w-full bg-white border-b lg:border-b-0 shadow-xs flex-col justify-between lg:sticky lg:top-16 lg:h-[calc(100dvh-64px)] z-20 overflow-y-auto p-4 sm:p-5 lg:p-6 space-y-6"
    >
      <div class="space-y-6">
        <!-- 1. Guest Views (Navigation Buttons - 2x2 Grid) -->
        <div class="space-y-2">
          <div class="flex items-center justify-between pb-0.5">
            <h2 class="font-bold font-serif text-sm text-highlighted">
              Navigation
            </h2>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="btn in tabButtons"
              :key="btn.key"
              type="button"
              class="w-full flex items-center justify-between p-2.5 rounded-xl border text-left cursor-pointer transition-all min-w-0"
              :class="selectedTab === btn.key
                ? 'bg-red-500 border-red-500 text-white shadow-xs font-semibold'
                : 'bg-white border-bread-200/80 text-jam-800 hover:bg-bread-50 hover:text-jam-900'"
              @click="selectedTab = btn.key"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <UIcon
                  :name="btn.icon"
                  class="size-4 shrink-0"
                  :class="selectedTab === btn.key ? 'text-white' : 'text-red-500'"
                />
                <span class="text-xs font-sans truncate">{{ btn.label }}</span>
              </div>
              <span
                class="text-[10px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ml-1"
                :class="selectedTab === btn.key ? 'bg-white/20 text-white' : 'bg-bread-100 text-jam-700'"
              >
                {{ btn.count }}
              </span>
            </button>
          </div>
        </div>

        <!-- 3. Guest Overview (Metrics) -->
        <div class="space-y-3">
          <div class="flex items-center justify-between pb-1">
            <h2 class="font-bold font-serif text-sm text-highlighted">
              Guest Overview
            </h2>
            <span class="text-xs text-muted font-sans font-medium">
              {{ guestCount }} / {{ maxGuests }} total
            </span>
          </div>

          <!-- Status Metrics Tiles (Attending, Pending, Declined) -->
          <div class="grid grid-cols-3 gap-2">
            <!-- Attending (Green) -->
            <button
              type="button"
              class="bg-emerald-50/70 border border-emerald-200/60 rounded-xl p-2.5 flex flex-col justify-between transition-all hover:bg-emerald-50 text-left cursor-pointer"
              :class="rsvpFilter === 'GOING' ? 'ring-2 ring-emerald-400 bg-emerald-100/60 shadow-xs' : ''"
              :title="rsvpFilter === 'GOING' ? 'Click to show all guests' : 'Filter by Attending'"
              @click="rsvpFilter = rsvpFilter === 'GOING' ? 'ALL' : 'GOING'"
            >
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-emerald-700 font-sans">Attending</span>
                <UIcon name="i-lucide-check-circle-2" class="size-3.5 text-emerald-500" />
              </div>
              <span class="text-xl sm:text-2xl font-bold font-serif text-emerald-800 tracking-tight mt-1">
                {{ goingCount }}
              </span>
            </button>

            <!-- Pending (Amber) -->
            <button
              type="button"
              class="bg-amber-50/70 border border-amber-200/70 rounded-xl p-2.5 flex flex-col justify-between transition-all hover:bg-amber-100/60 text-left cursor-pointer"
              :class="rsvpFilter === 'PENDING' ? 'ring-2 ring-amber-400 bg-amber-100/80 shadow-xs' : ''"
              :title="rsvpFilter === 'PENDING' ? 'Click to show all guests' : 'Filter by Pending'"
              @click="rsvpFilter = rsvpFilter === 'PENDING' ? 'ALL' : 'PENDING'"
            >
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-amber-700 font-sans">Pending</span>
                <UIcon name="i-lucide-clock" class="size-3.5 text-amber-500" />
              </div>
              <span class="text-xl sm:text-2xl font-bold font-serif text-amber-900 tracking-tight mt-1">
                {{ pendingCount }}
              </span>
            </button>

            <!-- Declined (Red) -->
            <button
              type="button"
              class="bg-red-50/60 border border-red-200/60 rounded-xl p-2.5 flex flex-col justify-between transition-all hover:bg-red-100/50 text-left cursor-pointer"
              :class="rsvpFilter === 'NOT_GOING' ? 'ring-2 ring-red-400 bg-red-100/80 shadow-xs' : ''"
              :title="rsvpFilter === 'NOT_GOING' ? 'Click to show all guests' : 'Filter by Declined'"
              @click="rsvpFilter = rsvpFilter === 'NOT_GOING' ? 'ALL' : 'NOT_GOING'"
            >
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-red-700 font-sans">Declined</span>
                <UIcon name="i-lucide-x-circle" class="size-3.5 text-red-500" />
              </div>
              <span class="text-xl sm:text-2xl font-bold font-serif text-red-800 tracking-tight mt-1">
                {{ notGoingCount }}
              </span>
            </button>
          </div>

          <!-- Secondary Metrics: Invitations & Email Credits -->
          <div class="grid grid-cols-2 gap-2 pt-1">
            <div class="bg-jam-50/60 border border-bread-200/60 rounded-xl p-2.5 flex flex-col justify-between">
              <span class="text-[11px] font-semibold text-jam-700 font-sans">Invites Sent</span>
              <span class="text-lg sm:text-xl font-bold font-serif text-highlighted tracking-tight mt-1">
                {{ invitesSentCount }}/{{ guestCount }}
              </span>
            </div>

            <div class="bg-jam-50/60 border border-bread-200/60 rounded-xl p-2.5 flex flex-col justify-between">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-jam-700 font-sans">Email Credits</span>
                <a
                  :href="`/user/jam-upgrade/${gatheringId}`"
                  class="text-[10px] text-jam-700 hover:text-jam-800 font-semibold underline cursor-pointer"
                  @click="followLink($event, `/user/jam-upgrade/${gatheringId}`)"
                >
                  Upgrade
                </a>
              </div>
              <span class="text-lg sm:text-xl font-bold font-serif text-highlighted tracking-tight mt-1">
                {{ emailCreditsRemaining }}
              </span>
            </div>
          </div>

          <!-- Response Rate Progress Card -->
          <div class="bg-jam-50/70 border border-bread-200/60 rounded-xl p-3.5 space-y-2">
            <div class="flex items-center justify-between text-xs font-sans">
              <span class="font-semibold text-jam-800">Response Rate</span>
              <span class="font-bold font-serif text-black text-sm">{{ responseRate }}%</span>
            </div>
            <UProgress :model-value="responseRate" color="jam" size="xs" />
            <div class="flex items-center justify-between text-[11px] text-muted font-sans pt-0.5">
              <span>{{ responseCount }} of {{ guestCount }} responded</span>
              <span v-if="goingCount > 0" class="text-emerald-700 font-semibold">
                {{ goingCount }} attending
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Left Panel Bottom Links -->
      <div class="space-y-2 pt-4">
        <UButton
          icon="i-lucide-mails"
          color="neutral"
          variant="outline"
          size="sm"
          block
          class="w-full justify-center"
          @click="isBulkInviteOpen = true"
        >
          Bulk Invite
        </UButton>
        <UButton
          icon="i-lucide-copy"
          color="neutral"
          variant="outline"
          size="sm"
          block
          class="w-full justify-center"
          @click="isImportOpen = true"
        >
          Import Guests
        </UButton>
        <UButton
          icon="i-lucide-user-plus"
          color="red"
          size="md"
          block
          class="w-full font-semibold shadow-xs justify-center py-2.5 transition-all hover:shadow hover:brightness-105 active:scale-[0.99] cursor-pointer"
          @click="openAddGuestModal"
        >
          Add New Guest
        </UButton>
      </div>
    </aside>

    <!-- ================= RIGHT DIVISION (col-span-3): Scrollable Guests View ================= -->
    <main
      class="col-span-1 lg:col-span-3 w-full h-[calc(100dvh-64px)] flex flex-col min-h-0 overflow-hidden bg-jam-50/30"
    >
      <!-- Mobile Top Toolbar (< md) -->
      <header
        class="md:hidden bg-white/95 backdrop-blur border-b border-bread-200/80 px-4 py-3 flex items-center justify-between gap-2 shrink-0 z-20"
      >
        <div class="flex items-center gap-1.5 min-w-0">
          <USelect
            v-model="selectedTab"
            :items="tabButtons"
            value-key="key"
            label-key="label"
            icon="i-lucide-layers"
            size="sm"
            class="w-28 sm:w-32 text-xs font-sans shrink-0 rounded-full"
            :ui="{
              base: 'rounded-full bg-red-500 text-white ring-0 hover:bg-red-600',
              value: 'text-white',
              leadingIcon: 'text-white',
              trailingIcon: 'text-white',
            }"
          />
          <USelect
            v-model="rsvpFilter"
            :items="rsvpFilterOptions"
            value-key="key"
            label-key="label"
            icon="i-lucide-list-filter"
            size="sm"
            :disabled="selectedTab !== 'guest-list'"
            class="w-26 sm:w-28 text-xs font-sans shrink-0 rounded-full"
            :ui="{
              base: 'rounded-full bg-red-500 text-white ring-0 hover:bg-red-600 disabled:opacity-50',
              value: 'text-white',
              leadingIcon: 'text-white',
              trailingIcon: 'text-white',
            }"
          />
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <UButton
            :icon="areAllAccordionsCollapsed ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down'"
            color="neutral"
            variant="outline"
            size="sm"
            class="rounded-full size-9 p-0 justify-center shrink-0 cursor-pointer"
            :title="areAllAccordionsCollapsed ? 'Expand All' : 'Collapse All'"
            :aria-label="areAllAccordionsCollapsed ? 'Expand All' : 'Collapse All'"
            :disabled="selectedTab === 'guest-list'"
            @click="toggleAllJamAccordions"
          />
          <UButton
            icon="i-lucide-search"
            :color="searchQuery.trim() ? 'red' : 'neutral'"
            :variant="searchQuery.trim() ? 'soft' : 'outline'"
            size="sm"
            class="rounded-full size-9 p-0 justify-center shrink-0 cursor-pointer"
            aria-label="Search guests"
            @click="isSearchModalOpen = true"
          />
        </div>
      </header>

      <!-- Tablet & Desktop Top Sticky Toolbar (md+) -->
      <header
        class="hidden md:flex bg-white/95 backdrop-blur border-b border-bread-200/80 px-4 sm:px-6 py-3.5 flex-wrap items-center justify-between gap-3 shrink-0 z-10"
      >
        <!-- Mobile Tab Switcher (Visible on mobile/tablet since left sidebar is hidden) -->
        <div class="lg:hidden w-full flex items-center p-1 bg-jam-100/80 border border-bread-200/60 rounded-xl gap-1">
          <button
            v-for="btn in tabButtons"
            :key="btn.key"
            type="button"
            class="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer truncate"
            :class="selectedTab === btn.key ? 'bg-red-500 text-white shadow-xs' : 'text-jam-800 hover:bg-white/60'"
            @click="selectedTab = btn.key"
          >
            <UIcon :name="btn.icon" class="size-3.5 shrink-0" />
            <span class="truncate">{{ btn.label }}</span>
          </button>
        </div>

        <!-- Search and Quick RSVP Filter -->
        <div class="flex flex-col gap-2.5 flex-1 min-w-0 w-full">
          <!-- Row 1: Search input & Clear filter button grouped on the same row -->
          <div class="flex items-center gap-2 w-full max-w-xl">
            <UInput
              v-model="searchQuery"
              icon="i-lucide-search"
              type="search"
              placeholder="Search guests by name, email, party, or table..."
              class="flex-1 min-w-0"
            />
            <UButton
              v-if="hasActiveFilters"
              icon="i-lucide-filter-x"
              color="neutral"
              variant="ghost"
              size="sm"
              class="font-sans cursor-pointer text-red-600 hover:text-red-700 hover:bg-red-50 shrink-0"
              @click="clearFilters"
            >
              <span class="hidden sm:inline">Clear filters</span>
              <span class="sm:hidden">Clear</span>
            </UButton>
          </div>

          <!-- Row 2: Quick RSVP Filter Pills on the next row below the searchbar -->
          <div
            v-if="selectedTab === 'guest-list'"
            class="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-1 px-1"
          >
            <div class="inline-flex items-center p-0.5 bg-jam-100/70 border border-bread-200/50 rounded-lg text-xs font-medium font-sans shrink-0">
              <button
                v-for="opt in rsvpFilterOptions"
                :key="opt.key"
                type="button"
                class="px-2.5 py-1 rounded-md transition-all cursor-pointer select-none inline-flex items-center gap-1.5"
                :class="rsvpFilter === opt.key ? 'bg-white text-highlighted shadow-xs font-semibold' : 'text-muted hover:text-highlighted'"
                @click="rsvpFilter = opt.key"
              >
                <span v-if="opt.key === 'GOING'" class="size-1.5 rounded-full bg-emerald-500" />
                <span v-else-if="opt.key === 'PENDING'" class="size-1.5 rounded-full bg-amber-500" />
                <span v-else-if="opt.key === 'NOT_GOING'" class="size-1.5 rounded-full bg-red-500" />
                {{ opt.label }}
              </button>
            </div>
          </div>
        </div>
      </header>

      <!-- Scrollable Body -->
      <div class="flex-1 overflow-y-auto p-4 pb-20 sm:p-6 md:pb-6 space-y-5 min-h-0 relative">
        <!-- Guest List Full Upgrade Notice -->
        <UAlert
          v-if="guestListFull"
          color="warning"
          variant="subtle"
          title="Guest list full"
          :description="`Your plan guest limit has been reached (${guestCount}/${maxGuests}). Upgrade your plan to invite more guests.`"
          class="mb-2"
        >
          <template #actions>
            <UButton
              :to="`/user/jam-upgrade/${gatheringId}`"
              color="warning"
              variant="soft"
              size="xs"
              icon="i-lucide-arrow-up-circle"
              class="cursor-pointer"
              @click="followLink($event, `/user/jam-upgrade/${gatheringId}`)"
            >
              Upgrade Plan
            </UButton>
          </template>
        </UAlert>

        <!-- Loading State -->
        <div v-if="loading" class="flex flex-col items-center justify-center py-20 text-muted">
          <UIcon name="i-lucide-loader-circle" class="size-8 animate-spin text-primary" />
          <p class="mt-3 text-sm font-medium">Loading your guest list...</p>
        </div>

        <!-- Empty Overall Guest List State -->
        <div
          v-else-if="guests.length === 0"
          class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-bread-300 bg-white/70 px-6 py-16 text-center shadow-xs"
        >
          <div class="size-12 rounded-full bg-red-50 flex items-center justify-center text-red-500 mb-3">
            <UIcon name="i-lucide-users" class="size-6" />
          </div>
          <h3 class="text-base font-semibold text-highlighted">No guests yet</h3>
          <p class="mt-1 max-w-sm text-xs text-muted">
            Add guests one at a time or import from another Jam to start sending invitations.
          </p>
          <div class="mt-5 flex flex-wrap items-center justify-center gap-2">
            <UButton
              icon="i-lucide-user-plus"
              color="red"
              size="sm"
              @click="openAddGuestModal"
            >
              Add Guest
            </UButton>
            <UButton
              icon="i-lucide-copy"
              color="neutral"
              variant="outline"
              size="sm"
              @click="isImportOpen = true"
            >
              Import Guests
            </UButton>
          </div>
        </div>

        <!-- Tab 1: Guest List Table -->
        <template v-else-if="selectedTab === 'guest-list'">
          <!-- Search / Filter Empty State -->
          <div
            v-if="filteredGuests.length === 0"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-bread-300 bg-white/70 px-6 py-14 text-center shadow-xs"
          >
            <UIcon name="i-lucide-search-x" class="size-8 text-muted mb-2" />
            <p class="text-sm font-medium text-highlighted">No guests match your search or filter</p>
            <p class="mt-1 max-w-sm text-xs text-muted">
              Try a different search query or select "All" from the RSVP status filter.
            </p>
            <UButton
              color="neutral"
              variant="ghost"
              size="xs"
              class="mt-3 cursor-pointer text-red-600 hover:text-red-700"
              @click="clearFilters"
            >
              Clear filters
            </UButton>
          </div>

          <!-- Guest List Views: Dedicated Mobile Cards (md:hidden) & Desktop Table (hidden md:block) -->
          <div
            v-else
            class="space-y-3"
            :class="selectedGuestIds.size > 0 ? 'pb-32 md:pb-24' : ''"
          >
            <!-- ================= MOBILE CARD LIST (md:hidden) ================= -->
            <div class="md:hidden space-y-2.5">
              <!-- Mobile Select All Bar -->
              <div class="flex items-center justify-between px-3.5 py-2.5 bg-white rounded-xl border border-bread-200/90 shadow-2xs text-xs">
                <label class="flex items-center gap-2.5 cursor-pointer font-semibold text-jam-900 select-none">
                  <input
                    type="checkbox"
                    :checked="allFilteredSelected"
                    :indeterminate="someFilteredSelected && !allFilteredSelected"
                    class="rounded border-jam-300 text-red-600 focus:ring-red-500 cursor-pointer size-4"
                    @change="toggleSelectAll(($event.target as HTMLInputElement).checked)"
                  />
                  <span>Select All</span>
                  <span class="text-muted font-normal">({{ filteredGuests.length }})</span>
                </label>
                <span class="text-[11px] text-muted font-medium">
                  {{ selectedGuestIds.size ? `${selectedGuestIds.size} checked` : `${filteredGuests.length} guests` }}
                </span>
              </div>

              <!-- Mobile Guest Cards -->
              <div
                v-for="guest in filteredGuests"
                :key="guest._id"
                class="bg-white rounded-2xl border transition-all p-3.5 shadow-2xs relative flex items-start gap-2.5"
                :class="selectedGuestIds.has(guest._id)
                  ? 'bg-red-50/35 border-red-300/70'
                  : 'border-bread-200/90 hover:border-bread-300'"
              >
                <!-- Checkbox -->
                <input
                  type="checkbox"
                  :checked="selectedGuestIds.has(guest._id)"
                  class="mt-1 size-4.5 rounded border-jam-300 text-red-600 focus:ring-red-500 cursor-pointer shrink-0"
                  @change="toggleGuestSelection(guest._id)"
                />

                <!-- Avatar -->
                <div class="size-8 rounded-full bg-jam-100 text-jam-800 font-bold text-xs flex items-center justify-center shrink-0 uppercase mt-0.5">
                  {{ (guest.firstName?.[0] || guest.email?.[0] || '?') }}
                </div>

                <!-- Main Content Area -->
                <div class="min-w-0 flex-1 space-y-1">
                  <!-- Row 1: Guest name (left) & Right button (right) -->
                  <div class="flex items-start justify-between gap-2">
                    <div class="font-bold text-sm text-highlighted wrap-break-word leading-tight flex-1 min-w-0">
                      {{ guestDisplayName(guest) }}
                      <span v-if="guestNeedsName(guest)" class="text-[10px] text-amber-600 font-normal italic ml-1">
                        (Waiting for name)
                      </span>
                    </div>

                    <!-- Right Button: Edit Button -->
                    <div class="shrink-0 -mr-1 -mt-1">
                      <UButton
                        color="neutral"
                        variant="ghost"
                        size="xs"
                        icon="i-lucide-pencil"
                        title="Edit Guest"
                        class="cursor-pointer"
                        @click="openEditGuestModal(guest)"
                      />
                    </div>
                  </div>

                  <!-- Row 2: Email & Badge statuses on one row -->
                  <div class="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    <p class="text-xs text-muted font-mono truncate min-w-0 flex-1">
                      {{ guest.email || 'No email' }}
                    </p>

                    <!-- Badges -->
                    <div class="flex items-center gap-1.5 shrink-0">
                      <!-- Seated / Unseated Badge -->
                      <span
                        v-if="guest.tableId && guest.seatNumber"
                        class="inline-flex items-center gap-1 font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-2 py-0.5 rounded-full text-[10.5px]"
                      >
                        <span class="size-1.5 rounded-full bg-emerald-500" />
                        Seated
                      </span>
                      <span
                        v-else
                        class="inline-flex items-center font-medium text-muted bg-stone-100/90 border border-stone-200/70 px-2 py-0.5 rounded-full text-[10.5px]"
                      >
                        Unseated
                      </span>

                      <!-- RSVP Status Badge -->
                      <div class="flex items-center">
                        <span
                          v-if="guest.companionOf"
                          class="text-[10.5px] px-2 py-0.5 rounded-full font-semibold border"
                          :class="guest.rsvpStatus === 'GOING' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'"
                        >
                          {{ guest.rsvpStatus === 'GOING' ? 'Going' : 'Pending' }}
                        </span>
                        <select
                          v-else
                          :value="guest.rsvpStatus || 'PENDING'"
                          class="text-[10.5px] font-bold rounded-full px-2 py-0.5 border cursor-pointer focus:outline-none"
                          :class="{
                            'bg-emerald-50 text-emerald-800 border-emerald-200': guest.rsvpStatus === 'GOING',
                            'bg-rose-50 text-rose-800 border-rose-200': guest.rsvpStatus === 'NOT_GOING',
                            'bg-amber-50 text-amber-800 border-amber-200': !guest.rsvpStatus || guest.rsvpStatus === 'PENDING',
                          }"
                          @change="handleQuickStatusChange(guest, $event.target as HTMLSelectElement)"
                        >
                          <option value="GOING">Going</option>
                          <option value="PENDING">Pending</option>
                          <option value="NOT_GOING">Declined</option>
                        </select>
                      </div>

                      <!-- Checked-in Badge (if present) -->
                      <span
                        v-if="guest.checkedInAt"
                        class="inline-flex items-center gap-1 text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded-full"
                      >
                        <UIcon name="i-lucide-check" class="size-2.5" /> Checked In
                      </span>
                    </div>
                  </div>

                  <!-- Extra details (Companion / Party) below if present -->
                  <div v-if="guest.companionOf || guest.partyName" class="pt-0.5">
                    <p v-if="guest.companionOf" class="text-[11px] text-muted wrap-break-word" data-testid="companion-of">
                      +1 of <strong class="font-medium text-jam-800">{{ companionOfName(guest) }}</strong>
                    </p>
                    <p v-else-if="guest.partyName" class="text-[11px] text-muted wrap-break-word">
                      Party: <strong class="font-medium text-jam-800">{{ guest.partyName }}</strong>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <!-- ================= DESKTOP TABLE VIEW (hidden md:block) ================= -->
            <div class="hidden md:block relative rounded-xl border border-bread-200/80 bg-white shadow-xs overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr class="bg-bread-50/60 border-b border-bread-200/80 text-[11px] font-semibold text-jam-800 uppercase tracking-wider">
                      <th class="py-3 px-3.5 w-10 text-center">
                        <input
                          type="checkbox"
                          :checked="allFilteredSelected"
                          :indeterminate="someFilteredSelected && !allFilteredSelected"
                          class="rounded border-jam-300 text-red-600 focus:ring-red-500 cursor-pointer"
                          @change="toggleSelectAll(($event.target as HTMLInputElement).checked)"
                        />
                      </th>
                      <th class="py-3 px-3">Guest Name & Party</th>
                      <th class="py-3 px-3">Email Address</th>
                      <th class="py-3 px-3">RSVP Status</th>
                      <th class="py-3 px-3">Table & Seat</th>
                      <th class="py-3 px-3">Invitation</th>
                      <th class="py-3 px-3">Check-in</th>
                      <th class="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-bread-100 bg-white">
                    <tr
                      v-for="guest in filteredGuests"
                      :key="guest._id"
                      class="hover:bg-bread-50/30 transition-colors"
                      :class="{ 'bg-red-50/20': selectedGuestIds.has(guest._id) }"
                    >
                      <!-- Checkbox -->
                      <td class="py-3 px-3.5 text-center">
                        <input
                          type="checkbox"
                          :checked="selectedGuestIds.has(guest._id)"
                          class="rounded border-jam-300 text-red-600 focus:ring-red-500 cursor-pointer"
                          @change="toggleGuestSelection(guest._id)"
                        />
                      </td>

                      <!-- Guest Name & Party -->
                      <td class="py-3 px-3">
                        <div class="flex items-center gap-2.5">
                          <div class="size-7 rounded-full bg-jam-100 text-jam-800 font-bold text-xs flex items-center justify-center shrink-0 uppercase">
                            {{ (guest.firstName?.[0] || guest.email?.[0] || '?') }}
                          </div>
                          <div class="min-w-0">
                            <div class="font-bold text-highlighted wrap-break-word">
                              {{ guestDisplayName(guest) }}
                              <span v-if="guestNeedsName(guest)" class="text-[10px] text-amber-600 font-normal italic ml-1">
                                (Waiting for name)
                              </span>
                            </div>
                            <div v-if="guest.companionOf" class="text-[10.5px] text-muted wrap-break-word" data-testid="companion-of">
                              +1 of <strong class="font-medium text-jam-700">{{ companionOfName(guest) }}</strong>
                            </div>
                            <div v-else-if="guest.partyName" class="text-[10.5px] text-muted wrap-break-word">
                              Party: <strong class="font-medium text-jam-700">{{ guest.partyName }}</strong>
                            </div>
                          </div>
                        </div>
                      </td>

                      <!-- Email Address -->
                      <td class="py-3 px-3">
                        <span class="font-mono text-xs text-jam-700 truncate block max-w-44">
                          {{ guest.email || '—' }}
                        </span>
                      </td>

                      <!-- RSVP Status Dropdown -->
                      <td class="py-3 px-3">
                        <span
                          v-if="guest.companionOf"
                          class="text-[11px] text-muted"
                          title="A companion follows the reply of the guest who brought them"
                        >
                          {{ guest.rsvpStatus === 'GOING' ? 'Going' : 'Pending' }}
                        </span>
                        <select
                          v-else
                          :value="guest.rsvpStatus || 'PENDING'"
                          class="text-[11px] font-bold rounded-lg px-2 py-0.5 border cursor-pointer focus:outline-none"
                          :class="{
                            'bg-emerald-50 text-emerald-800 border-emerald-200': guest.rsvpStatus === 'GOING',
                            'bg-rose-50 text-rose-800 border-rose-200': guest.rsvpStatus === 'NOT_GOING',
                            'bg-amber-50 text-amber-800 border-amber-200': !guest.rsvpStatus || guest.rsvpStatus === 'PENDING',
                          }"
                          @change="handleQuickStatusChange(guest, $event.target as HTMLSelectElement)"
                        >
                          <option value="GOING">Going</option>
                          <option value="PENDING">Pending</option>
                          <option value="NOT_GOING">Declined</option>
                        </select>
                      </td>

                      <!-- Table & Seat -->
                      <td class="py-3 px-3">
                        <span
                          v-if="guest.tableId && guest.seatNumber"
                          class="inline-flex items-center gap-1 font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 px-2 py-0.5 rounded-lg text-[11px]"
                        >
                          <UIcon name="i-lucide-layout-grid" class="size-3" />
                          {{ getTableLabel(guest.tableId) }}, Seat {{ guest.seatNumber }}
                        </span>
                        <span v-else class="text-[11px] text-muted italic">
                          Unassigned
                        </span>
                      </td>

                      <!-- Invitation Sent -->
                      <td class="py-3 px-3">
                        <span
                          v-if="guest.inviteSentAt"
                          class="text-[11px] text-emerald-700 font-medium flex items-center gap-1"
                          :title="guest.inviteSentAt"
                        >
                          <UIcon name="i-lucide-check-circle-2" class="size-3.5" />
                          Sent
                        </span>
                        <span v-else class="text-[11px] text-muted">
                          Not sent
                        </span>
                      </td>

                      <!-- Check-in Status -->
                      <td class="py-3 px-3">
                        <span
                          v-if="guest.checkedInAt"
                          class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-100/70 border border-emerald-300 px-2 py-0.5 rounded-md"
                        >
                          <UIcon name="i-lucide-check" class="size-3" /> Checked In
                        </span>
                        <span v-else class="text-[11px] text-muted">
                          Pending
                        </span>
                      </td>

                      <!-- Actions -->
                      <td class="py-3 px-3 text-right">
                        <div class="flex items-center justify-end gap-1">
                          <UButton
                            v-if="guest.email"
                            color="neutral"
                            variant="ghost"
                            size="xs"
                            icon="i-lucide-send"
                            title="Send / Resend Invitation Email"
                            class="cursor-pointer"
                            @click="sendInviteToGuest(guest._id)"
                          />
                          <UButton
                            v-if="guest.rsvpStatus === 'GOING' && guest.email"
                            color="neutral"
                            variant="ghost"
                            size="xs"
                            icon="i-lucide-qr-code"
                            title="Resend QR Pass"
                            class="cursor-pointer"
                            @click="resendQrPass(guest._id)"
                          />
                          <UButton
                            color="neutral"
                            variant="ghost"
                            size="xs"
                            icon="i-lucide-pencil"
                            title="Edit Guest"
                            class="cursor-pointer"
                            @click="openEditGuestModal(guest)"
                          />
                          <UButton
                            color="error"
                            variant="ghost"
                            size="xs"
                            icon="i-lucide-trash-2"
                            title="Remove Guest"
                            class="cursor-pointer"
                            @click="promptDeleteGuest(guest)"
                          />
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </template>

        <!-- Tab 2: Parties / Groups (Collapsible Accordions) -->
        <template v-else-if="selectedTab === 'groups'">
          <div
            v-if="partyGroups.length === 0"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-bread-300 bg-white/70 px-6 py-14 text-center shadow-xs"
          >
            <div class="size-12 rounded-full bg-red-50 flex items-center justify-center text-red-500 mb-3">
              <UIcon name="i-lucide-users-round" class="size-6" />
            </div>
            <p class="text-sm font-semibold text-highlighted">No parties configured</p>
            <p class="mt-1 max-w-sm text-xs text-muted">
              Assign a party name when adding or editing guests to group families or guest parties together.
            </p>
          </div>

          <div v-else class="space-y-3">
            <div
              v-for="party in partyGroups"
              :key="party.name"
              class="rounded-2xl border border-bread-200/90 bg-white shadow-xs overflow-hidden transition-all"
            >
              <!-- Accordion Header Button -->
              <button
                type="button"
                class="w-full flex items-center justify-between gap-3 p-3.5 sm:px-4 bg-bread-50/50 hover:bg-bread-50/90 transition-colors cursor-pointer select-none text-left"
                :class="{ 'border-b border-bread-200/80': !isPartyCollapsed(party.name) }"
                @click="togglePartyCollapse(party.name)"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="size-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <UIcon name="i-lucide-users-round" class="size-4" />
                  </div>
                  <div class="min-w-0">
                    <span class="font-bold text-highlighted text-sm truncate block">
                      {{ party.name }}
                    </span>
                  </div>
                  <UBadge color="neutral" variant="subtle" size="xs" class="font-medium shrink-0 ml-1">
                    {{ party.guests.length }} guest{{ party.guests.length === 1 ? '' : 's' }}
                  </UBadge>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-[11px] text-muted hidden sm:inline">
                    {{ isPartyCollapsed(party.name) ? 'Expand' : 'Collapse' }}
                  </span>
                  <UIcon
                    name="i-lucide-chevron-down"
                    class="size-4 text-jam-500 transition-transform duration-200"
                    :class="{ '-rotate-90': isPartyCollapsed(party.name) }"
                  />
                </div>
              </button>

              <!-- Collapsible Content (Accordion Body) -->
              <div v-show="!isPartyCollapsed(party.name)">
                <ul class="divide-y divide-bread-100">
                  <li
                    v-for="guest in party.guests"
                    :key="guest._id"
                    class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-bread-50/20 transition-colors"
                  >
                    <div>
                      <p class="font-medium text-highlighted wrap-break-word">{{ guestDisplayName(guest) }}</p>
                      <p class="text-xs text-muted">{{ guest.email || 'No email' }}</p>
                    </div>
                    <div class="flex items-center gap-2">
                      <UBadge
                        :color="guest.rsvpStatus === 'GOING' ? 'success' : guest.rsvpStatus === 'NOT_GOING' ? 'error' : 'warning'"
                        variant="subtle"
                        size="xs"
                        class="capitalize"
                      >
                        {{ guest.rsvpStatus || 'Pending' }}
                      </UBadge>
                      <UButton
                        size="xs"
                        variant="ghost"
                        color="neutral"
                        icon="i-lucide-pencil"
                        title="Edit Guest"
                        class="cursor-pointer"
                        @click="openEditGuestModal(guest)"
                      />
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </template>

        <!-- Tab 3: Checked In (Collapsible Accordions) -->
        <template v-else-if="selectedTab === 'checked-in'">
          <div class="space-y-3">
            <div
              v-for="section in checkedInSections"
              :key="section.label"
              class="rounded-2xl border border-bread-200/90 bg-white shadow-xs overflow-hidden transition-all"
            >
              <!-- Accordion Header Button -->
              <button
                type="button"
                class="w-full flex items-center justify-between gap-3 p-3.5 sm:px-4 bg-bread-50/50 hover:bg-bread-50/90 transition-colors cursor-pointer select-none text-left"
                :class="{ 'border-b border-bread-200/80': !isCheckedInSectionCollapsed(section.label) }"
                @click="toggleCheckedInSection(section.label)"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <div
                    class="size-7 rounded-lg flex items-center justify-center shrink-0"
                    :class="section.isCheckedIn ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'"
                  >
                    <UIcon :name="section.isCheckedIn ? 'i-lucide-check-circle-2' : 'i-lucide-clock'" class="size-4" />
                  </div>
                  <div class="min-w-0">
                    <span class="font-bold text-highlighted text-sm truncate block">
                      {{ section.label }}
                    </span>
                  </div>
                  <UBadge color="neutral" variant="subtle" size="xs" class="font-medium shrink-0 ml-1">
                    {{ section.count }} guest{{ section.count === 1 ? '' : 's' }}
                  </UBadge>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-[11px] text-muted hidden sm:inline">
                    {{ isCheckedInSectionCollapsed(section.label) ? 'Expand' : 'Collapse' }}
                  </span>
                  <UIcon
                    name="i-lucide-chevron-down"
                    class="size-4 text-jam-500 transition-transform duration-200"
                    :class="{ '-rotate-90': isCheckedInSectionCollapsed(section.label) }"
                  />
                </div>
              </button>

              <!-- Collapsible Content (Accordion Body) -->
              <div v-show="!isCheckedInSectionCollapsed(section.label)">
                <ul v-if="section.guests.length > 0" class="divide-y divide-bread-100">
                  <li
                    v-for="guest in section.guests"
                    :key="guest._id"
                    class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-bread-50/20 transition-colors"
                  >
                    <div>
                      <p class="font-medium text-highlighted wrap-break-word">{{ guestDisplayName(guest) }}</p>
                      <p class="text-xs text-muted">
                        {{ guest.email || 'No email' }}
                        <span v-if="guest.checkedInAt" class="text-emerald-700 font-semibold ml-2">
                          • Checked in: {{ new Date(guest.checkedInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}
                        </span>
                      </p>
                    </div>
                    <div class="flex items-center gap-2">
                      <UButton
                        v-if="!guest.checkedInAt && guest.email"
                        color="red"
                        variant="outline"
                        size="xs"
                        icon="i-lucide-qr-code"
                        @click="resendQrPass(guest._id)"
                      >
                        Resend QR Pass
                      </UButton>
                      <UBadge
                        v-else-if="guest.checkedInAt"
                        color="success"
                        variant="subtle"
                        size="xs"
                      >
                        Present
                      </UBadge>
                    </div>
                  </li>
                </ul>
                <div v-else class="p-6 text-center text-xs text-muted">
                  No guests in this section.
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ================= MOBILE STICKY BOTTOM PANEL (md:hidden) ================= -->
        <Transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="opacity-0 translate-y-full"
          enter-to-class="opacity-100 translate-y-0"
          leave-active-class="transition duration-150 ease-in"
          leave-from-class="opacity-100 translate-y-0"
          leave-to-class="opacity-0 translate-y-full"
        >
          <div
            v-if="selectedGuestIds.size > 0"
            class="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-bread-200 shadow-2xl px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] space-y-2"
          >
            <!-- Top line indicator -->
            <div class="flex items-center justify-between px-1">
              <div class="flex items-center gap-1.5">
                <span class="size-2 rounded-full bg-red-500 animate-pulse" />
                <span class="text-xs font-bold text-jam-900">
                  {{ selectedGuestIds.size }} guest{{ selectedGuestIds.size === 1 ? '' : 's' }} selected
                </span>
              </div>
              <button
                type="button"
                class="text-[11px] font-semibold text-jam-700 hover:text-jam-950 cursor-pointer"
                @click="clearSelection"
              >
                Clear
              </button>
            </div>

            <!-- 3 Buttons Row -->
            <div class="grid grid-cols-3 gap-1.5">
              <UButton
                color="red"
                variant="solid"
                size="sm"
                icon="i-lucide-mail"
                :loading="sendingInvites"
                class="w-full justify-center text-[11px] font-bold shadow-xs cursor-pointer px-1 py-2"
                @click="sendInvitesToSelected"
              >
                Send invitation
              </UButton>
              <UButton
                color="neutral"
                variant="outline"
                size="sm"
                icon="i-lucide-users"
                :disabled="saving"
                class="w-full justify-center text-[11px] font-semibold cursor-pointer px-1 py-2 bg-white"
                @click="openAddToPartyModal"
              >
                Add to party
              </UButton>
              <UButton
                color="error"
                variant="outline"
                size="sm"
                icon="i-lucide-trash-2"
                :loading="saving"
                class="w-full justify-center text-[11px] font-semibold cursor-pointer px-1 py-2 bg-white"
                @click="deleteSelectedGuests"
              >
                Delete guests
              </UButton>
            </div>
          </div>
        </Transition>

        <!-- ================= DESKTOP STICKY FLOATING ACTION BAR (hidden md:flex) ================= -->
        <div
          v-if="selectedGuestIds.size > 0"
          class="hidden md:flex sticky bottom-4 z-30 items-center justify-between gap-3 rounded-2xl border border-red-200 bg-white/95 backdrop-blur px-5 py-3 shadow-lg"
        >
          <div class="flex items-center gap-2">
            <span class="size-2 rounded-full bg-red-500" />
            <span class="text-sm font-semibold text-highlighted">
              {{ selectedGuestIds.size }} guest{{ selectedGuestIds.size === 1 ? '' : 's' }} selected
            </span>
          </div>
          <div class="flex items-center gap-2">
            <UButton
              color="red"
              size="sm"
              icon="i-lucide-mail"
              :loading="sendingInvites"
              class="font-semibold cursor-pointer shadow-xs"
              @click="sendInvitesToSelected"
            >
              Send invitation
            </UButton>
            <UButton
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-users"
              :disabled="saving"
              class="font-semibold cursor-pointer"
              @click="openAddToPartyModal"
            >
              Add to party
            </UButton>
            <UButton
              color="error"
              variant="outline"
              size="sm"
              icon="i-lucide-trash-2"
              :loading="saving"
              class="font-semibold cursor-pointer"
              @click="deleteSelectedGuests"
            >
              Delete guests
            </UButton>
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              :disabled="saving || sendingInvites"
              @click="clearSelection"
            >
              Clear
            </UButton>
          </div>
        </div>
      </div>
    </main>

    <!-- ----------------- ADD GUEST MODAL ----------------- -->
    <UModal v-model:open="isAddGuestModalOpen" title="Add New Guest" :ui="jamModalUi">
      <template #content>
        <div class="p-4 sm:p-5 space-y-4">
          <div class="grid grid-cols-2 gap-2 sm:gap-3">
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">First Name</label>
              <input
                v-model="addForm.firstName"
                type="text"
                placeholder="First name"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">Last Name</label>
              <input
                v-model="addForm.lastName"
                type="text"
                placeholder="Last name"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-jam-900 mb-1">Email Address *</label>
            <input
              v-model="addForm.email"
              type="email"
              placeholder="guest@example.com"
              class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">Party / Group Name</label>
              <input
                v-model="addForm.partyName"
                type="text"
                placeholder="e.g. VIP, Smith Family"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">Initial RSVP</label>
              <select
                v-model="addForm.rsvpStatus"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500 font-semibold"
              >
                <option value="PENDING">Pending (Awaiting Reply)</option>
                <option value="GOING">Going (Attending)</option>
                <option value="NOT_GOING">Not Going (Declined)</option>
              </select>
            </div>
          </div>

          <!-- Pax / Registered Companions -->
          <div class="bg-jam-50/80 border border-jam-200/90 rounded-xl p-3 space-y-2">
            <div class="flex items-center justify-between">
              <div>
                <label class="block text-xs font-semibold text-jam-900">Total Pax / Seats</label>
                <p class="text-[11px] text-muted">Total number of guests registered under this entry</p>
              </div>
              <div class="flex items-center gap-1.5 bg-white border border-jam-300/80 rounded-lg p-0.5 shadow-2xs">
                <button
                  type="button"
                  class="size-6 rounded flex items-center justify-center font-bold text-jam-800 hover:bg-jam-100 cursor-pointer disabled:opacity-30"
                  :disabled="addForm.pax <= 1"
                  @click="addForm.pax = Math.max(1, addForm.pax - 1)"
                >
                  -
                </button>
                <input
                  v-model.number="addForm.pax"
                  type="number"
                  min="1"
                  max="20"
                  class="w-10 text-center font-bold font-mono text-xs text-jam-900 focus:outline-none"
                />
                <button
                  type="button"
                  class="size-6 rounded flex items-center justify-center font-bold text-jam-800 hover:bg-jam-100 cursor-pointer disabled:opacity-30"
                  :disabled="addForm.pax >= 20"
                  @click="addForm.pax = Math.min(20, addForm.pax + 1)"
                >
                  +
                </button>
              </div>
            </div>

            <!-- Preview of registered companions -->
            <div v-if="addForm.pax > 1" class="pt-2 border-t border-jam-200/70 text-xs">
              <span class="text-jam-700 font-medium text-[11px] block mb-1">
                Listed with no email, until you add their names:
              </span>
              <div class="space-y-1 max-h-28 overflow-y-auto pr-1">
                <div
                  v-for="n in (addForm.pax - 1)"
                  :key="n"
                  class="flex items-center gap-2 px-2 py-1 bg-white/95 border border-bread-200 rounded-lg text-[11px] text-jam-800 font-mono shadow-2xs"
                >
                  <UIcon name="i-lucide-user-plus" class="size-3 text-jam-500 shrink-0" />
                  <span class="truncate">
                    {{ addForm.firstName.trim() || 'Guest' }}'s companion {{ n }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2 border-t border-bread-200/60">
            <UButton color="neutral" variant="ghost" size="sm" @click="isAddGuestModalOpen = false">
              Cancel
            </UButton>
            <UButton
              color="jam"
              variant="solid"
              size="sm"
              class="bg-jam-800 hover:bg-jam-900 text-white font-bold"
              :loading="saving"
              @click="handleAddGuest"
            >
              Add Guest
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <!-- ----------------- EDIT GUEST MODAL ----------------- -->
    <UModal v-model:open="isEditGuestModalOpen" title="Edit Guest Details" :ui="jamModalUi">
      <template #content>
        <div class="p-4 sm:p-5 space-y-4">
          <div class="grid grid-cols-2 gap-2 sm:gap-3">
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">First Name</label>
              <input
                v-model="editForm.firstName"
                type="text"
                placeholder="First name"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">Last Name</label>
              <input
                v-model="editForm.lastName"
                type="text"
                placeholder="Last name"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-jam-900 mb-1">
              Email Address<span v-if="editingIsCompanion" class="text-muted font-normal"> (optional for a companion)</span>
            </label>
            <input
              v-model="editForm.email"
              type="email"
              placeholder="guest@example.com"
              class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">Party / Group Name</label>
              <input
                v-model="editForm.partyName"
                type="text"
                placeholder="e.g. VIP, Family"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">RSVP Status</label>
              <p v-if="editingIsCompanion" class="text-[11px] text-muted pt-1.5">
                Follows the reply of the guest who brought them.
              </p>
              <select
                v-else
                v-model="editForm.rsvpStatus"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-1.5 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500 font-semibold"
              >
                <option value="GOING">Going (Attending)</option>
                <option value="PENDING">Pending (Awaiting Reply)</option>
                <option value="NOT_GOING">Not Going (Declined)</option>
              </select>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2 border-t border-bread-200/60">
            <UButton color="neutral" variant="ghost" size="sm" @click="isEditGuestModalOpen = false">
              Cancel
            </UButton>
            <UButton
              color="jam"
              variant="solid"
              size="sm"
              class="bg-jam-800 hover:bg-jam-900 text-white font-bold"
              :loading="saving"
              @click="handleEditGuest"
            >
              Save Changes
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <!-- ----------------- BULK INVITE MODAL ----------------- -->
    <UModal v-model:open="isBulkInviteOpen" title="Send Bulk Email Invitations" :ui="jamModalUi">
      <template #content>
        <div class="p-4 sm:p-5">
          <JamBulkInvite
            :gathering-id="gatheringId"
            @sent="load()"
          />
        </div>
      </template>
    </UModal>

    <!-- ----------------- IMPORT GUESTS MODAL ----------------- -->
    <UModal v-model:open="isImportOpen" title="Import Guests from Another Jam" :ui="jamModalUi">
      <template #content>
        <div class="p-4 sm:p-5">
          <JamGuestImport
            :gathering-id="gatheringId"
            :guest-count="guests.length"
            start-open
            @imported="isImportOpen = false; load()"
          />
        </div>
      </template>
    </UModal>

    <!-- ----------------- DELETE CONFIRM MODAL ----------------- -->
    <UModal v-model:open="isDeleteConfirmOpen" title="Remove Guest" :ui="jamCompactModalUi">
      <template #content>
        <div class="p-4 sm:p-5 space-y-3">
          <p class="text-xs sm:text-sm text-jam-800">
            Are you sure you want to remove <strong>{{ guestToDelete ? guestDisplayName(guestToDelete) : 'this guest' }}</strong> from the guest list?
          </p>
          <div class="flex justify-end gap-2 pt-2 border-t border-bread-200/60">
            <UButton color="neutral" variant="ghost" size="sm" @click="isDeleteConfirmOpen = false">
              Cancel
            </UButton>
            <UButton
              color="error"
              variant="solid"
              size="sm"
              :loading="saving"
              @click="confirmDeleteGuest"
            >
              Delete Guest
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <!-- ----------------- ADD TO PARTY MODAL ----------------- -->
    <UModal v-model:open="isAddToPartyModalOpen" title="Add to Party" :ui="jamCompactModalUi">
      <template #content>
        <div class="p-4 sm:p-5 space-y-4">
          <div>
            <h3 class="font-serif font-bold text-base text-jam-900">Assign Guests to Party</h3>
            <p class="text-xs text-muted mt-0.5">
              Assign {{ selectedGuestIds.size }} selected guest{{ selectedGuestIds.size === 1 ? '' : 's' }} to a party group.
            </p>
          </div>

          <div class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-jam-900 mb-1">Party / Group Name</label>
              <input
                v-model="partyInputName"
                type="text"
                placeholder="e.g. Dela Cruz Family, College Friends"
                class="w-full bg-jam-50/50 border border-bread-200/90 rounded-lg px-3 py-2 text-xs text-jam-900 focus:outline-none focus:ring-1 focus:ring-jam-500"
                autofocus
                @keydown.enter.prevent="submitAddToParty"
              />
            </div>

            <!-- Existing Parties Quick Selector -->
            <div v-if="existingPartyNames.length > 0" class="space-y-1.5 pt-1">
              <span class="text-[11px] font-semibold text-muted block">Or pick from existing parties:</span>
              <div class="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                <button
                  v-for="pName in existingPartyNames"
                  :key="pName"
                  type="button"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium border transition-all cursor-pointer"
                  :class="partyInputName === pName
                    ? 'bg-red-500 border-red-500 text-white shadow-2xs font-semibold'
                    : 'bg-bread-50 border-bread-200/80 text-jam-800 hover:bg-bread-100'"
                  @click="partyInputName = pName"
                >
                  {{ pName }}
                </button>
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-3 border-t border-bread-200/60">
            <UButton color="neutral" variant="ghost" size="sm" @click="isAddToPartyModalOpen = false">
              Cancel
            </UButton>
            <UButton
              color="red"
              variant="solid"
              size="sm"
              :disabled="!partyInputName.trim()"
              :loading="saving"
              @click="submitAddToParty"
            >
              Add to Party
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <!-- Mobile Floating Add Guest Button -->
    <UButton
      icon="i-lucide-user-plus"
      color="red"
      size="lg"
      class="md:hidden fixed bottom-5 right-5 z-30 rounded-full size-12 p-0 justify-center shadow-lg cursor-pointer"
      aria-label="Add new guest"
      @click="openAddGuestModal"
    />

    <!-- Mobile Search Modal -->
    <UModal
      v-model:open="isSearchModalOpen"
      title="Search Guests"
      :ui="{
        content: 'w-[calc(100vw-2rem)] sm:w-full max-w-sm sm:max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden',
        header: 'border-b border-bread-200/60 p-4 bg-bread-50/50',
        body: 'p-4 space-y-3 font-sans',
        footer: 'px-4 pb-4 pt-0 flex justify-end gap-2 font-sans',
      }"
    >
      <template #body>
        <UInput
          v-model="searchQuery"
          icon="i-lucide-search"
          type="search"
          placeholder="Search guests by name, email, party, or table..."
          autofocus
          class="w-full"
        />
        <p class="text-xs text-muted">
          {{ filteredGuests.length }} matching guest{{ filteredGuests.length === 1 ? '' : 's' }}
        </p>
      </template>
      <template #footer>
        <UButton
          v-if="searchQuery.trim()"
          color="neutral"
          variant="outline"
          size="sm"
          class="cursor-pointer"
          @click="searchQuery = ''"
        >
          Clear
        </UButton>
        <UButton
          color="red"
          size="sm"
          class="cursor-pointer"
          @click="isSearchModalOpen = false"
        >
          Done
        </UButton>
      </template>
    </UModal>
  </div>
</template>
