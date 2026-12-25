<script setup lang="ts">
import type { EventRecord } from '~/types/event'
import type { CurrentTierInfo, PlanCatalogEntry, TierUpgradeOption } from '~/types/upgrade'
import { formatEventPriceTier } from '~/types/event'
import { isEventFullyPaid, hasPendingPaymentBlockingUpgrade, getPendingUpgradeTargetName } from '~/types/payment'
import type { PendingUpgradeInfo } from '~/types/upgrade'
import { reportApiError } from '~/types/auth'
import { formatPhp, getTierFeatureBullets } from '~/utils/tierUpgradeFeatures'
import { resolveEventDashboardPath } from '~/utils/eventTierFeatures'
import {
  getProofSubmitPayload,
  type PaymentProofPanelExpose,
} from '~/utils/paymentMethod'
import PaymentCheckoutPanel from '~/components/PaymentCheckoutPanel.vue'
import PaymentProofPanel from '~/components/PaymentProofPanel.vue'

definePageMeta({
  layout: 'event-sub-navbar',
  key: (route) => route.fullPath,
  useLogo: true,
  title: 'Upgrade Plan',
  bgClass: 'bg-amber-50',
})

const toast = useToast()
const route = useRoute()
const { fetchEvent } = useEvents()
const { getTierUpgradeOptions, createTierUpgradeCheckoutSession, submitTierUpgradePayment } = useUpgrade()
const { cancelCheckout } = usePayments()
const { isUiOnlyMode, loadPageData } = useApiMode()
const { isPaymongoActivated } = usePaymongoActivation()
const { getOrCreateIdempotencyKey, rememberCheckoutIds, redirectToCheckout } = usePayMongoCheckout()
const { finishPageTransition } = usePageTransition()
const proofPanel = ref<PaymentProofPanelExpose | null>(null)

type ViewStep = 'select' | 'pay'

const eventId = computed(() => {
  const value = route.query.eventId
  return typeof value === 'string' ? value : ''
})

const currentStep = ref<ViewStep>('select')
const eventRecord = ref<EventRecord | null>(null)
const currentTier = ref<CurrentTierInfo | null>(null)
const planCatalog = ref<PlanCatalogEntry[]>([])
const upgradeOptions = ref<TierUpgradeOption[]>([])
const eventFullyPaidFromApi = ref(true)
const pendingUpgrade = ref<PendingUpgradeInfo | null>(null)
const selectedUpgrade = ref<TierUpgradeOption | null>(null)
const isLoading = ref(true)
const isSubmitting = ref(false)
const isCancelling = ref(false)

const isPaymongoPending = computed(() => pendingUpgrade.value?.provider === 'PAYMONGO')

const usePaymongoCheckout = computed(() => isPaymongoActivated.value)

const paymentPendingReview = computed(() =>
  hasPendingPaymentBlockingUpgrade(eventRecord.value),
)

const isComplimentaryEvent = ref(false)

const hasPendingUpgrade = computed(() =>
  Boolean(pendingUpgrade.value) || paymentPendingReview.value,
)

/** Only a proof waiting for review blocks an upgrade. Choosing a plan replaces an open checkout. */
const isUpgradeBlocked = computed(() => hasPendingUpgrade.value && !isPaymongoPending.value)

const pendingUpgradeTargetName = computed(() =>
  pendingUpgrade.value?.targetTierName
  ?? getPendingUpgradeTargetName(eventRecord.value)
  ?? 'selected plan',
)

const pendingUpgradeMessage = computed(() => {
  if (isPaymongoPending.value) {
    return `Your upgrade to ${pendingUpgradeTargetName.value} is waiting for your payment. Finish paying, cancel it, or choose another plan to replace it.`
  }
  return `Your upgrade to ${pendingUpgradeTargetName.value} is pending admin review. You cannot submit another upgrade until it is verified.`
})

const isEventPaid = computed(() =>
  eventRecord.value ? isEventFullyPaid(eventRecord.value) : false,
)

const hasAvailableUpgrades = computed(() => upgradeOptions.value.length > 0)

const dashboardPath = computed(() => resolveEventDashboardPath(eventRecord.value))

const amountDue = computed(() => {
  if (!selectedUpgrade.value) return 0
  return selectedUpgrade.value.paymentSummary.balanceDue
    || selectedUpgrade.value.priceDifferencePhp
})

function planStatusLabel(plan: PlanCatalogEntry): string {
  if (plan.status === 'current') return 'Current plan'
  if (plan.eligible) return 'Available'
  return 'Not available'
}

function planStatusColor(plan: PlanCatalogEntry): 'success' | 'warning' | 'neutral' {
  if (plan.status === 'current') return 'success'
  if (plan.eligible) return 'warning'
  return 'neutral'
}

