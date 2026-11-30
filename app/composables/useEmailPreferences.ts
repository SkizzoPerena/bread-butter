export interface EmailPreferences {
  maskedEmail: string
  weeklyReportEnabled: boolean
}

interface EmailPreferencesResponse extends EmailPreferences {
  success: boolean
  message?: string
}

/**
 * Email preferences reached from a link in an email, without logging in.
 * The signed token in the link says whose preferences they are.
 */
export function useEmailPreferences() {
  const { apiRequest, loadPageData, isUiOnlyMode } = useApiMode()
  let mockEnabled = true

  const path = (token: string, action = '') =>
    `/public/email-preferences${action}?token=${encodeURIComponent(token)}`

  async function fetchPreferences(token: string): Promise<EmailPreferences> {
    return loadPageData({
      mock: () => ({ maskedEmail: 'j***@example.com', weeklyReportEnabled: mockEnabled }),
      fetch: () => apiRequest<EmailPreferencesResponse>(path(token), { authenticated: false })
    })
  }

  async function setWeeklyReport(token: string, enabled: boolean): Promise<EmailPreferencesResponse> {
    if (isUiOnlyMode.value) {
      mockEnabled = enabled
      return {
        success: true,
        maskedEmail: 'j***@example.com',
        weeklyReportEnabled: enabled,
        message: enabled
          ? "You're subscribed to the weekly report again."
          : "You've been unsubscribed from the weekly report."
      }
    }

    return apiRequest<EmailPreferencesResponse>(path(token, enabled ? '/resubscribe' : '/unsubscribe'), {
      method: 'POST',
      authenticated: false
    })
  }

  return { fetchPreferences, setWeeklyReport }
}
