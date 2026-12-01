<script setup lang="ts">
/**
 * Shown on /sites/:siteName when there is no website at that address: the name is wrong,
 * or the event and its website were deleted. Guests land here from a shared link, so it
 * speaks to them, not to hosts.
 */
const props = defineProps<{
  siteName?: string
}>()

const attemptedAddress = computed(() => {
  const name = props.siteName?.trim()
  return name ? `/sites/${name}` : ''
})
</script>

<template>
  <div
    class="relative min-h-dvh overflow-hidden bg-toast-700 text-white flex flex-col"
    data-testid="website-not-found"
  >
    <!-- Ambient warmth, as on the main 404 page -->
    <div
      class="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 size-96 sm:size-125 rounded-full bg-toast-500/25 blur-3xl"
      aria-hidden="true"
    />
    <div
      class="pointer-events-none absolute -bottom-32 right-1/4 size-80 rounded-full bg-bread-500/10 blur-3xl"
      aria-hidden="true"
    />

    <header class="relative z-10 flex justify-center px-6 pt-8 sm:pt-10">
      <NuxtLink to="/" aria-label="Bread + Butter home">
        <img
          src="~/assets/bpb-icons/logo-white.svg"
          alt="Bread + Butter"
          class="h-8 sm:h-9 w-auto"
        >
      </NuxtLink>
    </header>

    <main class="relative z-10 flex flex-1 items-center justify-center px-6 py-12">
      <div class="w-full max-w-xl text-center space-y-7 sm:space-y-8">
        <div
          class="mx-auto flex size-20 sm:size-24 items-center justify-center rounded-full border border-bread-400/30 bg-white/5 shadow-[0_0_60px_-15px] shadow-bread-400/40"
          aria-hidden="true"
        >
          <UIcon name="i-lucide-mail-question" class="size-9 sm:size-10 text-bread-400" />
        </div>

        <div class="space-y-3">
          <h1 class="font-serif text-4xl sm:text-5xl font-bold leading-tight tracking-tight">
            Website not found
          </h1>
          <p class="font-serif text-xl sm:text-2xl font-bold text-bread-400">
            This celebration isn't here
          </p>
        </div>

        <p
          v-if="attemptedAddress"
          class="mx-auto inline-flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 font-mono text-xs sm:text-sm text-bread-300"
        >
          <UIcon name="i-lucide-link-2" class="size-4 shrink-0 text-bread-400" aria-hidden="true" />
          <span class="truncate">{{ attemptedAddress }}</span>
        </p>

        <div class="mx-auto max-w-lg space-y-2 font-sans text-sm sm:text-base leading-relaxed text-white/90">
          <p>The link may be mistyped, or this website is no longer available.</p>
          <p class="text-white/70">
            If you were invited, please check the link with your host.
          </p>
        </div>

        <div class="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-1">
          <UButton
            to="/"
            icon="i-lucide-house"
            color="bread"
            variant="solid"
            size="lg"
            class="w-full sm:w-auto justify-center font-bold text-toast-800"
          >
            Visit Bread + Butter
          </UButton>
          <UButton
            to="/contact-us"
            icon="i-lucide-message-circle"
            color="primary"
            size="lg"
            class="w-full sm:w-auto justify-center font-semibold"
          >
            Contact us
          </UButton>
        </div>
      </div>
    </main>

    <footer class="relative z-10 px-6 pb-8 text-center text-xs text-white/50">
      Event websites by Bread + Butter
    </footer>
  </div>
</template>