async function loadPage() {
  const id = eventId.value
  if (!id) {
    toast.add({
      title: 'Missing event',
      description: 'Open an event from your dashboard first.',
      color: 'error',
    })
    await navigateTo('/')
    return
  }

  isLoading.value = true
  try {
    const [eventResponse, optionsResponse] = await Promise.all([
      fetchEvent(id, true),
      getTierUpgradeOptions(id),
    ])

    eventRecord.value = eventResponse.event

    if (!isUiOnlyMode.value && !isEventFullyPaid(eventResponse.event)) {
      toast.add({
        title: 'Complete initial payment first',
        description: 'Your event must be fully paid before upgrading.',
        color: 'warning',
      })
      await navigateTo({ path: '/event/payment-review', query: { eventId: id } })
      return
    }

    currentTier.value = optionsResponse.currentTier
    planCatalog.value = optionsResponse.allPlans ?? []
    upgradeOptions.value = optionsResponse.upgrades ?? []
    pendingUpgrade.value = optionsResponse.pendingUpgrade ?? null
    eventFullyPaidFromApi.value = optionsResponse.eventFullyPaid !== false
    isComplimentaryEvent.value = optionsResponse.isComplimentary === true

    if (hasPendingUpgrade.value) {
      currentStep.value = 'select'
      selectedUpgrade.value = null
    }
  } catch (error) {
    reportApiError(toast, { title: 'Could not load upgrade options', error })
    await navigateTo({ path: dashboardPath.value, query: { eventId: id } })
  } finally {
    isLoading.value = false
    finishPageTransition()
  }
}

function selectUpgrade(option: TierUpgradeOption) {
  if (isUpgradeBlocked.value) return
  selectedUpgrade.value = option
  currentStep.value = 'pay'
}

function selectUpgradeFromPlan(plan: PlanCatalogEntry) {
  if (!plan.eligible || isUpgradeBlocked.value) return
  const match = upgradeOptions.value.find((option) => option.targetTierId === plan.tierId)
  if (match) selectUpgrade(match)
}

function goBackToSelection() {
  currentStep.value = 'select'
  selectedUpgrade.value = null
}

async function submitUpgradePayment() {
  const id = eventId.value
  const upgrade = selectedUpgrade.value

  if (!id || !upgrade) return

  if (isUpgradeBlocked.value) {
    toast.add({
      title: 'Upgrade pending review',
      description: pendingUpgradeMessage.value,
      color: 'warning',
    })
    return
  }

  isSubmitting.value = true
  try {
    if (!usePaymongoCheckout.value) {
      const proofPayload = getProofSubmitPayload(proofPanel.value)
      if (!proofPayload) {
        toast.add({
          title: 'Incomplete payment proof',
          description: 'Select a payment method, enter a reference ID, and upload your receipt.',
          color: 'warning',
        })
        return
      }

      await submitTierUpgradePayment(id, {
        targetTierId: upgrade.targetTierId,
        ...proofPayload,
      })
      toast.add({
        title: 'Upgrade payment submitted',
        description: 'Your proof is awaiting admin review.',
        color: 'success',
      })
      await loadPage()
      return
    }

    const idempotencyKey = getOrCreateIdempotencyKey(`upgrade:${id}:${upgrade.targetTierId}`)
    const checkout = await createTierUpgradeCheckoutSession(id, {
      targetTierId: upgrade.targetTierId,
      cancelPath: `/event/upgrade?eventId=${id}&cancelled=1`,
    }, idempotencyKey)

    if (checkout.alreadyPaid) {
      await navigateTo({
        path: '/user/payment/success',
        query: { payment_id: checkout.paymentId, checkout_id: checkout.checkoutId || undefined },
      })
      return
    }

    if (!checkout.checkoutUrl) {
      toast.add({
        title: 'Could not start checkout',
        description: checkout.message || 'PayMongo did not return a checkout URL.',
        color: 'error',
      })
      return
    }

    rememberCheckoutIds(checkout.checkoutId, checkout.paymentId)
    if (isUiOnlyMode.value) {
      await navigateTo(checkout.checkoutUrl)
      return
    }
    redirectToCheckout(checkout.checkoutUrl)
  } catch (error) {
    reportApiError(toast, {
      title: usePaymongoCheckout.value ? 'Could not start checkout' : 'Could not submit payment',
      error,
    })
  } finally {
    isSubmitting.value = false
  }
}

