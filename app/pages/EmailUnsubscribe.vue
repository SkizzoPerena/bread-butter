<script setup lang="ts">
import { getApiErrorMessage } from '~/types/auth'

// Opened from the link at the bottom of the weekly report email. Works without logging in.
// The page waits for a click instead of unsubscribing on load, so email link scanners
// that open every link can't unsubscribe anyone.
definePageMeta({ layout: false })

useHead({ title: 'Email preferences' })

const route = useRoute()
const { fetchPreferences, setWeeklyReport } = useEmailPreferences()

const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))

const isLoading = ref(true)
const isSaving = ref(false)
const loadError = ref('')
const actionError = ref('')
const maskedEmail = ref('')
const weeklyReportEnabled = ref(true)
const changed = ref(false)

async function load() {
  if (!token.value) {
    loadError.value = 'This link is incomplete. You can manage your emails from your profile instead.'
    isLoading.value = false
    return
  }
  try {
    const preferences = await fetchPreferences(token.value)
    maskedEmail.value = preferences.maskedEmail
    weeklyReportEnabled.value = preferences.weeklyReportEnabled
  } catch (error) {
    loadError.value = getApiErrorMessage(error, 'This link is invalid. You can manage your emails from your profile instead.')
  } finally {
    isLoading.value = false
  }
}

async function toggle(enabled: boolean) {
  if (isSaving.value) return
  isSaving.value = true
  actionError.value = ''
  try {
    const response = await setWeeklyReport(token.value, enabled)
    weeklyReportEnabled.value = response.weeklyReportEnabled
    changed.value = true
  } catch (error) {
    actionError.value = getApiErrorMessage(error, 'Something went wrong. Please try again.')
  } finally {
    isSaving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="min-h-screen bg-jam-800 text-bread-100 flex items-center justify-center p-4">
    <div class="w-full max-w-md rounded-2xl bg-bread-100 text-jam-900 p-6 space-y-4 text-center">
      <h1 class="text-3xl font-serif font-bold">
        Weekly report emails
      </h1>

      <p v-if="isLoading" class="text-sm">
        Loading your preferences...
      </p>

      <template v-else-if="loadError">
        <p>{{ loadError }}</p>
        <div class="flex flex-wrap justify-center gap-2">
          <UButton to="/user/profile" color="jam">
            Go to my profile
          </UButton>
          <UButton to="/" variant="outline" color="jam">
            Back home
          </UButton>
        </div>
      </template>

      <template v-else>
        <p v-if="maskedEmail" class="text-sm">
          For {{ maskedEmail }}
        </p>

        <template v-if="weeklyReportEnabled">
          <p v-if="changed">
            You're subscribed again. Your next report arrives on Friday.
          </p>
          <p v-else>
            Every Friday we email you what you finished this week and what's next for your events.
            Don't want it anymore?
          </p>
          <UButton color="jam" :loading="isSaving" :disabled="isSaving" @click="toggle(false)">
            Unsubscribe from weekly reports
          </UButton>
        </template>

        <template v-else>
          <p v-if="changed">
            You've been unsubscribed. You won't get weekly reports anymore.
          </p>
          <p v-else>
            You're not getting weekly reports.
          </p>
          <p class="text-sm">
            Changed your mind? You can turn them back on anytime.
          </p>
          <UButton color="jam" variant="outline" :loading="isSaving" :disabled="isSaving" @click="toggle(true)">
            Resubscribe
          </UButton>
        </template>

        <p v-if="actionError" class="text-sm text-red-700">
          {{ actionError }}
        </p>

        <p class="text-xs">
          Other emails about your events and account aren't affected. You can also change this in
          <NuxtLink to="/user/profile" class="underline">
            Profile → Preferences
          </NuxtLink>.
        </p>
      </template>
    </div>
  </div>
</template>
