<script setup lang="ts">
import type { EventRecord } from '~/types/event'
import type { EmailCreditPackage } from '~/types/upgrade'
import { getPendingPayment, isEmailCreditPurchasePending } from '~/types/payment'
import { reportApiError } from '~/types/auth'
import { formatPhp } from '~/utils/tierUpgradeFeatures'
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
  title: 'Buy Email Credits',
  bgClass: 'bg-violet-50',
})

const toast = useToast()
const route = useRoute()
const { fetchEvent, getCachedEvent } = useEvents()
const { getEmailCreditPackages, createEmailCreditCheckoutSession, submitEmailCreditPayment } = useUpgrade()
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
const packages = ref<EmailCreditPackage[]>([])
const selectedPackage = ref<EmailCreditPackage | null>(null)
const isLoading = ref(true)
const isSubmitting = ref(false)
const isCancelling = ref(false)

const hasPendingEmailCreditPayment = computed(() =>
  isEmailCreditPurchasePending(eventRecord.value),
)

/** The PayMongo checkout the customer started and hasn't paid yet. */
const openCheckout = computed(() => {
  const pending = getPendingPayment(eventRecord.value)
  return pending?.type === 'EMAIL_CREDIT_PURCHASE' && pending.provider === 'PAYMONGO' ? pending : null
})
const openCheckoutPackage = computed(() => {
  const pending = openCheckout.value
  if (!pending || !('emailCreditPackageId' in pending)) return null
  return packages.value.find((pkg) => pkg._id === pending.emailCreditPackageId) ?? null
})

/** Only a proof waiting for review blocks a purchase. Choosing a package replaces an open checkout. */
const isPurchaseBlocked = computed(() => hasPendingEmailCreditPayment.value && !openCheckout.value)

const usePaymongoCheckout = computed(() => isPaymongoActivated.value)

const pendingEmailCreditMessage = computed(() =>
  openCheckout.value
    ? 'Your email credit checkout is still open. Finish paying, cancel it, or choose another package to replace it.'
    : 'Your email credit payment is pending admin review. You cannot buy more credits until it is verified.',
)

const remainingEmails = computed(() => {
  const value = eventRecord.value?.remainingEmails
  return typeof value === 'number' ? value : null
})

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
    const [eventResponse, packagesResponse] = await Promise.all([
      fetchEvent(id, true),
      getEmailCreditPackages(),
    ])

    eventRecord.value = eventResponse.event
    packages.value = packagesResponse.packages ?? []

    if (isEmailCreditPurchasePending(eventResponse.event)) {
      currentStep.value = 'select'
      selectedPackage.value = null
    }
  } catch (error) {
    reportApiError(toast, { title: 'Could not load email credit packages', error })
    const cached = getCachedEvent(id)
    await navigateTo({ path: resolveEventDashboardPath(cached), query: { eventId: id } })
  } finally {
    isLoading.value = false
    finishPageTransition()
  }
}

function selectPackage(pkg: EmailCreditPackage) {
  if (isPurchaseBlocked.value) return
  selectedPackage.value = pkg
  currentStep.value = 'pay'
}

function goBackToSelection() {
  currentStep.value = 'select'
  selectedPackage.value = null
}