async function continuePendingCheckout() {
  const id = eventId.value
  const targetTierId = pendingUpgrade.value?.targetTierId
  if (!id || !targetTierId) return
  selectedUpgrade.value = upgradeOptions.value.find((option) => option.targetTierId === targetTierId) ?? {
    targetTierId,
    name: pendingUpgrade.value?.targetTierName || 'selected plan',
    code: '',
    pricePhp: pendingUpgrade.value?.amount ?? 0,
    priceDifferencePhp: pendingUpgrade.value?.amount ?? 0,
    emailCreditsDelta: 0,
    paymentSummary: {
      requiredAmount: pendingUpgrade.value?.amount ?? 0,
      totalReceived: 0,
      balanceDue: pendingUpgrade.value?.amount ?? 0,
      isFullyPaid: false,
    },
  }
  currentStep.value = 'pay'
  await submitUpgradePayment()
}

async function cancelPendingCheckout() {
  if (!pendingUpgrade.value) return
  isCancelling.value = true
  try {
    await cancelCheckout(pendingUpgrade.value._id)
    toast.add({ title: 'Checkout cancelled', description: 'No charge was made.', color: 'success' })
  } catch (error) {
    reportApiError(toast, { title: 'Could not cancel checkout', error })
  } finally {
    isCancelling.value = false
  }
  await loadPage()
}

onMounted(() => {
  if (route.query.cancelled === '1') {
    toast.add({
      title: 'Checkout cancelled',
      description: 'No charge was made. You can proceed to checkout when you are ready.',
      color: 'warning',
    })
  }
  void loadPageData({
    fetch: loadPage,
    mock: loadPage,
  })
})
</script>

