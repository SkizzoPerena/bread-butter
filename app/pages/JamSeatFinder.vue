<script setup lang="ts">
import type { PublicSeatDetail, PublicSeatGuest, PublicSeatList } from '~/types/seating'
import { getApiErrorMessage } from '~/types/auth'
import { currentOriginPath } from '~/utils/seatingQr'
import SeatingQrImage from '~/components/SeatingQrImage.vue'

definePageMeta({ layout: false, middleware: 'seating-enabled' })

const route = useRoute()
const { fetchPublicSeatList, fetchPublicGuestSeat } = useSeating()

const token = computed(() => String(route.params.token || route.query.token || ''))
const listing = ref<PublicSeatList | null>(null)
const seat = ref<PublicSeatDetail | null>(null)
const selectedId = ref('')
const searchQuery = ref('')
const debouncedQuery = ref('')
const isDebouncing = ref(false)
const errorMessage = ref('')
const loading = ref(true)
const loadingSeat = ref(false)

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let skipNextSearchWatch = false

useHead({ title: 'Find your seat' })

onMounted(async () => {
  try {
    listing.value = await fetchPublicSeatList(token.value)
  } catch (error) {
    errorMessage.value = getApiErrorMessage(error, 'This seating plan is not available.')
  } finally {
    loading.value = false
  }
})

onBeforeUnmount(() => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }
})

watch(searchQuery, (val) => {
  if (skipNextSearchWatch) {
    skipNextSearchWatch = false
    return
  }

  selectedId.value = ''
  seat.value = null
  errorMessage.value = ''

  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }

  const trimmed = val.trim()
  if (!trimmed) {
    debouncedQuery.value = ''
    isDebouncing.value = false
    return
  }

  isDebouncing.value = true
  debounceTimer = setTimeout(() => {
    debouncedQuery.value = trimmed
    isDebouncing.value = false
  }, 1000)
})

const matchingGuests = computed<PublicSeatGuest[]>(() => {
  const q = debouncedQuery.value.toLowerCase()
  if (!q || !listing.value || isDebouncing.value) {
    return []
  }
  return listing.value.guests.filter((guest) => {
    const nameMatch = guest.name.toLowerCase().includes(q)
    const hintMatch = guest.hint ? guest.hint.toLowerCase().includes(q) : false
    return nameMatch || hintMatch
  })
})

function clearSearch() {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  skipNextSearchWatch = true
  searchQuery.value = ''
  debouncedQuery.value = ''
  isDebouncing.value = false
  selectedId.value = ''
  seat.value = null
  errorMessage.value = ''
}

function selectGuest(guest: PublicSeatGuest) {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  skipNextSearchWatch = true
  searchQuery.value = guest.name
  debouncedQuery.value = ''
  isDebouncing.value = false
  selectedId.value = guest.id
}

const passQrValue = computed(() => {
  if (!seat.value) return ''
  if (seat.value.attendPath) {
    const path = seat.value.attendPath.includes('?')
      ? seat.value.attendPath
      : `${seat.value.attendPath}?checkin=1`
    return currentOriginPath(path)
  }
  if (seat.value.attendanceToken) {
    return currentOriginPath(`/attend/${seat.value.attendanceToken}?checkin=1`)
  }
  return ''
})

async function selfCheckIn() {
  if (!selectedId.value) {
    if (matchingGuests.value.length === 1 && matchingGuests.value[0]) {
      selectGuest(matchingGuests.value[0])
    }
    if (!selectedId.value) return
  }
  loadingSeat.value = true
  errorMessage.value = ''
  try {
    seat.value = await fetchPublicGuestSeat(token.value, selectedId.value, true)
  } catch (error) {
    seat.value = null
    errorMessage.value = getApiErrorMessage(error, 'That name is not on the attending list.')
  } finally {
    loadingSeat.value = false
  }
}
</script>