async function submitCreditPayment() {
  const id = eventId.value
  const pkg = selectedPackage.value

  if (!id || !pkg) return

  if (isPurchaseBlocked.value) {
    toast.add({
      title: 'Email credit payment pending review',
      description: pendingEmailCreditMessage.value,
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

      await submitEmailCreditPayment(id, {
        emailCreditPackageId: pkg._id,
        ...proofPayload,
      })
      toast.add({
        title: 'Email credit payment submitted',
        description: 'Your proof is awaiting admin review.',
        color: 'success',
      })
      await loadPage()
      return
    }

    const idempotencyKey = getOrCreateIdempotencyKey(`email-credits:${id}:${pkg._id}`)
    const checkout = await createEmailCreditCheckoutSession(id, {
      emailCreditPackageId: pkg._id,
      cancelPath: `/event/email-credits?eventId=${id}&cancelled=1`,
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

async function continueOpenCheckout() {
  if (!openCheckoutPackage.value) return
  selectPackage(openCheckoutPackage.value)
  await submitCreditPayment()
}

async function cancelOpenCheckout() {
  if (!openCheckout.value) return
  isCancelling.value = true
  try {
    await cancelCheckout(openCheckout.value._id)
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
      <span class="ml-2 text-sm">Loading packages...</span>
    </div>

    <template v-else>
      <UAlert
        v-if="hasPendingEmailCreditPayment"
        color="warning"
        variant="subtle"
        icon="i-lucide-clock"
        :title="openCheckout ? 'Checkout not finished' : 'Email credit payment pending verification'"
        :description="pendingEmailCreditMessage"
      />

      <div v-if="openCheckout && currentStep === 'select'" class="flex flex-wrap justify-center gap-2">
        <UButton
          v-if="usePaymongoCheckout && openCheckoutPackage"
          color="primary"
          class="bg-toast-600 hover:bg-toast-700 text-white font-bold"
          :loading="isSubmitting"
          :disabled="isCancelling"
          @click="continueOpenCheckout"
        >
          Continue to checkout
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          :loading="isCancelling"
          :disabled="isSubmitting"
          @click="cancelOpenCheckout"
        >
          Cancel checkout
        </UButton>
      </div>

      <div v-if="remainingEmails != null" class="flex justify-center">
        <UBadge color="violet" variant="subtle" size="lg">
          {{ remainingEmails.toLocaleString() }} emails remaining
        </UBadge>
      </div>

      <div v-if="!packages.length" class="white-bread-container p-8 text-center space-y-4">
        <UIcon name="i-lucide-mail" class="size-10 text-violet-600 mx-auto" />
        <h1 class="text-xl font-bold font-serif text-toast-900">No packages available</h1>
        <p class="text-sm text-muted">Email credit packages are not available right now. Please try again later.</p>
        <UButton
          :to="{ path: '/event/guests', query: { eventId: eventId || undefined } }"
          color="primary"
          class="bg-toast-600 hover:bg-toast-700 text-white"
        >
          Back to Guest List
        </UButton>
      </div>

      <template v-else-if="currentStep === 'select'">
        <div class="space-y-2 text-center">
          <UBadge color="violet" variant="subtle">Email Credits</UBadge>
          <h1 class="text-2xl font-bold font-serif text-toast-900">Buy more email credits</h1>
          <p class="text-sm text-muted">
            For <span class="font-semibold">{{ eventRecord?.eventName }}</span>
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <UPageCard
            v-for="pkg in packages"
            :key="pkg._id"
            class="white-bread-container transition-all"
            :class="isPurchaseBlocked
              ? 'opacity-60'
              : 'cursor-pointer hover:ring-2 hover:ring-violet-500/40'"
            @click="selectPackage(pkg)"
          >
            <div class="space-y-3 text-center">
              <UIcon name="i-lucide-mail" class="size-8 text-violet-600 mx-auto" />
              <h2 class="text-lg font-bold font-serif text-toast-900">{{ pkg.name }}</h2>
              <p class="text-2xl font-bold text-violet-700">{{ pkg.emailCredits.toLocaleString() }} emails</p>
              <p class="text-sm text-muted">{{ formatPhp(pkg.pricePhp) }}</p>
              <UButton
                block
                color="primary"
                class="bg-toast-600 hover:bg-toast-700 text-white font-bold"
                :disabled="isPurchaseBlocked"
              >
                {{ isPurchaseBlocked ? 'Purchase pending' : 'Select Package' }}
              </UButton>
            </div>
          </UPageCard>
        </div>
      </template>

      <template v-else-if="selectedPackage">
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
            <h1 class="text-xl font-bold font-serif text-toast-900">{{ selectedPackage.name }}</h1>
            <p class="text-sm text-muted">{{ eventRecord?.eventName }}</p>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          <UPageCard class="white-bread-container md:col-span-5 space-y-3">
            <h2 class="text-lg font-bold font-serif text-toast-800">Order Summary</h2>
            <div class="space-y-2 text-sm">
              <div class="flex justify-between">
                <span class="text-muted">Package</span>
                <span class="font-semibold">{{ selectedPackage.name }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted">Email credits</span>
                <span class="font-semibold">{{ selectedPackage.emailCredits.toLocaleString() }}</span>
              </div>
              <div class="flex justify-between font-bold text-toast-900 border-t border-default pt-2">
                <span>Amount due</span>
                <span>{{ formatPhp(selectedPackage.pricePhp) }}</span>
              </div>
            </div>
          </UPageCard>

          <div class="md:col-span-7">
            <PaymentCheckoutPanel
              v-if="usePaymongoCheckout"
              :amount-due="selectedPackage.pricePhp"
              :loading="isSubmitting"
              :disabled="isPurchaseBlocked"
              @submit="submitCreditPayment"
            />
            <PaymentProofPanel
              v-else
              ref="proofPanel"
              :amount-due="selectedPackage.pricePhp"
              :loading="isSubmitting"
              :disabled="isPurchaseBlocked"
              @submit="submitCreditPayment"
            />
          </div>
        </div>
      </template>
    </template>
  </UContainer>
</template>