<template>
  <UContainer class="py-6 space-y-6">
    <div v-if="isLoading" class="flex items-center justify-center py-16 text-muted">
      <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
      <span class="ml-2 text-sm">Loading upgrade options...</span>
    </div>

    <template v-else>
      <UAlert
        v-if="hasPendingUpgrade"
        color="warning"
        variant="subtle"
        icon="i-lucide-clock"
        :title="isPaymongoPending ? 'Checkout not finished' : 'Upgrade pending verification'"
        :description="pendingUpgradeMessage"
      />

      <template v-if="currentStep === 'select'">
        <div class="space-y-2 text-center">
          <UBadge color="warning" variant="subtle">Upgrade Event Plan</UBadge>
          <h1 class="text-2xl font-bold font-serif text-toast-900">Your plan</h1>
          <p class="text-sm text-muted">{{ eventRecord?.eventName }}</p>
        </div>

        <UPageCard class="white-bread-container space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p class="text-xs uppercase tracking-wide text-muted">Current plan (from server)</p>
              <h2 class="text-xl font-bold font-serif text-toast-900">
                {{ currentTier?.name ?? formatEventPriceTier(eventRecord) }}
              </h2>
              <p v-if="currentTier?.code" class="text-xs text-muted mt-1">
                Code: {{ currentTier.code }}
                <span v-if="currentTier.pricePhp"> · {{ formatPhp(currentTier.pricePhp) }}</span>
              </p>
            </div>
            <UBadge :color="hasPendingUpgrade ? 'warning' : 'success'" variant="subtle">
              {{ hasPendingUpgrade ? 'Upgrade pending' : 'Active' }}
            </UBadge>
          </div>
          <p v-if="!eventFullyPaidFromApi" class="text-sm text-amber-700">
            Initial event payment is not complete. Finish payment before upgrading.
          </p>
        </UPageCard>

        <div class="space-y-3">
          <h2 class="text-lg font-bold font-serif text-toast-900">All plans</h2>
          <p class="text-sm text-muted">
            Compare every plan and see why each upgrade is available or blocked for this event.
          </p>

          <div class="space-y-3">
            <UPageCard
              v-for="plan in planCatalog"
              :key="plan.tierId"
              class="white-bread-container"
              :class="plan.eligible ? 'cursor-pointer hover:ring-2 hover:ring-toast-500/40 transition-all' : ''"
              @click="selectUpgradeFromPlan(plan)"
            >
              <div class="space-y-3">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 class="text-lg font-bold font-serif text-toast-900">{{ plan.name }}</h3>
                    <p class="text-sm text-muted">
                      {{ formatPhp(plan.pricePhp) }}
                      <span v-if="plan.priceDifferencePhp && plan.status !== 'current'">
                        · {{ formatPhp(plan.priceDifferencePhp) }} to upgrade
                      </span>
                    </p>
                  </div>
                  <UBadge :color="planStatusColor(plan)" variant="subtle">
                    {{ planStatusLabel(plan) }}
                  </UBadge>
                </div>

                <p
                  v-if="plan.reason"
                  class="text-sm"
                  :class="plan.eligible ? 'text-muted' : 'text-amber-800'"
                >
                  {{ plan.reason }}
                </p>

                <p v-if="plan.emailCreditsDelta > 0 && plan.eligible" class="text-xs text-toast-700">
                  +{{ plan.emailCreditsDelta.toLocaleString() }} email credits
                </p>

                <ul v-if="plan.eligible" class="text-xs space-y-1.5 text-toast-900">
                  <li
                    v-for="feature in getTierFeatureBullets(plan.code)"
                    :key="feature"
                    class="flex items-center gap-1.5"
                  >
                    <UIcon name="i-lucide-check" class="size-3.5 text-emerald-600 shrink-0" />
                    <span>{{ feature }}</span>
                  </li>
                </ul>

                <UButton
                  v-if="plan.eligible"
                  block
                  color="primary"
                  class="bg-toast-600 hover:bg-toast-700 text-white font-bold"
                  @click.stop="selectUpgradeFromPlan(plan)"
                >
                  Upgrade to {{ plan.name }}
                </UButton>
              </div>
            </UPageCard>
          </div>
        </div>

        <div
          v-if="hasPendingUpgrade"
          class="white-bread-container p-6 text-center space-y-3"
        >
          <UIcon name="i-lucide-clock" class="size-10 text-amber-600 mx-auto" />
          <p class="text-sm text-muted max-w-lg mx-auto">
            {{ pendingUpgradeMessage }}
            Track status under
            <NuxtLink to="/user/transactions" class="font-semibold text-toast-700 underline">
              Transactions
            </NuxtLink>.
          </p>
          <UButton
            v-if="isPaymongoPending && usePaymongoCheckout"
            block
            color="primary"
            class="bg-toast-600 hover:bg-toast-700 text-white font-bold"
            :loading="isSubmitting"
            @click="continuePendingCheckout"
          >
            Continue to checkout
          </UButton>
          <UButton
            v-if="isPaymongoPending"
            block
            color="neutral"
            variant="outline"
            :loading="isCancelling"
            :disabled="isSubmitting"
            @click="cancelPendingCheckout"
          >
            Cancel checkout
          </UButton>
          <UButton
            :to="{ path: dashboardPath, query: { eventId: eventId || undefined } }"
            color="neutral"
            variant="outline"
          >
            Back to Event Dashboard
          </UButton>
        </div>

        <div
          v-else-if="!hasAvailableUpgrades"
          class="white-bread-container p-6 text-center space-y-2"
        >
          <UIcon name="i-lucide-info" class="size-8 text-muted mx-auto" />
          <p v-if="isComplimentaryEvent" class="text-sm text-muted max-w-lg mx-auto">
            This event was given to you for free, so it can't be upgraded to another package.
            You can still buy extra email credits.
          </p>
          <p v-else class="text-sm text-muted max-w-lg mx-auto">
            No upgrades can be purchased right now. Check the reasons above for Butter and
            Bread + Butter. If you believe you are on Bread but see Bread + Butter as current,
            your event may already be on the highest tier in the database.
          </p>
          <UButton
            :to="{ path: dashboardPath, query: { eventId: eventId || undefined } }"
            color="neutral"
            variant="outline"
          >
            Back to Event Dashboard
          </UButton>
        </div>
      </template>

      <template v-else-if="selectedUpgrade">
        <div class="flex items-center gap-2">
          <UButton
            icon="i-lucide-arrow-left"
            variant="ghost"
            color="neutral"
            @click="goBackToSelection"
          >
            Back
          </UButton>
          <div>
            <h1 class="text-xl font-bold font-serif text-toast-900">Pay for {{ selectedUpgrade.name }}</h1>
            <p class="text-sm text-muted">{{ eventRecord?.eventName }}</p>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          <UPageCard class="white-bread-container md:col-span-5 space-y-3">
            <h2 class="text-lg font-bold font-serif text-toast-800">Order Summary</h2>
            <div class="space-y-2 text-sm">
              <div class="flex justify-between">
                <span class="text-muted">Current plan</span>
                <span class="font-semibold">{{ currentTier?.name ?? '—' }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted">Upgrading to</span>
                <span class="font-semibold">{{ selectedUpgrade.name }}</span>
              </div>
              <div class="flex justify-between font-bold text-toast-900 border-t border-default pt-2">
                <span>Amount due</span>
                <span>{{ formatPhp(amountDue) }}</span>
              </div>
            </div>
          </UPageCard>

          <div class="md:col-span-7">
            <PaymentCheckoutPanel
              v-if="usePaymongoCheckout"
              :amount-due="amountDue"
              :loading="isSubmitting"
              :disabled="(hasPendingUpgrade && !isPaymongoPending) || !isEventPaid"
              @submit="submitUpgradePayment"
            />
            <PaymentProofPanel
              v-else
              ref="proofPanel"
              :amount-due="amountDue"
              :loading="isSubmitting"
              :disabled="(hasPendingUpgrade && !isPaymongoPending) || !isEventPaid"
              @submit="submitUpgradePayment"
            />
          </div>
        </div>
      </template>
    </template>
  </UContainer>
</template>
