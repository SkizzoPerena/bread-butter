import type {
  AccountMessageResponse,
  AccountResponse,
  AccountUpdatePayload,
  AuthUser,
  UserAccount
} from '~/types/auth'
import { PASSWORD_REASONS, tracked } from '~/utils/analytics'

const MAX_PROFILE_IMAGE_BYTES = 2 * 1024 * 1024

function mockAccount(storedUser: AuthUser | null): UserAccount {
  return {
    email: storedUser?.email ?? 'jane.doe@example.com',
    firstName: storedUser?.firstName ?? 'Jane',
    lastName: storedUser?.lastName ?? 'Doe',
    gender: storedUser?.gender ?? 'FEMALE',
    profileImageURL: storedUser?.profileImageURL ?? '',
    emailNotifEnabled: storedUser?.emailNotifEnabled ?? true,
    weeklyReportEnabled: storedUser?.weeklyReportEnabled ?? true,
    referralDiscountEligible: false,
    referralCode: storedUser?.referralCode ?? 'BB501'
  }
}

export function useAccount() {
  const { user, updateUser, isAuthenticated } = useAuth()
  const { apiRequest, apiUpload, loadPageData, isUiOnlyMode } = useApiMode()

  async function fetchAccount(): Promise<UserAccount> {
    const account = await loadPageData({
      mock: () => mockAccount(user.value),
      fetch: async () => {
        const response = await apiRequest<AccountResponse>('/user/account')
        return response.account
      }
    })

    updateUser({
      email: account.email,
      firstName: account.firstName,
      lastName: account.lastName,
      gender: account.gender,
      profileImageURL: account.profileImageURL,
      emailNotifEnabled: account.emailNotifEnabled ?? true,
      weeklyReportEnabled: account.weeklyReportEnabled ?? true,
      referralCode: account.referralCode
    })

    return account
  }

  async function saveAccount(payload: AccountUpdatePayload): Promise<AccountMessageResponse> {
    if (isUiOnlyMode.value) {
      updateUser(payload)
      return { success: true, message: 'Account updated successfully.' }
    }

    const response = await tracked('user', () => apiRequest<AccountMessageResponse>('/user/account', {
      method: 'PATCH',
      body: payload
    }), { event: 'account_profile_updated' })

    updateUser(payload)
    return response
  }

  async function uploadProfilePicture(file: File): Promise<AccountMessageResponse> {
    if (!['image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
      throw new Error('Please attach a .png, .jpg, or .jpeg file')
    }
    if (file.size > MAX_PROFILE_IMAGE_BYTES) {
      throw new Error('Image must be 2MB or smaller')
    }

    if (isUiOnlyMode.value) {
      updateUser({ profileImageURL: URL.createObjectURL(file) })
      return { success: true, message: 'Profile picture updated successfully.' }
    }

    const formData = new FormData()
    formData.append('image', file)

    const response = await tracked('user', () => apiUpload<AccountMessageResponse>('/user/account/profile-picture', formData), { event: 'account_profile_updated' })
    const account = await fetchAccount()
    updateUser({ profileImageURL: account.profileImageURL })

    return response
  }

  async function changePassword(currentPassword: string, newPassword: string): Promise<AccountMessageResponse> {
    if (isUiOnlyMode.value) {
      return { success: true, message: 'Password changed successfully.' }
    }

    return tracked('user', () => apiRequest<AccountMessageResponse>('/user/account/change-password', {
      method: 'PATCH',
      body: { currentPassword, newPassword }
    }), { event: 'account_password_changed' }, {
      event: 'account_password_rejected',
      reasons: PASSWORD_REASONS,
    })
  }

  async function enableEmailNotifications(): Promise<AccountMessageResponse> {
    if (isUiOnlyMode.value) {
      updateUser({ emailNotifEnabled: true })
      return { success: true, message: 'Email notifications enabled.' }
    }

    const response = await tracked('user', () => apiRequest<AccountMessageResponse>(
      '/user/account/email-notifications/enable',
      { method: 'PATCH' }
    ), { event: 'account_email_notifications_toggled', props: { enabled: true } })
    updateUser({ emailNotifEnabled: true })
    return response
  }

  async function disableEmailNotifications(): Promise<AccountMessageResponse> {
    if (isUiOnlyMode.value) {
      updateUser({ emailNotifEnabled: false })
      return { success: true, message: 'Email notifications disabled.' }
    }

    const response = await tracked('user', () => apiRequest<AccountMessageResponse>(
      '/user/account/email-notifications/disable',
      { method: 'PATCH' }
    ), { event: 'account_email_notifications_toggled', props: { enabled: false } })
    updateUser({ emailNotifEnabled: false })
    return response
  }

  /** Turns the Friday weekly progress report email on or off. */
  async function setWeeklyReportEnabled(enabled: boolean): Promise<AccountMessageResponse> {
    if (isUiOnlyMode.value) {
      updateUser({ weeklyReportEnabled: enabled })
      return { success: true, message: enabled ? 'Weekly report turned on.' : 'Weekly report turned off.' }
    }

    const response = await tracked('user', () => apiRequest<AccountMessageResponse>(
      `/user/account/weekly-report/${enabled ? 'enable' : 'disable'}`,
      { method: 'PATCH' }
    ), { event: 'account_weekly_report_toggled', props: { enabled } })
    updateUser({ weeklyReportEnabled: enabled })
    return response
  }

  return {
    isAuthenticated,
    isUiOnlyMode,
    fetchAccount,
    saveAccount,
    uploadProfilePicture,
    changePassword,
    enableEmailNotifications,
    disableEmailNotifications,
    setWeeklyReportEnabled,
  }
}