<template>
  <div class="min-h-screen bg-jam-800 text-bread-100 flex items-center justify-center p-4">
    <div class="w-full max-w-md rounded-2xl bg-bread-100 text-jam-900 p-6 space-y-4 overflow-hidden">
      <p class="text-sm uppercase tracking-wide">
        Find your seat
      </p>
      <h1 class="text-3xl font-serif font-bold">
        {{ listing?.gatheringName || 'Seating' }}
      </h1>
      <p
        v-if="listing"
        class="text-sm"
      >
        {{ listing.venue }}
      </p>
      <p
        v-if="loading"
        class="text-sm"
      >
        Loading...
      </p>
      <p
        v-else-if="errorMessage"
        class="text-sm"
      >
        {{ errorMessage }}
      </p>
      <Transition
        name="seat-swipe"
        mode="out-in"
      >
        <form
          v-if="listing && !seat"
          key="search"
          class="space-y-3"
          @submit.prevent="selfCheckIn"
        >
        <div class="space-y-1.5">
          <label
            for="seat-finder-search"
            class="block text-sm font-semibold"
          >
            Your name
          </label>
          <div class="relative">
            <UIcon
              name="i-lucide-search"
              class="size-4 text-jam-700/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              id="seat-finder-search"
              v-model="searchQuery"
              type="text"
              autocomplete="off"
              placeholder="Type your name to search..."
              class="w-full rounded-md border border-jam-700/30 bg-white pl-9 pr-9 py-2 text-sm text-jam-900 placeholder:text-jam-700/45 focus:outline-none focus:ring-2 focus:ring-jam-600/40"
            >
            <button
              v-if="searchQuery"
              type="button"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-jam-700/60 hover:text-jam-900 cursor-pointer p-0.5"
              aria-label="Clear search"
              @click="clearSearch"
            >
              <UIcon
                name="i-lucide-x"
                class="size-4"
              />
            </button>
          </div>
        </div>

        <!-- Debounced Search Results (shown 1s after user stops typing) -->
        <div
          v-if="isDebouncing"
          class="rounded-lg bg-white/70 border border-jam-700/15 px-3 py-2.5 text-xs text-jam-800 flex items-center gap-2"
        >
          <UIcon
            name="i-lucide-loader-2"
            class="size-3.5 animate-spin shrink-0"
          />
          <span>Searching guest list...</span>
        </div>

        <div
          v-else-if="debouncedQuery && !selectedId"
          class="rounded-xl bg-white border border-jam-700/20 overflow-hidden shadow-xs divide-y divide-jam-700/10 max-h-60 overflow-y-auto"
        >
          <button
            v-for="guest in matchingGuests"
            :key="guest.id"
            type="button"
            class="w-full text-left px-3.5 py-2.5 hover:bg-jam-50 transition-colors cursor-pointer flex items-center justify-between gap-2"
            @click="selectGuest(guest)"
          >
            <div class="min-w-0">
              <p class="text-sm font-semibold text-jam-900 truncate">
                {{ guest.name }}
              </p>
              <p
                v-if="guest.hint"
                class="text-xs text-jam-700/75 truncate"
              >
                {{ guest.hint }}
              </p>
            </div>
            <UIcon
              name="i-lucide-chevron-right"
              class="size-4 text-jam-700/60 shrink-0"
            />
          </button>

          <p
            v-if="matchingGuests.length === 0"
            class="px-3.5 py-3 text-xs text-jam-800/80 text-center"
          >
            No matching guests found for "{{ debouncedQuery }}".
          </p>
        </div>

        <button
          type="submit"
          :disabled="loadingSeat || !searchQuery.trim() || (!selectedId && matchingGuests.length !== 1)"
          class="w-full rounded-md bg-jam-800 text-bread-100 py-2 font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {{ loadingSeat ? 'Checking in...' : 'Self Check-in' }}
        </button>
        </form>
        <div
          v-else-if="seat"
          key="pass"
          class="space-y-3"
        >
          <!-- Welcome / Self Check-in Confirmation Card -->
          <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center gap-2.5 text-emerald-900 shadow-2xs">
            <UIcon
              name="i-lucide-check-circle-2"
              class="size-5 text-emerald-600 shrink-0"
            />
            <div class="text-left">
              <p class="text-sm font-bold leading-tight">
                Welcome! Self check-in successful
              </p>
              <p class="text-xs text-emerald-800/80">
                Here is your seat pass for the event.
              </p>
            </div>
          </div>

          <div
            class="rounded-xl bg-white p-5 space-y-3 text-center border border-jam-700/15 shadow-xs"
          >
        <p class="text-[11px] uppercase tracking-wider font-semibold text-jam-700/75">
          Seat pass
        </p>
        <div class="space-y-1">
          <p class="text-xl font-serif font-bold text-jam-900">
            {{ seat.name }}
          </p>
          <p
            v-if="seat.seated"
            class="text-sm font-medium text-jam-800"
          >
            {{ seat.tableLabel }}, seat {{ seat.seatNumber }}
          </p>
          <p
            v-else
            class="text-sm text-jam-700/80"
          >
            Your seat is not assigned yet.
          </p>
        </div>

        <template v-if="passQrValue">
          <div class="flex justify-center pt-1">
            <SeatingQrImage
              :value="passQrValue"
              alt="Attendance QR code"
            />
          </div>
          <p class="text-xs text-jam-700/75">
            Show this QR at the door.
          </p>
        </template>

        <div
          v-if="seat.companions?.length"
          class="space-y-2 text-left pt-2 border-t border-jam-700/15"
        >
          <h2 class="text-base font-serif font-bold text-jam-900">
            Your companions
          </h2>
          <div
            v-for="companion in seat.companions"
            :key="companion._id"
            class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-jam-700/20 bg-bread-50/50 p-3 text-xs"
          >
            <div>
              <p class="font-semibold text-jam-900">
                {{ companion.name }}
              </p>
              <p class="text-jam-700/80">
                {{ companion.seatNumber ? `${companion.tableLabel}, seat ${companion.seatNumber}` : 'Seat not assigned yet' }}
              </p>
            </div>
            <NuxtLink
              :to="companion.attendPath"
              class="rounded-md border border-jam-800 px-2.5 py-1 font-medium text-jam-900 hover:bg-jam-50"
            >
              Open pass
            </NuxtLink>
          </div>
        </div>
          </div>

          <button
            type="button"
            class="w-full rounded-md border border-jam-700/30 bg-white/80 hover:bg-white text-jam-900 py-2 text-xs font-semibold cursor-pointer transition-colors"
            @click="clearSearch"
          >
            Check in another guest
          </button>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.seat-swipe-enter-active,
.seat-swipe-leave-active {
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease;
}

.seat-swipe-enter-from {
  opacity: 0;
  transform: translateX(28px);
}

.seat-swipe-leave-to {
  opacity: 0;
  transform: translateX(-28px);
}
</style>
