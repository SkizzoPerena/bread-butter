<script lang="ts" setup>
import { DateFormatter } from '@internationalized/date'
import type { TableColumn } from '@nuxt/ui'
import type { EventRecord, GuestRecord, RsvpSummary } from '~/types/event'
import { reportApiError } from '~/types/auth'
import { useEvents } from '~/composables/useEvents'
import { useGuests } from '~/composables/useGuests'
import { useEventGuestsManager, addGuestSchema, editGuestSchema } from '~/composables/useEventGuestsManager'
import type { GuestTableRow } from '~/composables/useEventGuestsManager'
import { useEventGuestGroupsManager } from '~/composables/useEventGuestGroupsManager'
import { useEventGuestRolesAndTablesManager } from '~/composables/useEventGuestRolesAndTablesManager'
import type { GuestRoleRecord } from '~/types/guest_role'
import { markStepCompletedLocally } from '~/composables/useEventFlowProgress'

definePageMeta({
  layout: 'event-sub-navbar',
  key: (route) => route.fullPath,
  useLogo: true,
  title: 'Guest List',
  bgClass: 'bg-orange-50'
})

useWeddingFonts()

const df = new DateFormatter('en-US', { dateStyle: 'medium' })

const toast = useToast()
const route = useRoute()
const { fetchEvent } = useEvents()
const { fetchGuestsByEvent } = useGuests()
const { isUiOnlyMode, loadPageData } = useApiMode()
const { setActiveEvent } = useActiveEvent()
const { isExporting, exportEventPdf } = useEventPdfExport()
const { finishPageTransition } = usePageTransition()

const eventId = computed(() => {
  const value = route.query.eventId
  return typeof value === 'string' ? value : ''
})

const eventRecord = ref<EventRecord | null>(null)
const rsvpSummary = ref<RsvpSummary | null>(null)
const guestList = ref<GuestRecord[]>([])
const isLoadingEvent = ref(false)
const isLoadingGuests = ref(false)

const isEventCancelled = computed(() => eventRecord.value?.status === 'CANCELLED')
const eventTitle = computed(() => eventRecord.value?.eventName ?? '')
const eventDateLabel = computed(() => {
  const dateValue = eventRecord.value?.eventDate
  return dateValue ? df.format(new Date(dateValue)) : ''
})

const UBadge = resolveComponent('UBadge')
const UCheckbox = resolveComponent('UCheckbox')

const reloadGuestDataRef = ref<((targetEventId?: string) => Promise<void>) | null>(null)
const guestRoles = ref<GuestRoleRecord[]>([])
const selectedTab = ref('guest-list')

const {
  isAddGuestModalOpen,
  isEditGuestModalOpen,
  isSubmittingGuest,
  isUpdatingGuest,
  sendingGuestId,
  isInvitingAll,
  isSendingSelectedInvites,
  deletingGuestId,
  isRemoveGuestModalOpen,
  guestToRemove,
  isNoQuestionsWarningOpen,
  addGuestState,
  editGuestState,
  mutationsDisabled,
  tableRows,
  isGuestListEmpty,
  guestListSize,
  invitationsSentCount,
  canInviteAll,
  canSendGuestInvite,
  remainingEmails,
  hasEmailCredits,
  rsvpStats,
  handleAddGuest,
  openEditGuestModal,
  closeEditGuestModal,
  handleEditGuest,
  openRemoveGuestModal,
  closeRemoveGuestModal,
  handleRemoveGuest,
  handleInviteAll,
  handleSendGuestInvite,
  handleSendSelectedInvites,
  confirmInviteWithoutQuestions,
} = useEventGuestsManager({
  eventId,
  eventRecord,
  isEventCancelled,
  rsvpSummary,
  guestList,
  isLoadingGuests,
  autoLoadGuests: false,
  onGuestListMutated: () => reloadGuestDataRef.value?.(),
})

async function sendSelectedInvitations() {
  const ids = Array.from(selectedGuestIds.value)
  if (!ids.length) {
    return
  }
  await handleSendSelectedInvites(ids)
}

const {
  isLoadingGroups,
  isGroupActionLoading,
  searchQuery,
  isGroupAssignmentModalOpen,
  isAddToExistingModalOpen,
  isRenameGroupModalOpen,
  groupAssignmentMode,
  createGroupName,
  renameGroupName,
  targetGroupId,
  groupOptions,
  assignableGroupOptions,
  displayRows,
  groupsBySection,
  isGroupsTabEmpty,
  showActionBar,
  selectedCount,
  selectedGuestIds,
  selectionContext,
  canGroupGuests,
  showCreateGroupHint,
  canRenameGroup,
  canUngroupAll,
  canAddToExistingGroup,
  assignModalGuestCount,
  allUngroupedVisibleSelected,
  someUngroupedVisibleSelected,
  canUngroupSingle,
  guestGroups,
  loadGuestGroups,
  clearSelection,
  toggleSelection,
  openGroupAssignmentModal,
  openAddToExistingModal,
  openAssignGuestsToGroupModal,
  closeAddToExistingModal,
  toggleSelectAllUngrouped,
  openRenameGroupModal,
  handleGroupAssignment,
  handleAddToExistingGroup,
  handleRenameGroup,
  handleRemoveGuestFromGroup,
  openRenameGroupModalForGroup,
  handleUngroupSingle,
  handleUngroupAll,
} = useEventGuestGroupsManager({
  eventId,
  tableRows,
  mutationsDisabled,
  isUiOnlyMode,
  guestRoles,
})

const {
  isLoadingRoles,
  isRoleTableActionLoading,
  isRoleAssignmentModalOpen,
  isRoleUnassignmentModalOpen,
  isTableAssignmentModalOpen,
  roleAssignmentMode,
  targetRoleId,
  targetUnassignRoleId,
  createRoleName,
  targetTableValue,
  roleOptions,
  unassignRoleOptions,
  tableOptions,
  tableAssignmentModalTitle,
  tableAssignmentGuestCount,
  tableAssignmentSubmitLabel,
  canAssignRole,
  canUnassignRole,
  canAssignTable,
  rolesBySection,
  tablesBySection,
  loadGuestRoles,
  loadEventTables,
  reloadAll,
  openRoleAssignmentModal,
  openRoleUnassignmentModal,
  openTableAssignmentModal,
  openGuestTableTransferModal,
  closeTableAssignmentModal,
  handleRoleAssignment,
  handleRoleUnassignment,
  handleRemoveGuestFromRole,
  handleUnassignGuestFromTable,
  handleTableAssignment,
} = useEventGuestRolesAndTablesManager({
  eventId,
  guestList,
  guestRoles,
  tableRows,
  selectedGuestIds,
  mutationsDisabled,
  isUiOnlyMode,
  searchQuery,
  onGuestListMutated: () => reloadGuestDataRef.value?.(),
  clearSelection,
})

// RSVP Filter state & options
type RsvpFilter = 'ALL' | 'ATTENDING' | 'PENDING' | 'NOT_ATTENDING'
const rsvpFilter = ref<RsvpFilter>('ALL')

const rsvpFilterOptions: { key: RsvpFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'ATTENDING', label: 'Attending' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'NOT_ATTENDING', label: 'Declined' },
]

// Metric counts
const attendingCount = computed(() => {
  if (rsvpSummary.value) return rsvpSummary.value.going
  return guestList.value.filter((g) => g.rsvp?.status === 'GOING').length
})

const pendingCount = computed(() => {
  if (rsvpSummary.value) return rsvpSummary.value.pending
  return guestList.value.filter((g) => !g.rsvp?.status || g.rsvp?.status === 'PENDING' || g.rsvp?.status === 'NO_RESPONSE').length
})

const declinedCount = computed(() => {
  if (rsvpSummary.value) return rsvpSummary.value.notGoing
  return guestList.value.filter((g) => g.rsvp?.status === 'NOT_GOING').length
})

const responseRate = computed(() => {
  if (guestListSize.value === 0) return 0
  const responses = rsvpStats.value.responses
  return Math.min(100, Math.round((responses / guestListSize.value) * 100))
})

// Mobile search modal & accordion collapse state (default closed like tasks)
const isSearchModalOpen = ref(false)
const collapsedEventSections = ref<Record<string, boolean>>({})

function isEventSectionCollapsed(key: string): boolean {
  return collapsedEventSections.value[key] ?? true
}

function toggleEventSectionCollapse(key: string) {
  collapsedEventSections.value = {
    ...collapsedEventSections.value,
    [key]: !isEventSectionCollapsed(key),
  }
}

const activeTabSectionKeys = computed<string[]>(() => {
  if (selectedTab.value === 'groups') {
    return groupsBySection.value.map((s) => `group:${s.groupId ?? 'ungrouped'}`)
  }
  if (selectedTab.value === 'roles') {
    return rolesBySection.value.map((s) => `role:${s.roleId}`)
  }
  if (selectedTab.value === 'tables') {
    return tablesBySection.value.map((s) => `table:${s.label}`)
  }
  return []
})

const areAllAccordionsCollapsed = computed(() => {
  if (activeTabSectionKeys.value.length === 0) return false
  return activeTabSectionKeys.value.every((key) => isEventSectionCollapsed(key))
})

function toggleAllGuestAccordions() {
  const next = !areAllAccordionsCollapsed.value
  const updated = { ...collapsedEventSections.value }
  for (const key of activeTabSectionKeys.value) {
    updated[key] = next
  }
  collapsedEventSections.value = updated
}

// Filtered rows by RSVP status
const filteredDisplayRows = computed(() => {
  if (rsvpFilter.value === 'ALL') return displayRows.value
  return displayRows.value.filter((row) => {
    if (rsvpFilter.value === 'ATTENDING') return row.rsvpStatus === 'Attending'
    if (rsvpFilter.value === 'NOT_ATTENDING') return row.rsvpStatus === 'Not Attending'
    if (rsvpFilter.value === 'PENDING') return row.rsvpStatus === 'Pending' || row.rsvpStatus === 'No Response'
    return true
  })
})

