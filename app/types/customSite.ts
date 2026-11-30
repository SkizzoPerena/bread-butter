import type { DressCodeRecord } from './dressCode'
import type { GalleryRecord } from './gallery'
import type { PublicPlaylistRecord } from './playlist'

export interface CustomSiteTidbit {
  _id?: string
  title: string
  content: string
}

export interface CustomSiteContentSection {
  _id?: string
  type: 'heading' | 'paragraph'
  content: string
}

export interface CustomSiteScheduleItem {
  _id?: string
  title: string
  description: string
  location?: string
  date?: string
  startTime?: string
  endTime?: string
  isAllDay?: boolean
}

export interface CustomSiteClosing {
  title?: string
  message?: string
}

export interface CustomSiteWeddingPartyMember {
  id?: string
  name: string
  role: string
  notes?: string
}

export interface CustomSiteAccommodation {
  id?: string
  name: string
  address?: string
  rating?: string
  distance?: string
  description?: string
  link?: string
  image?: string
}

export interface CustomSiteWhereToStay {
  location?: string
  latitude?: number | null
  longitude?: number | null
  accommodations?: CustomSiteAccommodation[]
}

export interface CustomSiteTypography {
  name?: string
  headerFont?: string
  subheaderFont?: string
  bodyFont?: string
}

export interface CustomSiteColorPalette {
  background?: string
  surface?: string
  primary?: string
  text?: string
  heading?: string
}

export interface CustomSiteGiftRegistry {
  qrCodes: {
    qrCodeUrl?: string
    bankType?: string
    accountName?: string
    accountNumber?: string
  }[]
  wishedItems: {
    name: string
    url?: string
    imageURL?: string | null
    isFulfilled?: boolean
  }[]
}

export interface CustomSiteRecord {
  _id: string
  event: string
  passwordProtected?: boolean
  passcode?: string
  templateType: string
  siteName: string
  title: string
  subtitle: string
  headerImageURL: string
  colorPalette?: string | CustomSiteColorPalette | Record<string, string>
  colorPaletteName?: string
  typography?: CustomSiteTypography | null
  fontFamily?: string | null
  motif?: string
  contactEmail?: string
  tidbits?: CustomSiteTidbit[]
  contentSections?: CustomSiteContentSection[]
  schedule?: CustomSiteScheduleItem[]
  closing?: CustomSiteClosing
  whereToStay?: CustomSiteWhereToStay
  enabledComponents?: string[]
  isPublished?: boolean
  gallery?: { imageURL: string; caption?: string }[]
  galleryRecord?: GalleryRecord | null
  invertColors?: boolean
  simplifiedColors?: boolean
  singlePageSite?: boolean
  diyComponents?: { id: string; name: string; header: string; content?: string; description?: string }[]
  weddingParty?: CustomSiteWeddingPartyMember[]
  rsvpDeadlineDate?: string | null
  eventDate?: string | null
  eventVenue?: string | null
  dressCode?: DressCodeRecord | null
  giftRegistry?: CustomSiteGiftRegistry | null
  /** Present only on the public site, when the Playlists section is on. */
  playlists?: PublicPlaylistRecord[]
  qaTitle?: string
  qaDescription?: string
  scheduleTitle?: string
  scheduleDescription?: string
  giftsTitle?: string
  giftsDescription?: string
}

export interface CustomSitesListResponse {
  success: boolean
  status: number
  customSites: CustomSiteRecord[]
}

export interface CustomSiteResponse {
  success: boolean
  customSite: CustomSiteRecord
}

export interface CustomSiteMutationResponse {
  success: boolean
  status: number
  message: string
  customSite?: CustomSiteRecord
}

export type PublicCustomSiteAvailability = 'UNPUBLISHED'

export interface PublicCustomSiteMeta {
  success: boolean
  passwordProtected: boolean
  siteName: string
  customSite?: PublicCustomSiteRecord
}

export type PublicCustomSiteRecord = Omit<CustomSiteRecord, 'passcode'>

export interface PublicCustomSiteUnavailableResponse {
  success: false
  status: number
  availability: PublicCustomSiteAvailability
  message: string
}

export interface UnlockCustomSiteResponse {
  success: boolean
  status: number
  message: string
  accessToken?: string
}

export class PublicCustomSiteError extends Error {
  status: number
  availability?: PublicCustomSiteAvailability

  constructor(message: string, status: number, availability?: PublicCustomSiteAvailability) {
    super(message)
    this.name = 'PublicCustomSiteError'
    this.status = status
    this.availability = availability
  }
}