const hasActiveFilters = computed(() => {
  return Boolean(searchQuery.value.trim().length > 0 || rsvpFilter.value !== 'ALL')
})

function clearFilters() {
  searchQuery.value = ''
  rsvpFilter.value = 'ALL'
}

// Checkbox selection across filtered rows
const isAllFilteredVisibleSelected = computed(() => {
  const visible = filteredDisplayRows.value
  if (visible.length === 0) return false
  return visible.every((row) => selectedGuestIds.value.has(row.guestId))
})

const isSomeFilteredVisibleSelected = computed(() => {
  const visible = filteredDisplayRows.value
  if (visible.length === 0) return false
  const selected = visible.filter((row) => selectedGuestIds.value.has(row.guestId))
  return selected.length > 0 && selected.length < visible.length
})

function toggleSelectAllFilteredVisible(checked: boolean) {
  for (const row of filteredDisplayRows.value) {
    toggleSelection(row.guestId, checked)
  }
}

const guestModalUi = {
  header: 'bg-orange-500 border-none',
  title: 'text-white font-serif text-lg sm:text-xl',
  content: 'border-none ring-transparent w-[calc(100vw-2rem)] sm:w-full max-w-sm sm:max-w-md rounded-2xl',
  overlay: 'bg-orange-900/30',
}

const compactGuestModalUi = {
  title: 'text-base sm:text-lg font-semibold',
  content: 'border-none ring-transparent w-[calc(100vw-2rem)] sm:w-full max-w-sm sm:max-w-md rounded-2xl',
}

const tabButtons = computed(() => [
  {
    key: 'guest-list',
    label: 'Guest List',
    count: guestListSize.value,
    icon: 'i-lucide-users',
  },
  {
    key: 'groups',
    label: 'Groups',
    count: guestGroups.value.length,
    icon: 'i-lucide-users-round',
  },
  {
    key: 'roles',
    label: 'Roles',
    count: guestRoles.value.length,
    icon: 'i-lucide-theater',
  },
  {
    key: 'tables',
    label: 'Tables',
    count: tablesBySection.value.length,
    icon: 'i-lucide-layout-grid',
  },
])

const mobileTabItems = [
  {
    label: 'Guest List',
    value: 'guest-list',
    icon: 'i-lucide-users',
  },
  {
    label: 'Groups',
    value: 'groups',
    icon: 'i-lucide-users-round',
  },
  {
    label: 'Roles',
    value: 'roles',
    icon: 'i-lucide-theater',
  },
  {
    label: 'Tables',
    value: 'tables',
    icon: 'i-lucide-layout-grid',
  },
]

const isRolesTabEmpty = computed(
  () => rolesBySection.value.length === 0 && !isLoadingRoles.value
)

const isTablesTabEmpty = computed(() => tablesBySection.value.length === 0)

const showGuestListActionBar = computed(
  () => showActionBar.value && selectedTab.value === 'guest-list'
)

const showTablesActionBar = computed(
  () => showActionBar.value && selectedTab.value === 'tables'
)

const showGroupsActionBar = computed(
  () => showActionBar.value && selectedTab.value === 'groups' && canAddToExistingGroup.value
)

const canAssignUngroupedToGroup = computed(
  () => !mutationsDisabled.value && guestGroups.value.length > 0
)

const canAssignToExistingInModal = computed(
  () => guestGroups.value.length > 0
)

function rsvpStatusColor(status: string): 'success' | 'error' | 'warning' | 'secondary' {
  if (status === 'Attending') return 'success'
  if (status === 'Not Attending') return 'error'
  if (status === 'No Response') return 'warning'
  return 'secondary'
}

const bulkAddLink = computed(() => ({
  path: '/event/add-guests-bulk',
  query: eventId.value ? { eventId: eventId.value } : {},
}))

const rsvpMakerLink = computed(() => ({
  path: '/event/rsvp',
  query: eventId.value ? { eventId: eventId.value } : {},
}))

const emailCreditsLink = computed(() => {
  const id = eventId.value || (isUiOnlyMode.value ? 'mock-event-id' : '')
  return {
    path: '/event/email-credits',
    query: id ? { eventId: id } : {},
  }
})

// Guest Actions Pop-up Menu Items
function getGuestActionItems(guest: GuestTableRow) {
  const isSending = sendingGuestId.value === guest.guestId

  return [
    [
      {
        label: guest.invitationSent ? 'Resend Invitation' : 'Send Invitation',
        icon: guest.invitationSent ? 'i-lucide-mail-check' : 'i-lucide-send',
        disabled: mutationsDisabled.value || !guest.email || Boolean(sendingGuestId.value),
        loading: isSending,
        onSelect: () => handleSendGuestInvite(guest.guestId),
      },
      {
        label: 'Edit Guest',
        icon: 'i-lucide-pencil',
        disabled: mutationsDisabled.value,
        onSelect: () => openEditGuestModal(guest),
      },
      {
        label: 'Delete Guest',
        icon: 'i-lucide-trash-2',
        color: 'error' as const,
        disabled: mutationsDisabled.value,
        onSelect: () => openRemoveGuestModal(guest),
      },
    ],
  ]
}

const columns: TableColumn<GuestTableRow>[] = [
  {
    id: 'select',
    header: () =>
      h(UCheckbox, {
        modelValue: isAllFilteredVisibleSelected.value,
        indeterminate: isSomeFilteredVisibleSelected.value,
        disabled: mutationsDisabled.value || filteredDisplayRows.value.length === 0,
        'aria-label': 'Select all visible guests',
        'onUpdate:modelValue': (value: boolean | 'indeterminate') => {
          toggleSelectAllFilteredVisible(value === true)
        },
      }),
    cell: ({ row }) => {
      const person = row.original
      return h(UCheckbox, {
        modelValue: selectedGuestIds.value.has(person.guestId),
        disabled: mutationsDisabled.value,
        'aria-label': `Select ${person.displayName}`,
        'onUpdate:modelValue': (value: boolean | 'indeterminate') => {
          toggleSelection(person.guestId, value === true)
        },
      })
    },
  },
  {
    accessorKey: 'displayName',
    header: 'Name',
    cell: ({ row }) => {
      const person = row.original
      const showEnvelope =
        person.envelopeName.trim()
        && person.envelopeName.trim().toLowerCase()
          !== person.displayName.trim().toLowerCase()

      return h('div', { class: 'space-y-1' }, [
        h('span', { class: 'font-medium text-highlighted wrap-break-word' }, person.displayName),
        showEnvelope
          ? h('p', { class: 'text-xs text-muted wrap-break-word' }, `Envelope: ${person.envelopeName}`)
          : null,
        h('div', { class: 'flex flex-wrap gap-1' }, [
          person.groupName
            ? h(
                UBadge,
                { variant: 'subtle', color: 'orange', size: 'xs' },
                () => person.groupName
              )
            : null,
          ...(person.roleNames ?? []).map((roleName) =>
            h(
              UBadge,
              { variant: 'subtle', color: 'neutral', size: 'xs' },
              () => roleName
            )
          ),
        ]),
      ])
    },
  },
  { accessorKey: 'email', header: 'Email' },
  {
    accessorKey: 'tableLabel',
    header: 'Table',
    cell: ({ row }) => row.original.tableLabel ?? '—',
  },
  {
    accessorKey: 'rsvpStatus',
    header: 'RSVP Status',
    cell: ({ row }) => {
      const color = {
        Attending: 'success' as const,
        'Not Attending': 'error' as const,
        Pending: 'secondary' as const,
        'No Response': 'warning' as const,
      }[row.getValue('rsvpStatus') as string]

      return h(UBadge, { class: 'capitalize', variant: 'subtle', color }, () =>
        row.getValue('rsvpStatus')
      )
    },
  },
  {
    accessorKey: 'invitationSent',
    header: 'Invitation Sent',
    cell: ({ row }) => row.original.inviteDelivery,
  },
  {
    id: 'actions',
    header: '',
  },
]

async function loadGuestList(targetEventId: string) {
  isLoadingGuests.value = true
  try {
    guestList.value = await fetchGuestsByEvent(targetEventId)
    if (guestList.value.length > 0) {
      markStepCompletedLocally(targetEventId, 'guestList', true)
    } else {
      markStepCompletedLocally(targetEventId, 'guestList', false)
    }
  } catch (error) {
    reportApiError(toast, { title: 'Could not load guests', error })
    guestList.value = []
  } finally {
    isLoadingGuests.value = false
  }
}

async function reloadGuestData(targetEventId?: string) {
  const id = targetEventId ?? eventId.value
  if (!id) return
  await Promise.all([
    loadGuestList(id),
    loadGuestGroups(id),
    reloadAll(id),
  ])
}

reloadGuestDataRef.value = reloadGuestData

async function loadEventData() {
  if (!eventId.value && !isUiOnlyMode.value) {
    eventRecord.value = null
    rsvpSummary.value = null
    guestList.value = []
    return
  }

  const targetEventId = eventId.value || 'mock-event-id'
  isLoadingEvent.value = true

  try {
    const detail = await loadPageData({
      fetch: async () => fetchEvent(targetEventId),
      mock: () => ({
        event: {
          _id: targetEventId,
          eventType: 'WEDDING',
          eventName: "Jane & John's Wedding",
          description: 'Mock event',
          venue: 'Manila Cathedral',
          eventDate: '2026-05-18T00:00:00.000Z',
          status: 'ONGOING',
        } satisfies EventRecord,
        guestList: [],
        rsvpSummary: {
          totalSent: 100,
          going: 60,
          notGoing: 15,
          pending: 25,
        },
        tasks: null,
      }),
    })
    eventRecord.value = detail.event
    rsvpSummary.value = detail.rsvpSummary
    setActiveEvent(detail.event)

    await reloadGuestData(targetEventId)
  } catch (error) {
    reportApiError(toast, { title: 'Could not load event', error })
  } finally {
    isLoadingEvent.value = false
    finishPageTransition()
  }
}

onMounted(() => {
  if (!eventId.value && !isUiOnlyMode.value) {
    toast.add({
      title: 'Missing event',
      description: 'Open an event from your dashboard first.',
      color: 'error',
    })
    navigateTo('/')
    return
  }
  loadEventData()
})

watch(eventId, () => {
  loadEventData()
})
</script>

<template>
  <div
    class="guests-page-root w-full h-[calc(100dvh-64px)] grid grid-cols-1 lg:grid-cols-4 overflow-hidden bg-bread-50/30">
    <!-- Navbar Teleport Actions -->
    <ClientOnly>
      <!-- Desktop Navbar Actions -->
      <Teleport to="#navbar-actions">
        <div class="hidden sm:flex items-center gap-2">
          <UButton
            :to="rsvpMakerLink"
            icon="i-lucide-calendar"
            color="neutral"
            variant="ghost"
            size="sm"
            class="cursor-pointer font-sans"
          >
            RSVP Maker
          </UButton>
          <UButton
            icon="i-lucide-file-down"
            color="neutral"
            variant="outline"
            size="sm"
            :loading="isExporting"
            :disabled="!eventId || isExporting"
            class="cursor-pointer font-sans"
            @click="exportEventPdf(eventId, 'guests')"
          >
            Export PDF
          </UButton>
          <UButton
            v-if="canInviteAll"
            icon="i-lucide-mail"
            color="orange"
            variant="soft"
            size="sm"
            :loading="isInvitingAll"
            :disabled="isInvitingAll"
            class="cursor-pointer font-sans"
            @click="handleInviteAll"
          >
            Invite All
          </UButton>
          <UButton
            :to="bulkAddLink"
            icon="i-lucide-users"
            color="neutral"
            variant="outline"
            size="sm"
            class="lg:hidden cursor-pointer font-sans"
            :disabled="mutationsDisabled || (!eventId && !isUiOnlyMode)"
          >
            Bulk Add
          </UButton>
          <UButton
            icon="i-lucide-user-plus"
            color="orange"
            size="sm"
            class="cursor-pointer font-sans"
            :disabled="mutationsDisabled || (!eventId && !isUiOnlyMode)"
            @click="() => { isAddGuestModalOpen = true }"
          >
            Add Guest
          </UButton>
        </div>
      </Teleport>

      <!-- Mobile Navbar Actions (Hamburger Menu Pop-up) -->
      <Teleport to="#navbar-mobile-actions">
        <div class="space-y-2 w-full">
          <UButton
            icon="i-lucide-user-plus"
            color="orange"
            size="md"
            block
            class="w-full justify-center font-bold shadow-xs cursor-pointer"
            :disabled="mutationsDisabled || (!eventId && !isUiOnlyMode)"
            @click="() => { isAddGuestModalOpen = true }"
          >
            Add New Guest
          </UButton>
          <UButton
            v-if="canInviteAll"
            icon="i-lucide-mail"
            color="orange"
            variant="soft"
            size="sm"
            block
            :loading="isInvitingAll"
            :disabled="isInvitingAll"
            class="w-full justify-center cursor-pointer font-sans"
            @click="handleInviteAll"
          >
            Invite All
          </UButton>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <UButton
              :to="bulkAddLink"
              icon="i-lucide-users"
              color="neutral"
              variant="outline"
              size="sm"
              class="w-full justify-center cursor-pointer"
              :disabled="mutationsDisabled || (!eventId && !isUiOnlyMode)"
            >
              Bulk Add
            </UButton>
            <UButton
              icon="i-lucide-file-down"
              color="neutral"
              variant="outline"
              size="sm"
              class="w-full justify-center cursor-pointer"
              :loading="isExporting"
              :disabled="!eventId || isExporting"
              @click="exportEventPdf(eventId, 'guests')"
            >
              Export PDF
            </UButton>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <UButton
              :to="rsvpMakerLink"
              icon="i-lucide-calendar"
              color="neutral"
              variant="outline"
              size="sm"
              class="w-full justify-center cursor-pointer"
            >
              RSVP Maker
            </UButton>
            <UButton
              :to="`/event/dashboard-butter?eventId=${eventId}`"
              icon="i-lucide-layout-dashboard"
              color="neutral"
              variant="outline"
              size="sm"
              class="w-full justify-center cursor-pointer"
            >
              Dashboard
            </UButton>
          </div>
        </div>
      </Teleport>
    </ClientOnly>

    <!-- ================= LEFT DIVISION (col-span-1): Navigation & Guest Metrics (Hidden on Mobile) ================= -->
    <aside
      class="hidden lg:flex lg:col-span-1 w-full bg-white border-b lg:border-b-0 shadow-xs flex-col justify-between lg:sticky lg:top-16 lg:h-[calc(100dvh-64px)] z-20 overflow-y-auto p-4 sm:p-5 lg:p-6 space-y-6">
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
                ? 'bg-orange-500 border-orange-500 text-white shadow-xs font-semibold'
                : 'bg-white border-bread-200/80 text-toast-800 hover:bg-bread-50 hover:text-toast-900'"
              @click="selectedTab = btn.key"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <UIcon
                  :name="btn.icon"
                  class="size-4 shrink-0"
                  :class="selectedTab === btn.key ? 'text-white' : 'text-orange-500'"
                />
                <span class="text-xs font-sans truncate">{{ btn.label }}</span>
              </div>
              <span
                class="text-[10px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ml-1"
                :class="selectedTab === btn.key ? 'bg-white/20 text-white' : 'bg-bread-100 text-toast-700'"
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
              {{ guestListSize }} total
            </span>
          </div>

          <!-- Status Metrics Tiles (Attending, Pending, Declined) -->
          <div class="grid grid-cols-3 gap-2">
            <!-- Attending (Green) -->
            <button
              type="button"
              class="bg-emerald-50/70 border border-emerald-200/60 rounded-xl p-2.5 flex flex-col justify-between transition-all hover:bg-emerald-50 text-left cursor-pointer"
              :class="rsvpFilter === 'ATTENDING' ? 'ring-2 ring-emerald-400 bg-emerald-100/60 shadow-xs' : ''"
              :title="rsvpFilter === 'ATTENDING' ? 'Click to show all guests' : 'Filter by Attending'"
              @click="rsvpFilter = rsvpFilter === 'ATTENDING' ? 'ALL' : 'ATTENDING'">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-emerald-700 font-sans">Attending</span>
                <UIcon name="i-lucide-check-circle-2" class="size-3.5 text-emerald-500" />
              </div>
              <span class="text-xl sm:text-2xl font-bold font-serif text-emerald-800 tracking-tight mt-1">
                {{ attendingCount }}
              </span>
            </button>

            <!-- Pending (Amber) -->
            <button
              type="button"
              class="bg-amber-50/70 border border-amber-200/70 rounded-xl p-2.5 flex flex-col justify-between transition-all hover:bg-amber-100/60 text-left cursor-pointer"
              :class="rsvpFilter === 'PENDING' ? 'ring-2 ring-amber-400 bg-amber-100/80 shadow-xs' : ''"
              :title="rsvpFilter === 'PENDING' ? 'Click to show all guests' : 'Filter by Pending'"
              @click="rsvpFilter = rsvpFilter === 'PENDING' ? 'ALL' : 'PENDING'">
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
              :class="rsvpFilter === 'NOT_ATTENDING' ? 'ring-2 ring-red-400 bg-red-100/80 shadow-xs' : ''"
              :title="rsvpFilter === 'NOT_ATTENDING' ? 'Click to show all guests' : 'Filter by Declined'"
              @click="rsvpFilter = rsvpFilter === 'NOT_ATTENDING' ? 'ALL' : 'NOT_ATTENDING'">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-red-700 font-sans">Declined</span>
                <UIcon name="i-lucide-x-circle" class="size-3.5 text-red-500" />
              </div>
              <span class="text-xl sm:text-2xl font-bold font-serif text-red-800 tracking-tight mt-1">
                {{ declinedCount }}
              </span>
            </button>
          </div>

          <!-- Secondary Metrics: Invitations & Email Credits -->
          <div class="grid grid-cols-2 gap-2 pt-1">
            <div class="bg-toast-50/60 border border-bread-200/60 rounded-xl p-2.5 flex flex-col justify-between">
              <span class="text-[11px] font-semibold text-toast-700 font-sans">Invites Sent</span>
              <span class="text-lg sm:text-xl font-bold font-serif text-highlighted tracking-tight mt-1">
                {{ invitationsSentCount }}/{{ guestListSize }}
              </span>
            </div>

            <div class="bg-toast-50/60 border border-bread-200/60 rounded-xl p-2.5 flex flex-col justify-between">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-toast-700 font-sans">Email Credits</span>
                <NuxtLink :to="emailCreditsLink" class="text-[10px] text-orange-600 hover:text-orange-700 font-semibold underline">
                  Buy
                </NuxtLink>
              </div>
              <span class="text-lg sm:text-xl font-bold font-serif text-highlighted tracking-tight mt-1">
                {{ remainingEmails?.toLocaleString() ?? '—' }}
              </span>
            </div>
          </div>

          <!-- Response Rate Progress Card -->
          <div class="bg-toast-50/70 border border-bread-200/60 rounded-xl p-3.5 space-y-2">
            <div class="flex items-center justify-between text-xs font-sans">
              <span class="font-semibold text-toast-800">Response Rate</span>
              <span class="font-bold font-serif text-black text-sm">{{ responseRate }}%</span>
            </div>
            <UProgress :model-value="responseRate" color="primary" size="xs" />
            <div class="flex items-center justify-between text-[11px] text-muted font-sans pt-0.5">
              <span>{{ rsvpStats.responses }} of {{ guestListSize }} responded</span>
              <span v-if="attendingCount > 0" class="text-emerald-700 font-semibold">
                {{ attendingCount }} attending
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Left Panel Bottom Links -->
      <div class="space-y-2 pt-4">
        <UButton
          icon="i-lucide-users"
          color="neutral"
          variant="outline"
          size="sm"
          block
          class="w-full justify-center"
          :to="bulkAddLink"
          :disabled="mutationsDisabled || (!eventId && !isUiOnlyMode)"
        >
          Bulk Add Guests
        </UButton>
        <UButton
          icon="i-lucide-user-plus"
          color="orange"
          size="md"
          block
          class="w-full font-semibold shadow-xs justify-center py-2.5 transition-all hover:shadow hover:brightness-105 active:scale-[0.99] cursor-pointer"
          :disabled="mutationsDisabled || (!eventId && !isUiOnlyMode)"
          @click="() => { isAddGuestModalOpen = true }"
        >
          Add New Guest
        </UButton>
      </div>
    </aside>

    <!-- ================= RIGHT DIVISION (col-span-3): Scrollable Guests View ================= -->
    <main
      class="col-span-1 lg:col-span-3 w-full h-[calc(100dvh-64px)] flex flex-col min-h-0 overflow-hidden bg-toast-50/30">
      <!-- Mobile Top Toolbar (< md) -->
      <header
        class="md:hidden bg-white/95 backdrop-blur border-b border-bread-200/80 px-4 py-3 flex items-center justify-between gap-2 shrink-0 z-20">
        <div class="flex items-center gap-1.5 min-w-0">
          <USelect
            v-model="selectedTab"
            :items="mobileTabItems"
            value-key="value"
            label-key="label"
            icon="i-lucide-layers"
            size="sm"
            class="w-28 sm:w-32 text-xs font-sans shrink-0 rounded-full"
            :ui="{
              base: 'rounded-full bg-orange-500 text-white ring-0 hover:bg-orange-600',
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
              base: 'rounded-full bg-orange-500 text-white ring-0 hover:bg-orange-600 disabled:opacity-50',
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
            @click="toggleAllGuestAccordions"
          />
          <UButton
            icon="i-lucide-search"
            :color="searchQuery.trim() ? 'orange' : 'neutral'"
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
        class="hidden md:flex bg-white/95 backdrop-blur border-b border-bread-200/80 px-4 sm:px-6 py-3.5 flex-wrap items-center justify-between gap-3 shrink-0 z-10">
        <!-- Mobile Tab Switcher (Visible on mobile/tablet since left sidebar is hidden) -->
        <div class="lg:hidden w-full pb-1">
          <UTabs
            v-model="selectedTab"
            :items="mobileTabItems"
            value-key="value"
            color="orange"
            size="xs"
            :content="false"
            class="w-full"
            :ui="{ list: 'w-full' }"
          />
        </div>

        <!-- Search and Quick RSVP Filter -->
        <div class="flex flex-col gap-2.5 flex-1 min-w-0 w-full">
          <!-- Row 1: Search input & Clear filter button grouped on the same row -->
          <div class="flex items-center gap-2 w-full max-w-xl">
            <UInput
              v-model="searchQuery"
              icon="i-lucide-search"
              type="search"
              placeholder="Search guests by name, email, group, role, or table..."
              class="flex-1 min-w-0"
            />
            <UButton
              v-if="hasActiveFilters"
              icon="i-lucide-filter-x"
              color="neutral"
              variant="ghost"
              size="sm"
              class="font-sans cursor-pointer text-orange-600 hover:text-orange-700 hover:bg-orange-50 shrink-0"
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
            <div class="inline-flex items-center p-0.5 bg-toast-100/70 border border-bread-200/50 rounded-lg text-xs font-medium font-sans shrink-0">
              <button
                v-for="opt in rsvpFilterOptions"
                :key="opt.key"
                type="button"
                class="px-2.5 py-1 rounded-md transition-all cursor-pointer select-none inline-flex items-center gap-1.5"
                :class="rsvpFilter === opt.key ? 'bg-white text-highlighted shadow-xs font-semibold' : 'text-muted hover:text-highlighted'"
                @click="rsvpFilter = opt.key"
              >
                <span v-if="opt.key === 'ATTENDING'" class="size-1.5 rounded-full bg-emerald-500" />
                <span v-else-if="opt.key === 'PENDING'" class="size-1.5 rounded-full bg-amber-500" />
                <span v-else-if="opt.key === 'NOT_ATTENDING'" class="size-1.5 rounded-full bg-red-500" />
                {{ opt.label }}
              </button>
            </div>
          </div>
        </div>
      </header>

      <!-- Scrollable Body -->
      <div class="flex-1 overflow-y-auto p-4 pb-20 sm:p-6 md:pb-6 space-y-5 min-h-0 relative">
        <!-- Event Cancelled Warning -->
        <UAlert
          v-if="mutationsDisabled"
          color="warning"
          variant="subtle"
          title="Event cancelled"
          description="The guest list cannot be modified for a cancelled event."
          class="mb-2"
        />

        <!-- No Email Credits Alert -->
        <UAlert
          v-if="!hasEmailCredits && !isUiOnlyMode"
          color="warning"
          variant="subtle"
          title="No email credits remaining"
          description="You have used all invitation emails included in your event plan."
          class="mb-2"
        >
          <template #actions>
            <UButton
              icon="i-lucide-mail-plus"
              color="warning"
              variant="soft"
              size="xs"
              :to="emailCreditsLink"
            >
              Buy Email Credits
            </UButton>
          </template>
        </UAlert>

        <!-- Loading State -->
        <div
          v-if="isLoadingGuests || isLoadingGroups || isLoadingRoles || isLoadingEvent"
          class="flex flex-col items-center justify-center py-20 text-muted"
        >
          <UIcon name="i-lucide-loader-circle" class="size-8 animate-spin text-primary" />
          <p class="mt-3 text-sm font-medium">Loading your guests...</p>
        </div>

        <!-- Empty Overall Guest List State -->
        <div
          v-else-if="isGuestListEmpty"
          class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-bread-300 bg-white/70 px-6 py-16 text-center shadow-xs"
        >
          <div class="size-12 rounded-full bg-orange-50 flex items-center justify-center text-orange-500 mb-3">
            <UIcon name="i-lucide-users" class="size-6" />
          </div>
          <h3 class="text-base font-semibold text-highlighted">No guests yet</h3>
          <p class="mt-1 max-w-sm text-xs text-muted">
            Add guests one at a time or use Bulk Add to import your list and start sending invitations.
          </p>
          <div
            v-if="!mutationsDisabled"
            class="mt-5 flex flex-wrap items-center justify-center gap-2"
          >
            <UButton
              icon="i-lucide-user-plus"
              color="orange"
              size="sm"
              @click="() => { isAddGuestModalOpen = true }"
            >
              Add Guest
            </UButton>
            <UButton
              :to="bulkAddLink"
              icon="i-lucide-users"
              color="neutral"
              variant="outline"
              size="sm"
            >
              Bulk Add
            </UButton>
          </div>
        </div>

        <!-- Tab 1: Guest List Table -->
        <template v-else-if="selectedTab === 'guest-list'">
          <!-- Search / Filter Empty State -->
          <div
            v-if="filteredDisplayRows.length === 0"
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
              class="mt-3 cursor-pointer text-orange-600 hover:text-orange-700"
              @click="clearFilters"
            >
              Clear filters
            </UButton>
          </div>

          <!-- Guest List Views: Dedicated Mobile Cards (md:hidden) & Desktop Table (hidden md:block) -->
          <div
            v-else
            class="space-y-3"
            :class="selectedCount > 0 ? 'pb-32 md:pb-24' : ''"
          >
            <!-- ================= MOBILE CARD LIST (md:hidden) ================= -->
            <div class="md:hidden space-y-2.5">
              <!-- Mobile Select All Bar -->
              <div class="flex items-center justify-between px-3.5 py-2.5 bg-white rounded-xl border border-bread-200/90 shadow-2xs text-xs">
                <label class="flex items-center gap-2.5 cursor-pointer font-semibold text-toast-900 select-none">
                  <input
                    type="checkbox"
                    :checked="isAllFilteredVisibleSelected"
                    :indeterminate="isSomeFilteredVisibleSelected && !isAllFilteredVisibleSelected"
                    class="rounded border-toast-300 text-orange-600 focus:ring-orange-500 cursor-pointer size-4"
                    :disabled="mutationsDisabled || filteredDisplayRows.length === 0"
                    @change="toggleSelectAllFilteredVisible(($event.target as HTMLInputElement).checked)"
                  />
                  <span>Select All</span>
                  <span class="text-muted font-normal">({{ filteredDisplayRows.length }})</span>
                </label>
                <span class="text-[11px] text-muted font-medium">
                  {{ selectedCount ? `${selectedCount} checked` : `${filteredDisplayRows.length} guests` }}
                </span>
              </div>

              <!-- Mobile Guest Cards -->
              <div
                v-for="guest in filteredDisplayRows"
                :key="guest.guestId"
                class="bg-white rounded-2xl border transition-all p-3.5 shadow-2xs relative flex items-start gap-2.5"
                :class="selectedGuestIds.has(guest.guestId)
                  ? 'bg-orange-50/35 border-orange-300/70'
                  : 'border-bread-200/90 hover:border-bread-300'"
              >
                <!-- Checkbox -->
                <input
                  type="checkbox"
                  :checked="selectedGuestIds.has(guest.guestId)"
                  :disabled="mutationsDisabled"
                  class="mt-1 size-4.5 rounded border-toast-300 text-orange-600 focus:ring-orange-500 cursor-pointer shrink-0"
                  @change="toggleSelection(guest.guestId, !selectedGuestIds.has(guest.guestId))"
                />

                <!-- Avatar -->
                <div class="size-8 rounded-full bg-orange-100 text-orange-800 font-bold text-xs flex items-center justify-center shrink-0 uppercase mt-0.5">
                  {{ (guest.firstName?.[0] || guest.displayName?.[0] || '?') }}
                </div>

                <!-- Main Content Area -->
                <div class="min-w-0 flex-1 space-y-1">
                  <!-- Row 1: Guest name (left) & Right button (right) -->
                  <div class="flex items-start justify-between gap-2">
                    <div class="font-bold text-sm text-highlighted wrap-break-word leading-tight flex-1 min-w-0">
                      {{ guest.displayName }}
                    </div>

                    <!-- Right button: 3-dot pop-up button group -->
                    <div class="shrink-0 -mr-1 -mt-1">
                      <UDropdownMenu
                        :items="getGuestActionItems(guest)"
                        :modal="false"
                        :content="{ align: 'end' }"
                      >
                        <UButton
                          color="neutral"
                          variant="ghost"
                          size="xs"
                          icon="i-lucide-more-vertical"
                          title="Guest actions"
                          class="cursor-pointer"
                          :disabled="mutationsDisabled"
                          @click.stop
                        />
                      </UDropdownMenu>
                    </div>
                  </div>

                  <!-- Row 2: Email & Badge statuses on one row -->
                  <div class="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    <p class="text-xs text-muted font-mono truncate min-w-0 flex-1">
                      {{ guest.email || 'No email' }}
                    </p>

                    <!-- Badges -->
                    <div class="flex items-center gap-1.5 shrink-0">
                      <!-- Table Badge -->
                      <span
                        v-if="guest.tableLabel"
                        class="inline-flex items-center gap-1 font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-2 py-0.5 rounded-full text-[10.5px]"
                      >
                        <span class="size-1.5 rounded-full bg-emerald-500" />
                        {{ guest.tableLabel }}
                      </span>
                      <span
                        v-else
                        class="inline-flex items-center font-medium text-muted bg-stone-100/90 border border-stone-200/70 px-2 py-0.5 rounded-full text-[10.5px]"
                      >
                        Unseated
                      </span>

                      <!-- RSVP Status Badge -->
                      <span
                        class="text-[10.5px] px-2 py-0.5 rounded-full font-semibold border capitalize"
                        :class="{
                          'bg-emerald-50 text-emerald-800 border-emerald-200': guest.rsvpStatus === 'Attending',
                          'bg-rose-50 text-rose-800 border-rose-200': guest.rsvpStatus === 'Not Attending',
                          'bg-amber-50 text-amber-800 border-amber-200': guest.rsvpStatus === 'Pending' || guest.rsvpStatus === 'No Response',
                        }"
                      >
                        {{ guest.rsvpStatus }}
                      </span>
                    </div>
                  </div>

                  <!-- Extra details (Envelope, Group, Roles) below if present -->
                  <div
                    v-if="(guest.envelopeName && guest.envelopeName.toLowerCase() !== guest.displayName.toLowerCase()) || guest.groupName || (guest.roleNames && guest.roleNames.length > 0)"
                    class="space-y-0.5 pt-0.5"
                  >
                    <p
                      v-if="guest.envelopeName && guest.envelopeName.toLowerCase() !== guest.displayName.toLowerCase()"
                      class="text-[11px] text-muted wrap-break-word"
                    >
                      Envelope: <strong class="font-medium text-toast-800">{{ guest.envelopeName }}</strong>
                    </p>
                    <p
                      v-else-if="guest.groupName"
                      class="text-[11px] text-muted truncate"
                    >
                      Group: <strong class="font-medium text-orange-800">{{ guest.groupName }}</strong>
                    </p>
                    <div
                      v-if="guest.roleNames && guest.roleNames.length > 0"
                      class="flex flex-wrap gap-1 mt-0.5"
                    >
                      <span
                        v-for="role in guest.roleNames"
                        :key="role"
                        class="inline-flex items-center text-[10px] font-medium bg-toast-100 text-toast-700 px-1.5 py-0.5 rounded-full"
                      >
                        {{ role }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- ================= DESKTOP TABLE VIEW (hidden md:block) ================= -->
            <div class="hidden md:block relative rounded-xl border border-bread-200/80 bg-white shadow-xs overflow-hidden">
              <UTable
                :data="filteredDisplayRows"
                :columns="columns"
              >
                <template #actions-cell="{ row }">
                  <div class="flex items-center justify-end">
                    <UDropdownMenu
                      :items="getGuestActionItems(row.original)"
                      :modal="false"
                      :content="{ align: 'end' }"
                    >
                      <UButton
                        size="xs"
                        color="neutral"
                        variant="ghost"
                        icon="i-lucide-more-vertical"
                        class="cursor-pointer text-muted hover:text-highlighted shrink-0"
                        title="Guest actions"
                        :disabled="mutationsDisabled"
                        @click.stop
                      />
                    </UDropdownMenu>
                  </div>
                </template>
              </UTable>
            </div>
          </div>
        </template>

        <!-- Tab 2: Groups -->
        <template v-else-if="selectedTab === 'groups'">
          <div
            v-if="isGroupsTabEmpty"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-bread-300 bg-white/70 px-6 py-14 text-center shadow-xs"
          >
            <div class="size-12 rounded-full bg-orange-50 flex items-center justify-center text-orange-500 mb-3">
              <UIcon name="i-lucide-users-round" class="size-6" />
            </div>
            <p class="text-sm font-semibold text-highlighted">No guest groups yet</p>
            <p class="mt-1 max-w-sm text-xs text-muted">
              Select two or more guests on the Guest List tab and click "Group guests…" to create a group.
            </p>
          </div>

          <div
            v-else
            class="space-y-4"
            :class="showGroupsActionBar ? 'pb-24' : ''"
          >
            <div
              v-for="section in groupsBySection"
              :key="section.groupId ?? 'ungrouped'"
              class="rounded-xl border border-bread-200/80 bg-white shadow-xs overflow-hidden"
            >
              <div
                class="flex flex-wrap items-center justify-between gap-2 bg-bread-50/50 px-4 py-3 cursor-pointer select-none hover:bg-bread-100/40 transition-colors"
                :class="!isEventSectionCollapsed(`group:${section.groupId ?? 'ungrouped'}`) ? 'border-b border-bread-200/80' : ''"
                @click="toggleEventSectionCollapse(`group:${section.groupId ?? 'ungrouped'}`)"
              >
                <div class="flex min-w-0 items-center gap-3">
                  <UCheckbox
                    v-if="!section.groupId && !mutationsDisabled && section.guests.length > 0"
                    :model-value="allUngroupedVisibleSelected"
                    :indeterminate="someUngroupedVisibleSelected"
                    aria-label="Select all ungrouped guests"
                    @click.stop
                    @update:model-value="(value: boolean | 'indeterminate') => toggleSelectAllUngrouped(value === true)"
                  />
                  <h3 class="font-semibold text-highlighted text-sm">
                    {{ section.groupName }}
                    <span class="text-xs font-normal text-muted">({{ section.guests.length }})</span>
                  </h3>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <UButton
                    v-if="!mutationsDisabled && section.groupId"
                    size="xs"
                    variant="ghost"
                    color="neutral"
                    icon="i-lucide-pencil"
                    :loading="isGroupActionLoading"
                    @click.stop="openRenameGroupModalForGroup(section.groupId!)"
                  >
                    Rename
                  </UButton>
                  <UIcon
                    name="i-lucide-chevron-down"
                    class="size-4 text-toast-400 transition-transform duration-200"
                    :class="isEventSectionCollapsed(`group:${section.groupId ?? 'ungrouped'}`) ? '-rotate-90' : ''"
                  />
                </div>
              </div>
              <ul v-show="!isEventSectionCollapsed(`group:${section.groupId ?? 'ungrouped'}`)" class="divide-y divide-bread-100">
                <li
                  v-for="guest in section.guests"
                  :key="`${section.groupId ?? 'ungrouped'}-${guest.guestId}`"
                  class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-bread-50/20 transition-colors"
                >
                  <div class="flex min-w-0 flex-1 items-center gap-3">
                    <UCheckbox
                      v-if="!section.groupId && !mutationsDisabled"
                      :model-value="selectedGuestIds.has(guest.guestId)"
                      :aria-label="`Select ${guest.displayName}`"
                      @update:model-value="(value: boolean | 'indeterminate') => toggleSelection(guest.guestId, value === true)"
                    />
                    <div class="min-w-0">
                      <p class="font-medium text-highlighted wrap-break-word">{{ guest.displayName }}</p>
                      <p class="text-xs text-muted">{{ guest.email }}</p>
                      <p
                        v-if="guest.envelopeName.trim() && guest.envelopeName.trim().toLowerCase() !== guest.displayName.trim().toLowerCase()"
                        class="text-[11px] text-muted wrap-break-word mt-0.5"
                      >
                        Envelope: {{ guest.envelopeName }}
                      </p>
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <UBadge
                      :color="rsvpStatusColor(guest.rsvpStatus)"
                      variant="subtle"
                      size="xs"
                      class="capitalize"
                    >
                      {{ guest.rsvpStatus }}
                    </UBadge>
                    <UButton
                      v-if="!mutationsDisabled && !section.groupId && canAssignUngroupedToGroup"
                      size="xs"
                      variant="ghost"
                      color="orange"
                      icon="i-lucide-user-plus"
                      :loading="isGroupActionLoading"
                      aria-label="Add to group"
                      @click="openAssignGuestsToGroupModal([guest.guestId])"
                    />
                    <UButton
                      v-if="!mutationsDisabled && section.groupId"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      icon="i-lucide-user-minus"
                      :loading="isGroupActionLoading"
                      aria-label="Remove from group"
                      @click="handleRemoveGuestFromGroup(section.groupId!, guest.guestId)"
                    />
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </template>

        <!-- Tab 3: Roles -->
        <template v-else-if="selectedTab === 'roles'">
          <div
            v-if="isRolesTabEmpty"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-bread-300 bg-white/70 px-6 py-14 text-center shadow-xs"
          >
            <div class="size-12 rounded-full bg-orange-50 flex items-center justify-center text-orange-500 mb-3">
              <UIcon name="i-lucide-theater" class="size-6" />
            </div>
            <p class="text-sm font-semibold text-highlighted">No roles assigned yet</p>
            <p class="mt-1 max-w-sm text-xs text-muted">
              Select guests on the Guest List tab and click "Assign role…" to assign entourage or special roles.
            </p>
          </div>

          <div v-else class="space-y-4">
            <div
              v-for="section in rolesBySection"
              :key="section.roleId"
              class="rounded-xl border border-bread-200/80 bg-white shadow-xs overflow-hidden"
            >
              <div
                class="flex items-center justify-between gap-2 bg-bread-50/50 px-4 py-3 cursor-pointer select-none hover:bg-bread-100/40 transition-colors"
                :class="!isEventSectionCollapsed(`role:${section.roleId}`) ? 'border-b border-bread-200/80' : ''"
                @click="toggleEventSectionCollapse(`role:${section.roleId}`)"
              >
                <h3 class="font-semibold text-highlighted text-sm">
                  {{ section.roleName }}
                  <span class="text-xs font-normal text-muted">({{ section.guests.length }})</span>
                </h3>
                <UIcon
                  name="i-lucide-chevron-down"
                  class="size-4 text-toast-400 transition-transform duration-200 shrink-0"
                  :class="isEventSectionCollapsed(`role:${section.roleId}`) ? '-rotate-90' : ''"
                />
              </div>
              <ul v-show="!isEventSectionCollapsed(`role:${section.roleId}`)" class="divide-y divide-bread-100">
                <li
                  v-for="guest in section.guests"
                  :key="`${section.roleId}-${guest.guestId}`"
                  class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-bread-50/20 transition-colors"
                >
                  <div>
                    <p class="font-medium text-highlighted wrap-break-word">{{ guest.displayName }}</p>
                    <p class="text-xs text-muted">{{ guest.email }}</p>
                  </div>
                  <div class="flex items-center gap-2">
                    <UBadge
                      :color="rsvpStatusColor(guest.rsvpStatus)"
                      variant="subtle"
                      size="xs"
                      class="capitalize"
                    >
                      {{ guest.rsvpStatus }}
                    </UBadge>
                    <UButton
                      v-if="!mutationsDisabled"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      icon="i-lucide-user-minus"
                      :loading="isRoleTableActionLoading"
                      aria-label="Remove from role"
                      @click="handleRemoveGuestFromRole(section.roleId, guest.guestId)"
                    />
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </template>

        <!-- Tab 4: Tables -->
        <template v-else-if="selectedTab === 'tables'">
          <div
            v-if="isTablesTabEmpty"
            class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-bread-300 bg-white/70 px-6 py-14 text-center shadow-xs"
          >
            <div class="size-12 rounded-full bg-orange-50 flex items-center justify-center text-orange-500 mb-3">
              <UIcon name="i-lucide-layout-grid" class="size-6" />
            </div>
            <p class="text-sm font-semibold text-highlighted">No table assignments yet</p>
            <p class="mt-1 max-w-sm text-xs text-muted">
              Select guests on the Guest List tab to assign tables, or move guests between tables here.
            </p>
          </div>

          <div
            v-else
            class="space-y-4"
            :class="showTablesActionBar ? 'pb-24' : ''"
          >
            <div
              v-for="section in tablesBySection"
              :key="section.label"
              class="rounded-xl border border-bread-200/80 bg-white shadow-xs overflow-hidden"
            >
              <div
                class="flex items-center justify-between gap-2 bg-bread-50/50 px-4 py-3 cursor-pointer select-none hover:bg-bread-100/40 transition-colors"
                :class="!isEventSectionCollapsed(`table:${section.label}`) ? 'border-b border-bread-200/80' : ''"
                @click="toggleEventSectionCollapse(`table:${section.label}`)"
              >
                <h3 class="font-semibold text-highlighted text-sm">
                  {{ section.label }}
                  <span class="text-xs font-normal text-muted">({{ section.guests.length }})</span>
                </h3>
                <UIcon
                  name="i-lucide-chevron-down"
                  class="size-4 text-toast-400 transition-transform duration-200 shrink-0"
                  :class="isEventSectionCollapsed(`table:${section.label}`) ? '-rotate-90' : ''"
                />
              </div>
              <ul v-show="!isEventSectionCollapsed(`table:${section.label}`)" class="divide-y divide-bread-100">
                <li
                  v-for="guest in section.guests"
                  :key="`${section.label}-${guest.guestId}`"
                  class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-bread-50/20 transition-colors"
                >
                  <div class="flex min-w-0 flex-1 items-center gap-3">
                    <UCheckbox
                      :model-value="selectedGuestIds.has(guest.guestId)"
                      :disabled="mutationsDisabled"
                      :aria-label="`Select ${guest.displayName}`"
                      @update:model-value="(value: boolean | 'indeterminate') => toggleSelection(guest.guestId, value === true)"
                    />
                    <div class="min-w-0">
                      <p class="font-medium text-highlighted wrap-break-word">{{ guest.displayName }}</p>
                      <p class="text-xs text-muted">{{ guest.email }}</p>
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <UBadge
                      :color="rsvpStatusColor(guest.rsvpStatus)"
                      variant="subtle"
                      size="xs"
                      class="capitalize"
                    >
                      {{ guest.rsvpStatus }}
                    </UBadge>
                    <UButton
                      v-if="!mutationsDisabled && section.tableCode != null"
                      size="xs"
                      variant="ghost"
                      color="orange"
                      icon="i-lucide-arrow-right-left"
                      :loading="isRoleTableActionLoading"
                      aria-label="Move to another table"
                      @click="openGuestTableTransferModal(guest.guestId)"
                    />
                    <UButton
                      v-if="!mutationsDisabled && section.tableCode != null"
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      icon="i-lucide-user-minus"
                      :loading="isRoleTableActionLoading"
                      aria-label="Unassign from table"
                      @click="handleUnassignGuestFromTable(guest.guestId)"
                    />
                  </div>
                </li>
              </ul>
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
            v-if="selectedCount > 0 && (showGuestListActionBar || showTablesActionBar || showGroupsActionBar)"
            class="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-bread-200 shadow-2xl px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] space-y-2"
          >
            <!-- Top line indicator -->
            <div class="flex items-center justify-between px-1">
              <div class="flex items-center gap-1.5">
                <span class="size-2 rounded-full bg-orange-500 animate-pulse" />
                <span class="text-xs font-bold text-toast-900">
                  {{ selectedCount }} guest{{ selectedCount === 1 ? '' : 's' }} selected
                </span>
              </div>
              <button
                type="button"
                class="text-[11px] font-semibold text-toast-700 hover:text-toast-950 cursor-pointer"
                @click="clearSelection"
              >
                Clear
              </button>
            </div>

            <!-- Action Buttons Row (Horizontal Scrollable) -->
            <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
              <UButton
                color="orange"
                variant="solid"
                size="sm"
                icon="i-lucide-mail"
                :loading="isSendingSelectedInvites"
                :disabled="mutationsDisabled || isInvitingAll"
                class="text-[11px] font-bold shadow-xs shrink-0"
                @click="sendSelectedInvitations"
              >
                Send invitation
              </UButton>
              <template v-if="showGuestListActionBar">
                <UButton
                  v-if="canAssignRole"
                  color="orange"
                  variant="outline"
                  size="sm"
                  icon="i-lucide-theater"
                  :loading="isRoleTableActionLoading"
                  class="text-[11px] font-semibold shrink-0"
                  @click="openRoleAssignmentModal"
                >
                  Assign role
                </UButton>
                <UButton
                  v-if="canUnassignRole"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  icon="i-lucide-user-minus"
                  :loading="isRoleTableActionLoading"
                  class="text-[11px] font-semibold shrink-0"
                  @click="openRoleUnassignmentModal"
                >
                  Unassign role
                </UButton>
                <UButton
                  v-if="canGroupGuests"
                  color="orange"
                  size="sm"
                  icon="i-lucide-users-round"
                  :loading="isGroupActionLoading"
                  class="text-[11px] font-bold shadow-xs shrink-0"
                  @click="openGroupAssignmentModal"
                >
                  Group guests
                </UButton>
                <UButton
                  v-if="canRenameGroup"
                  color="orange"
                  variant="outline"
                  size="sm"
                  icon="i-lucide-pencil"
                  :loading="isGroupActionLoading"
                  class="text-[11px] font-semibold shrink-0"
                  @click="openRenameGroupModal"
                >
                  Rename group
                </UButton>
                <UButton
                  v-if="canAddToExistingGroup"
                  color="orange"
                  variant="outline"
                  size="sm"
                  icon="i-lucide-user-plus"
                  :loading="isGroupActionLoading"
                  class="text-[11px] font-semibold shrink-0"
                  @click="openAddToExistingModal"
                >
                  Add to group
                </UButton>
                <UButton
                  v-if="canUngroupSingle"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  icon="i-lucide-user-minus"
                  :loading="isGroupActionLoading"
                  class="text-[11px] font-semibold shrink-0"
                  @click="handleUngroupSingle"
                >
                  Ungroup
                </UButton>
                <UButton
                  v-if="canUngroupAll && (selectionContext === 'same_group' || selectionContext === 'mixed')"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  icon="i-lucide-user-minus"
                  :loading="isGroupActionLoading"
                  class="text-[11px] font-semibold shrink-0"
                  @click="handleUngroupAll"
                >
                  Ungroup all
                </UButton>
              </template>
              <template v-if="showGroupsActionBar">
                <UButton
                  color="orange"
                  size="sm"
                  icon="i-lucide-user-plus"
                  :loading="isGroupActionLoading"
                  class="text-[11px] font-bold shadow-xs shrink-0"
                  @click="openAddToExistingModal"
                >
                  Add to existing group
                </UButton>
              </template>
              <template v-if="showTablesActionBar">
                <UButton
                  v-if="canAssignTable"
                  color="orange"
                  size="sm"
                  icon="i-lucide-layout-grid"
                  :loading="isRoleTableActionLoading"
                  class="text-[11px] font-bold shadow-xs shrink-0"
                  @click="openTableAssignmentModal"
                >
                  Assign table
                </UButton>
              </template>
            </div>
          </div>
        </Transition>

        <!-- ================= DESKTOP STICKY FLOATING ACTION BAR (hidden md:flex) ================= -->
        <div
          v-if="showGuestListActionBar || showTablesActionBar || showGroupsActionBar"
          class="hidden md:flex sticky bottom-4 z-30 flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-white/95 backdrop-blur px-4 py-3 shadow-lg"
        >
          <div class="space-y-0.5">
            <span class="text-sm font-semibold text-highlighted">
              {{ selectedCount }} guest{{ selectedCount === 1 ? '' : 's' }} selected
            </span>
            <p
              v-if="showGuestListActionBar && showCreateGroupHint"
              class="text-xs text-muted"
            >
              Select at least 2 guests to create a new group
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              color="orange"
              variant="solid"
              size="sm"
              icon="i-lucide-mail"
              :loading="isSendingSelectedInvites"
              :disabled="mutationsDisabled || isInvitingAll"
              @click="sendSelectedInvitations"
            >
              Send invitation
            </UButton>
            <template v-if="showGuestListActionBar">
              <UButton
                v-if="canAssignRole"
                color="orange"
                variant="outline"
                size="sm"
                icon="i-lucide-theater"
                :loading="isRoleTableActionLoading"
                @click="openRoleAssignmentModal"
              >
                Assign role…
              </UButton>
              <UButton
                v-if="canUnassignRole"
                color="neutral"
                variant="outline"
                size="sm"
                icon="i-lucide-user-minus"
                :loading="isRoleTableActionLoading"
                @click="openRoleUnassignmentModal"
              >
                Unassign role…
              </UButton>
              <UButton
                v-if="canGroupGuests"
                color="orange"
                size="sm"
                icon="i-lucide-users-round"
                :loading="isGroupActionLoading"
                @click="openGroupAssignmentModal"
              >
                Group guests…
              </UButton>
              <UButton
                v-if="canRenameGroup"
                color="orange"
                variant="outline"
                size="sm"
                icon="i-lucide-pencil"
                :loading="isGroupActionLoading"
                @click="openRenameGroupModal"
              >
                Rename group
              </UButton>
              <UButton
                v-if="canAddToExistingGroup"
                color="orange"
                variant="outline"
                size="sm"
                icon="i-lucide-user-plus"
                :loading="isGroupActionLoading"
                @click="openAddToExistingModal"
              >
                Add to existing group
              </UButton>
              <UButton
                v-if="canUngroupSingle"
                color="neutral"
                variant="outline"
                size="sm"
                icon="i-lucide-user-minus"
                :loading="isGroupActionLoading"
                @click="handleUngroupSingle"
              >
                Ungroup
              </UButton>
              <UButton
                v-if="canUngroupAll && (selectionContext === 'same_group' || selectionContext === 'mixed')"
                color="neutral"
                variant="outline"
                size="sm"
                icon="i-lucide-user-minus"
                :loading="isGroupActionLoading"
                @click="handleUngroupAll"
              >
                Ungroup all
              </UButton>
            </template>
            <template v-if="showGroupsActionBar">
              <UButton
                color="orange"
                size="sm"
                icon="i-lucide-user-plus"
                :loading="isGroupActionLoading"
                @click="openAddToExistingModal"
              >
                Add to existing group
              </UButton>
            </template>
            <UButton
              v-if="showTablesActionBar && canAssignTable"
              color="orange"
              variant="outline"
              size="sm"
              icon="i-lucide-layout-grid"
              :loading="isRoleTableActionLoading"
              @click="openTableAssignmentModal"
            >
              Assign table…
            </UButton>
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              :disabled="isGroupActionLoading || isRoleTableActionLoading"
              @click="clearSelection"
            >
              Clear
            </UButton>
          </div>
        </div>
      </div>
    </main>

    <!-- ================= MODALS ================= -->
    <UModal
      v-model:open="isAddGuestModalOpen"
      title="Add Guest"
      :ui="guestModalUi"
      :close="{ variant: 'link', class: 'rounded-full text-white' }"
      :dismissible="!isSubmittingGuest"
    >
      <template #body>
        <UForm
          :schema="addGuestSchema"
          :state="addGuestState"
          class="space-y-4"
          @submit="handleAddGuest"
        >
          <div class="grid grid-cols-2 sm:grid-cols-1 gap-2 sm:gap-4">
            <UFormField label="First name" name="firstName" required>
              <UInput
                v-model="addGuestState.firstName"
                class="w-full"
                placeholder="Juan"
                :disabled="mutationsDisabled"
              />
            </UFormField>
            <UFormField label="Last name" name="lastName" required>
              <UInput
                v-model="addGuestState.lastName"
                class="w-full"
                placeholder="Dela Cruz"
                :disabled="mutationsDisabled"
              />
            </UFormField>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-1 gap-2 sm:gap-4">
            <UFormField label="Email" name="email" required>
              <UInput
                v-model="addGuestState.email"
                type="email"
                class="w-full"
                placeholder="jdelacruz@example.com"
                :disabled="mutationsDisabled"
              />
            </UFormField>
            <UFormField label="Contact number" name="contactNumber">
              <UInput
                v-model="addGuestState.contactNumber"
                class="w-full"
                placeholder="+63 912 345 6789"
                :disabled="mutationsDisabled"
              />
            </UFormField>
          </div>
          <UFormField label="Mailing address" name="mailingAddress">
            <UTextarea
              v-model="addGuestState.mailingAddress"
              class="w-full"
              placeholder="123 Rizal St, Manila"
              :disabled="mutationsDisabled"
              :rows="2"
            />
          </UFormField>
          <UFormField label="Envelope name" name="envelopeName">
            <UInput
              v-model="addGuestState.envelopeName"
              class="w-full"
              placeholder="Mr. & Mrs. Juan Dela Cruz"
              :disabled="mutationsDisabled"
            />
          </UFormField>

          <!-- Pax / Registered Companions -->
          <div class="bg-toast-50/80 border border-toast-200/90 rounded-xl p-3 space-y-2">
            <div class="flex items-center justify-between">
              <div>
                <label class="block text-xs font-semibold text-toast-900">Total Pax / Registered Seats</label>
                <p class="text-[11px] text-muted">Number of guests registered under this entry</p>
              </div>
              <div class="flex items-center gap-1.5 bg-white border border-toast-300/80 rounded-lg p-0.5 shadow-2xs">
                <button
                  type="button"
                  class="size-6 rounded flex items-center justify-center font-bold text-toast-800 hover:bg-toast-100 cursor-pointer disabled:opacity-30"
                  :disabled="!addGuestState.pax || addGuestState.pax <= 1"
                  @click="addGuestState.pax = Math.max(1, (addGuestState.pax || 1) - 1)"
                >
                  -
                </button>
                <input
                  v-model.number="addGuestState.pax"
                  type="number"
                  min="1"
                  max="20"
                  class="w-10 text-center font-bold font-mono text-xs text-toast-900 focus:outline-none"
                />
                <button
                  type="button"
                  class="size-6 rounded flex items-center justify-center font-bold text-toast-800 hover:bg-toast-100 cursor-pointer disabled:opacity-30"
                  :disabled="(addGuestState.pax || 1) >= 20"
                  @click="addGuestState.pax = Math.min(20, (addGuestState.pax || 1) + 1)"
                >
                  +
                </button>
              </div>
            </div>

            <!-- Preview of registered companions -->
            <div v-if="(addGuestState.pax || 1) > 1" class="pt-2 border-t border-toast-200/70 text-xs">
              <span class="text-toast-700 font-medium text-[11px] block mb-1">
                Reflected in backend as:
              </span>
              <div class="space-y-1 max-h-28 overflow-y-auto pr-1">
                <div
                  v-for="n in ((addGuestState.pax || 1) - 1)"
                  :key="n"
                  class="flex items-center gap-2 px-2 py-1 bg-white/95 border border-bread-200 rounded-lg text-[11px] text-toast-800 font-mono shadow-2xs"
                >
                  <UIcon name="i-lucide-user-plus" class="size-3 text-toast-500 shrink-0" />
                  <span class="truncate">
                    {{ `${addGuestState.firstName || ''} ${addGuestState.lastName || ''}`.trim() || 'Guest' }}'s companion {{ n }}
                  </span>
                </div>
              </div>
            </div>
          </div>
          <UButton
            type="submit"
            block
            color="orange"
            class="mt-4"
            :loading="isSubmittingGuest"
            :disabled="mutationsDisabled"
          >
            Add Guest
          </UButton>
        </UForm>
      </template>
    </UModal>

    <UModal
      v-model:open="isEditGuestModalOpen"
      title="Edit Guest"
      :ui="guestModalUi"
      :close="{ variant: 'link', class: 'rounded-full text-white' }"
      :dismissible="!isUpdatingGuest"
    >
      <template #body>
        <UForm
          :schema="editGuestSchema"
          :state="editGuestState"
          class="space-y-4"
          @submit="handleEditGuest"
        >
          <div class="grid grid-cols-2 sm:grid-cols-1 gap-2 sm:gap-4">
            <UFormField label="First name" name="firstName" required>
              <UInput
                v-model="editGuestState.firstName"
                class="w-full"
                :disabled="mutationsDisabled"
              />
            </UFormField>
            <UFormField label="Last name" name="lastName" required>
              <UInput
                v-model="editGuestState.lastName"
                class="w-full"
                :disabled="mutationsDisabled"
              />
            </UFormField>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-1 gap-2 sm:gap-4">
            <UFormField label="Email" name="email" required>
              <UInput
                v-model="editGuestState.email"
                type="email"
                class="w-full"
                :disabled="mutationsDisabled"
              />
            </UFormField>
            <UFormField label="Contact number" name="contactNumber">
              <UInput
                v-model="editGuestState.contactNumber"
                class="w-full"
                :disabled="mutationsDisabled"
              />
            </UFormField>
          </div>
          <UFormField label="Mailing address" name="mailingAddress">
            <UTextarea
              v-model="editGuestState.mailingAddress"
              class="w-full"
              :disabled="mutationsDisabled"
              :rows="2"
            />
          </UFormField>
          <UFormField label="Envelope name" name="envelopeName">
            <UInput
              v-model="editGuestState.envelopeName"
              class="w-full"
              :disabled="mutationsDisabled"
            />
          </UFormField>
          <div class="flex gap-2 pt-2">
            <UButton
              variant="outline"
              color="neutral"
              class="flex-1"
              :disabled="isUpdatingGuest"
              @click="closeEditGuestModal"
            >
              Cancel
            </UButton>
            <UButton
              type="submit"
              color="orange"
              class="flex-1"
              :loading="isUpdatingGuest"
              :disabled="mutationsDisabled"
            >
              Save changes
            </UButton>
          </div>
        </UForm>
      </template>
    </UModal>

    <UModal
      v-model:open="isRoleAssignmentModalOpen"
      title="Assign role"
      :ui="compactGuestModalUi"
      :dismissible="!isRoleTableActionLoading"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          Assign {{ selectedCount }} guest{{ selectedCount === 1 ? '' : 's' }} to a role.
        </p>
        <div
          v-if="roleOptions.length > 0"
          class="mb-4 flex gap-2"
        >
          <UButton
            label="Existing role"
            :color="roleAssignmentMode === 'existing' ? 'orange' : 'neutral'"
            :variant="roleAssignmentMode === 'existing' ? 'solid' : 'outline'"
            class="flex-1"
            :disabled="isRoleTableActionLoading"
            @click="() => { roleAssignmentMode = 'existing' }"
          />
          <UButton
            label="Create new"
            :color="roleAssignmentMode === 'new' ? 'orange' : 'neutral'"
            :variant="roleAssignmentMode === 'new' ? 'solid' : 'outline'"
            class="flex-1"
            :disabled="isRoleTableActionLoading"
            @click="() => { roleAssignmentMode = 'new' }"
          />
        </div>
        <UFormField
          v-if="roleAssignmentMode === 'existing'"
          label="Role"
          name="targetRole"
          required
        >
          <USelect
            v-model="targetRoleId"
            :items="roleOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            :disabled="isRoleTableActionLoading"
          />
        </UFormField>
        <UFormField
          v-else
          label="Role name"
          name="createRoleName"
          required
        >
          <UInput
            v-model="createRoleName"
            class="w-full"
            placeholder="Ring Bearer"
            :disabled="isRoleTableActionLoading"
          />
        </UFormField>
        <div class="mt-4 flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="isRoleTableActionLoading"
            @click="() => { isRoleAssignmentModalOpen = false }"
          />
          <UButton
            label="Assign role"
            color="orange"
            :loading="isRoleTableActionLoading"
            :disabled="roleAssignmentMode === 'existing' && !targetRoleId"
            @click="handleRoleAssignment"
          />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="isRoleUnassignmentModalOpen"
      title="Unassign role"
      :ui="compactGuestModalUi"
      :dismissible="!isRoleTableActionLoading"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          Remove {{ selectedCount }} guest{{ selectedCount === 1 ? '' : 's' }} from a role.
          Guests who do not have the selected role are skipped.
        </p>
        <UFormField label="Role" name="unassignRole" required>
          <USelect
            v-model="targetUnassignRoleId"
            :items="unassignRoleOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            :disabled="isRoleTableActionLoading"
          />
        </UFormField>
        <div class="mt-4 flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="isRoleTableActionLoading"
            @click="() => { isRoleUnassignmentModalOpen = false }"
          />
          <UButton
            label="Remove role"
            color="orange"
            :loading="isRoleTableActionLoading"
            :disabled="!targetUnassignRoleId"
            @click="handleRoleUnassignment"
          />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="isTableAssignmentModalOpen"
      :title="tableAssignmentModalTitle"
      :ui="compactGuestModalUi"
      :dismissible="!isRoleTableActionLoading"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          Place {{ tableAssignmentGuestCount }} guest{{ tableAssignmentGuestCount === 1 ? '' : 's' }} at a table.
          Choose <span class="font-medium">Unassigned</span> to remove table seating.
        </p>
        <UFormField label="Table" name="targetTable" required>
          <USelect
            v-model="targetTableValue"
            :items="tableOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            :disabled="isRoleTableActionLoading"
          />
        </UFormField>
        <div class="mt-4 flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="isRoleTableActionLoading"
            @click="closeTableAssignmentModal"
          />
          <UButton
            :label="tableAssignmentSubmitLabel"
            color="orange"
            :loading="isRoleTableActionLoading"
            :disabled="targetTableValue === undefined"
            @click="handleTableAssignment"
          />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="isGroupAssignmentModalOpen"
      title="Group guests"
      :ui="compactGuestModalUi"
      :dismissible="!isGroupActionLoading"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          Group {{ selectedCount }} guests together. A group requires at least 2 members.
        </p>
        <div
          v-if="canAssignToExistingInModal"
          class="mb-4 flex gap-2"
        >
          <UButton
            label="Create new group"
            :color="groupAssignmentMode === 'new' ? 'orange' : 'neutral'"
            :variant="groupAssignmentMode === 'new' ? 'solid' : 'outline'"
            class="flex-1"
            :disabled="isGroupActionLoading"
            @click="() => { groupAssignmentMode = 'new' }"
          />
          <UButton
            label="Add to existing"
            :color="groupAssignmentMode === 'existing' ? 'orange' : 'neutral'"
            :variant="groupAssignmentMode === 'existing' ? 'solid' : 'outline'"
            class="flex-1"
            :disabled="isGroupActionLoading"
            @click="() => { groupAssignmentMode = 'existing' }"
          />
        </div>
        <UFormField
          v-if="groupAssignmentMode === 'new'"
          label="Group name (optional)"
          name="groupName"
        >
          <UInput
            v-model="createGroupName"
            class="w-full"
            placeholder="Smith Family"
            :disabled="isGroupActionLoading"
          />
        </UFormField>
        <UFormField
          v-else
          label="Group"
          name="targetGroup"
          required
        >
          <USelect
            v-model="targetGroupId"
            :items="assignableGroupOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            :disabled="isGroupActionLoading"
          />
        </UFormField>
        <div class="mt-4 flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="isGroupActionLoading"
            @click="() => { isGroupAssignmentModalOpen = false }"
          />
          <UButton
            :label="groupAssignmentMode === 'new' ? 'Create group' : 'Add to group'"
            color="orange"
            :loading="isGroupActionLoading"
            :disabled="groupAssignmentMode === 'existing' && !targetGroupId"
            @click="handleGroupAssignment"
          />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="isAddToExistingModalOpen"
      title="Add to existing group"
      :ui="compactGuestModalUi"
      :dismissible="!isGroupActionLoading"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          Add
          {{ assignModalGuestCount }}
          guest{{ assignModalGuestCount === 1 ? '' : 's' }}
          to an existing group.
        </p>
        <UFormField label="Group" name="targetGroup" required>
          <USelect
            v-model="targetGroupId"
            :items="groupOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            :disabled="isGroupActionLoading"
          />
        </UFormField>
        <div class="mt-4 flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="isGroupActionLoading"
            @click="closeAddToExistingModal"
          />
          <UButton
            label="Add to group"
            color="orange"
            :loading="isGroupActionLoading"
            :disabled="!targetGroupId"
            @click="handleAddToExistingGroup"
          />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="isRenameGroupModalOpen"
      title="Rename group"
      :ui="compactGuestModalUi"
      :dismissible="!isGroupActionLoading"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          Rename the group shared by all selected guests.
        </p>
        <UFormField label="Group name" name="renameGroupName">
          <UInput
            v-model="renameGroupName"
            class="w-full"
            placeholder="Smith Family"
            :disabled="isGroupActionLoading"
          />
        </UFormField>
        <div class="mt-4 flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="isGroupActionLoading"
            @click="() => { isRenameGroupModalOpen = false }"
          />
          <UButton
            label="Save"
            color="orange"
            :loading="isGroupActionLoading"
            @click="handleRenameGroup"
          />
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="isRemoveGuestModalOpen"
      title="Remove guest"
      :ui="compactGuestModalUi"
      :dismissible="!deletingGuestId"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          Remove
          <span class="font-medium text-highlighted">{{ guestToRemove?.displayName }}</span>
          from the guest list?
        </p>
        <div class="flex justify-end gap-2">
          <UButton
            label="Back"
            color="neutral"
            variant="outline"
            :disabled="Boolean(deletingGuestId)"
            @click="closeRemoveGuestModal"
          />
          <UButton
            label="Remove guest"
            color="error"
            :loading="Boolean(deletingGuestId)"
            @click="handleRemoveGuest"
          />
        </div>
      </template>
    </UModal>


    <UModal
      v-model:open="isNoQuestionsWarningOpen"
      title="No RSVP questions"
      :ui="compactGuestModalUi"
    >
      <template #body>
        <p class="mb-4 text-sm text-muted">
          This event has no RSVP questions configured. Invitations may not collect
          meaningful responses until you set up RSVP questions in the RSVP dashboard.
        </p>
        <div class="flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            @click="() => { isNoQuestionsWarningOpen = false }"
          />
          <UButton
            label="Send anyway"
            color="orange"
            @click="confirmInviteWithoutQuestions"
          />
        </div>
      </template>
    </UModal>

    <!-- Mobile Floating Add Guest Button -->
    <UButton
      icon="i-lucide-user-plus"
      color="orange"
      size="lg"
      class="md:hidden fixed bottom-5 right-5 z-30 rounded-full size-12 p-0 justify-center shadow-lg cursor-pointer"
      :disabled="mutationsDisabled || (!eventId && !isUiOnlyMode)"
      aria-label="Add new guest"
      @click="() => { isAddGuestModalOpen = true }"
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
          placeholder="Search guests by name, email, group, role, or table..."
          autofocus
          class="w-full"
        />
        <p class="text-xs text-muted">
          {{ filteredDisplayRows.length }} matching guest{{ filteredDisplayRows.length === 1 ? '' : 's' }}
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
          color="orange"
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
