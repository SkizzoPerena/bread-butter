export type SupplierTag =
  | 'catering'
  | 'food-carts'
  | 'food-stations'
  | 'lechon'
  | 'ice-cream-gelato'
  | 'mobile-bar'
  | 'coffee-bar'
  | 'wines-spirits'
  | 'cake'
  | 'crew-meals'
  | 'photography'
  | 'editorial-photography'
  | 'videography'
  | 'content-creator'
  | 'animated-international-shoot'
  | 'choir'
  | 'strings'
  | 'ceremony-band'
  | 'reception-band'
  | 'dj-percussion'
  | 'mc-host'
  | 'chinese-host'
  | 'dance-instructor'
  | 'games-activities'
  | 'event-styling'
  | 'backdrop'
  | 'florist'
  | 'sounds-lights'
  | 'led-wall'
  | 'trussing'
  | 'bridal-couture'
  | 'entourage-couture'
  | 'flower-girl-couture'
  | 'grooms-tailor'
  | 'entourage-tailor'
  | 'fashion-stylist'
  | 'prenup-clothing'
  | 'prep-clothing'
  | 'ties'
  | 'shoes'
  | 'bridal-hmu'
  | 'entourage-hmu'
  | 'grooming'
  | 'prenup-hmu'
  | 'invitations-print'
  | 'save-the-date'
  | 'calligraphy-design'
  | 'embroidery-specialty'
  | 'wedding-essentials'
  | 'wedding-ring'
  | 'proposal-box'
  | 'gifts-favors'
  | 'photo-station'
  | 'live-painting'
  | 'registry'
  | 'venue'
  | 'accommodation'
  | 'transportation'
  | 'coordinator'
  | 'officiant'

export const SUPPLIER_TAG_LABELS: Record<SupplierTag, string> = {
  'catering': 'Catering',
  'food-carts': 'Food Carts',
  'food-stations': 'Food Stations',
  'lechon': 'Lechon & Alternatives',
  'ice-cream-gelato': 'Ice Cream & Gelato',
  'mobile-bar': 'Bar Service & Cocktails',
  'coffee-bar': 'Coffee & Beverage Bar',
  'wines-spirits': 'Wines & Spirits',
  'cake': 'Custom Cakes & Bakers',
  'crew-meals': 'Crew Meals',
  'photography': 'Photography',
  'editorial-photography': 'Editorial & Documentary Photo',
  'videography': 'Videography',
  'content-creator': 'Content Creator',
  'animated-international-shoot': 'Animation & International Shoots',
  'choir': 'Choir',
  'strings': 'String Ensemble',
  'ceremony-band': 'Ceremony Band',
  'reception-band': 'Reception & After-Party Band',
  'dj-percussion': 'DJ & Percussion',
  'mc-host': 'MC & Host',
  'chinese-host': 'Chinese-Speaking Host',
  'dance-instructor': 'Dance Instructor',
  'games-activities': 'Games & Activities',
  'event-styling': 'Event Styling',
  'backdrop': 'Backdrop & Set Design',
  'florist': 'Florist & Bouquets',
  'sounds-lights': 'Sounds & Lights',
  'led-wall': 'LED Wall & Projector',
  'trussing': 'Trussing & Rigging',
  'bridal-couture': 'Bridal Couture',
  'entourage-couture': 'Entourage Couture',
  'flower-girl-couture': 'Flower Girl Couture',
  'grooms-tailor': "Groom's Tailor",
  'entourage-tailor': 'Entourage Tailoring',
  'fashion-stylist': 'Fashion Stylist & Dress Rentals',
  'prenup-clothing': 'Prenuptial Clothing',
  'prep-clothing': 'Preparation Clothing',
  'ties': 'Ties & Accessories',
  'shoes': 'Made-to-Order Shoes',
  'bridal-hmu': 'Bridal Hair & Make-up',
  'entourage-hmu': 'Entourage Hair & Make-up',
  'grooming': 'Grooming',
  'prenup-hmu': 'Prenuptial Hair & Make-up',
  'invitations-print': 'Invitations & Print',
  'save-the-date': 'Save The Date',
  'calligraphy-design': 'Graphic Design & Calligraphy',
  'embroidery-specialty': 'Embroidery & Specialty Prints',
  'wedding-essentials': 'Wedding Essentials',
  'wedding-ring': 'Wedding Rings & Jewelry',
  'proposal-box': 'Entourage Proposal Box',
  'gifts-favors': 'Gift Boxes & Favors',
  'photo-station': 'Onsite Photo Station',
  'live-painting': 'Live Painting & Artists',
  'registry': 'Bridal & Gift Registry',
  'venue': 'Venue',
  'accommodation': 'Accommodation',
  'transportation': 'Transportation',
  'coordinator': 'Coordinator',
  'officiant': 'Officiant',
}

/**
 * Canonical tags automatically assigned based on each directory subcategory title.
 */
export const SUBCATEGORY_DEFAULT_TAGS: Record<string, SupplierTag[]> = {
  'catering companies': ['catering'],
  'food carts': ['food-carts', 'food-stations'],
  'food stations': ['food-stations'],
  'lechon & alternatives': ['lechon', 'food-stations'],
  'ice cream & gelato station': ['ice-cream-gelato', 'food-stations'],
  'bar service & cocktails': ['mobile-bar'],
  'coffee bar': ['coffee-bar', 'food-stations'],
  'wines & spirits': ['wines-spirits'],
  'bakers & custom cakes': ['cake'],
  'crew meals': ['crew-meals'],

  'photographers': ['photography'],
  'editorial & documentary style photography': ['editorial-photography', 'photography'],
  'videographers': ['videography'],
  'animated designs & international shoots': ['animated-international-shoot'],

  'choirs': ['choir'],
  'string ensembles': ['strings'],
  'bands (ceremony & reception)': ['ceremony-band', 'reception-band'],
  'bands (reception & after-party)': ['reception-band'],
  'djs & percussion': ['dj-percussion'],
  'mcs & hosts': ['mc-host'],
  'chinese speaking hosts': ['chinese-host', 'mc-host'],
  'dance instructors': ['dance-instructor'],
  'activities, arcade & lawn games': ['games-activities'],

  'event stylists': ['event-styling', 'backdrop', 'florist'],
  'artistic florists': ['florist', 'event-styling'],
  'sounds, lights & led wall': ['sounds-lights', 'led-wall', 'trussing'],

  'bridal couture (ready to wear)': ['bridal-couture', 'prenup-clothing'],
  'bridal couture (made to order)': ['bridal-couture', 'prenup-clothing'],
  'entourage couture (made to order & rtw)': ['entourage-couture'],
  'flower girl couture & rtw': ['flower-girl-couture', 'entourage-couture'],
  'groom’s tailor (traditional, contemporary & suits)': ['grooms-tailor', 'prenup-clothing'],
  "groom's tailor (traditional, contemporary & suits)": ['grooms-tailor', 'prenup-clothing'],
  'entourage tailoring (barong & suits)': ['entourage-tailor'],
  'fashion stylists & dress rentals': ['fashion-stylist', 'prenup-clothing', 'entourage-couture'],
  'made to order shoes': ['shoes'],

  'bridal hair and make-up': ['bridal-hmu', 'prenup-hmu'],
  'grooming of groom': ['grooming'],
  'entourage hmu': ['entourage-hmu'],

  'printers & invitation makers': ['invitations-print', 'save-the-date'],
  'graphic artists & calligraphers': ['calligraphy-design', 'save-the-date', 'invitations-print'],
  'embroidery & specialty prints': ['embroidery-specialty', 'gifts-favors'],

  'wedding essentials & accessories': ['wedding-essentials'],
  'curated gift boxes & favors': ['gifts-favors', 'proposal-box'],
  'personalized favors & interactive booths': ['photo-station', 'gifts-favors'],
  'live painting & artists': ['live-painting'],
  'bridal & gift registry': ['registry'],
}

/**
 * Additional capability tags for multi-discipline suppliers that serve more than one requirement.
 */
export const MULTI_ROLE_SUPPLIER_TAGS: Record<string, SupplierTag[]> = {
  'bizu catering studio': ['catering', 'cake', 'food-stations'],
  'nice print photography': ['photography', 'videography', 'photo-station', 'content-creator'],
  'toto villaruel photography': ['photography', 'editorial-photography'],
  'pat dy photography': ['photography', 'editorial-photography'],
  'nq by metrophoto': ['photography', 'editorial-photography'],
  'always in motion': ['animated-international-shoot', 'led-wall'],
  'justbees digital': ['animated-international-shoot', 'save-the-date', 'calligraphy-design'],
  'paul jatayna': ['florist', 'event-styling', 'backdrop'],
  'dave sandoval': ['event-styling', 'backdrop', 'florist'],
  'gideon hermosa': ['event-styling', 'backdrop', 'florist'],
  'teddy manuel': ['event-styling', 'backdrop', 'florist'],
  'michael ruiz': ['event-styling', 'backdrop', 'florist'],
  'robert blancaflor': ['event-styling', 'backdrop', 'florist'],
  'spruce floral design': ['event-styling', 'florist', 'backdrop'],
  'jacq’s floral': ['florist', 'event-styling'],
  'il fiore': ['florist', 'event-styling'],
  'francis libiran': ['bridal-couture', 'grooms-tailor', 'entourage-couture'],
  'patricia santos': ['bridal-couture', 'entourage-couture'],
  'vania romoff': ['bridal-couture', 'entourage-couture'],
  'joey samson': ['grooms-tailor', 'bridal-couture', 'entourage-tailor'],
  'chynna mamawal': ['bridal-couture', 'grooms-tailor', 'entourage-couture', 'entourage-tailor'],
  'jaggy glarino': ['grooms-tailor', 'entourage-tailor', 'bridal-couture'],
  'beat box': ['sounds-lights', 'led-wall', 'trussing'],
  'crossmix': ['sounds-lights', 'led-wall', 'trussing'],
  'forsc inc.': ['sounds-lights', 'led-wall', 'trussing'],
  'high impact': ['sounds-lights', 'led-wall', 'trussing'],
  'sound level': ['sounds-lights', 'led-wall', 'trussing'],
  'metrotech': ['sounds-lights', 'led-wall', 'trussing'],
}

export function resolveSupplierTags(
  supplierName: string,
  subCategory?: string,
  explicitTags?: SupplierTag[]
): SupplierTag[] {
  const tags = new Set<SupplierTag>()

  if (explicitTags?.length) {
    for (const tag of explicitTags) tags.add(tag)
  }

  const subKey = (subCategory || '').trim().toLowerCase()
  if (subKey && SUBCATEGORY_DEFAULT_TAGS[subKey]) {
    for (const tag of SUBCATEGORY_DEFAULT_TAGS[subKey]) tags.add(tag)
  }

  const nameKey = supplierName.trim().toLowerCase()
  if (nameKey && MULTI_ROLE_SUPPLIER_TAGS[nameKey]) {
    for (const tag of MULTI_ROLE_SUPPLIER_TAGS[nameKey]) tags.add(tag)
  }

  return Array.from(tags)
}

export interface RequirementTagQuery {
  primary: SupplierTag[]
  secondary: SupplierTag[]
}

const EXACT_REQUIREMENT_TAGS: Record<string, RequirementTagQuery> = {
  // Prenuptial Shoot
  'prenuptial shoot::venue': { primary: ['venue'], secondary: [] },
  'prenuptial shoot::photographer': { primary: ['photography', 'editorial-photography'], secondary: [] },
  'prenuptial shoot::videographer': { primary: ['videography'], secondary: ['content-creator'] },
  'prenuptial shoot::hair and make-up': { primary: ['prenup-hmu', 'bridal-hmu'], secondary: ['grooming'] },
  'prenuptial shoot::stylist': { primary: ['fashion-stylist'], secondary: ['event-styling'] },
  'prenuptial shoot::clothing': { primary: ['prenup-clothing', 'fashion-stylist'], secondary: ['bridal-couture', 'grooms-tailor'] },

  // Preparation
  'preparation::accommodation': { primary: ['accommodation'], secondary: [] },
  'preparation::bridal hair and make-up': { primary: ['bridal-hmu'], secondary: [] },
  'preparation::entourage hair and make-up': { primary: ['entourage-hmu'], secondary: ['bridal-hmu'] },
  'preparation::grooming': { primary: ['grooming'], secondary: [] },
  'preparation::coordinator': { primary: ['coordinator'], secondary: [] },
  'preparation::bridal couture': { primary: ['bridal-couture'], secondary: ['fashion-stylist'] },
  'preparation::main photographer': { primary: ['photography', 'editorial-photography'], secondary: [] },
  'preparation::film photographer': { primary: ['editorial-photography', 'photography'], secondary: [] },
  'preparation::main videographer': { primary: ['videography'], secondary: [] },
  'preparation::content creator': { primary: ['content-creator'], secondary: ['videography', 'photography'] },
  'preparation::crew meals': { primary: ['crew-meals'], secondary: ['catering'] },
  'preparation::guest shuttle': { primary: ['transportation'], secondary: [] },
  'preparation::entourage shuttle': { primary: ['transportation'], secondary: [] },
  'preparation::bridal car': { primary: ['transportation'], secondary: [] },
  'preparation::bridal car bouquet': { primary: ['florist'], secondary: ['event-styling'] },
  "preparation::groom's car": { primary: ['transportation'], secondary: [] },

  // Ceremony
  'ceremony::ceremony venue': { primary: ['venue'], secondary: [] },
  'ceremony::event stylist': { primary: ['event-styling'], secondary: ['florist', 'backdrop'] },
  'ceremony::backdrop': { primary: ['backdrop', 'event-styling'], secondary: ['florist'] },
  'ceremony::sounds and lights': { primary: ['sounds-lights'], secondary: [] },
  'ceremony::musician': { primary: ['choir', 'strings', 'ceremony-band'], secondary: [] },
  'ceremony::officiant': { primary: ['officiant'], secondary: [] },
  "ceremony::officiant's accommodation": { primary: ['accommodation'], secondary: [] },
  "ceremony::officiant's transportation": { primary: ['transportation'], secondary: [] },

  // Cocktail
  'cocktail::cocktail venue': { primary: ['venue'], secondary: [] },
  'cocktail::event stylist': { primary: ['event-styling'], secondary: ['florist'] },
  'cocktail::sounds and lights': { primary: ['sounds-lights'], secondary: [] },
  'cocktail::mobile bar': { primary: ['mobile-bar'], secondary: ['wines-spirits'] },
  'cocktail::food stations': { primary: ['food-stations'], secondary: ['food-carts', 'lechon', 'ice-cream-gelato'] },
  'cocktail::beverage stations': { primary: ['coffee-bar'], secondary: ['mobile-bar'] },
  'cocktail::entertainment': { primary: ['strings', 'ceremony-band', 'reception-band', 'games-activities', 'live-painting', 'photo-station'], secondary: [] },

  // Reception
  'reception::reception venue': { primary: ['venue'], secondary: [] },
  'reception::trussing supplier': { primary: ['trussing'], secondary: ['sounds-lights'] },
  'reception::event stylist': { primary: ['event-styling'], secondary: ['florist', 'backdrop'] },
  'reception::sounds and lights': { primary: ['sounds-lights'], secondary: ['trussing'] },
  'reception::led wall/projector': { primary: ['led-wall'], secondary: ['sounds-lights'] },
  'reception::caterer': { primary: ['catering'], secondary: [] },
  'reception::led animation team': { primary: ['animated-international-shoot'], secondary: ['led-wall'] },
  'reception::mobile bar': { primary: ['mobile-bar'], secondary: ['wines-spirits'] },
  'reception::onsite photo station': { primary: ['photo-station'], secondary: ['photography'] },
  'reception::entertainment': { primary: ['reception-band', 'dj-percussion', 'games-activities', 'live-painting', 'photo-station'], secondary: ['strings'] },
  'reception::cake': { primary: ['cake'], secondary: [] },
  'reception::mc': { primary: ['mc-host', 'chinese-host'], secondary: [] },

  // After Party
  'after party::entertainment': { primary: ['dj-percussion', 'reception-band', 'games-activities'], secondary: [] },
  'after party::food stations': { primary: ['food-stations', 'food-carts'], secondary: ['ice-cream-gelato', 'lechon'] },
  'after party::beverage stations': { primary: ['mobile-bar', 'coffee-bar'], secondary: ['wines-spirits'] },
  'after party::photographer': { primary: ['photography', 'editorial-photography'], secondary: ['photo-station'] },
  'after party::dance instructor': { primary: ['dance-instructor'], secondary: [] },

  // Uncategorized
  'uncategorized::alcohol': { primary: ['wines-spirits'], secondary: ['mobile-bar'] },
  "uncategorized::bride's preparation clothing": { primary: ['prep-clothing', 'bridal-couture'], secondary: ['fashion-stylist'] },
  'uncategorized::entourage proposal box': { primary: ['proposal-box', 'gifts-favors'], secondary: [] },
  'uncategorized::female entourage formalwear': { primary: ['entourage-couture'], secondary: ['fashion-stylist', 'bridal-couture'] },
  'uncategorized::female entourage preparation clothing': { primary: ['prep-clothing', 'entourage-couture'], secondary: ['fashion-stylist'] },
  'uncategorized::guest accommodation': { primary: ['accommodation'], secondary: [] },
  'uncategorized::guest transportation': { primary: ['transportation'], secondary: [] },
  "uncategorized::groom's tailor": { primary: ['grooms-tailor'], secondary: ['entourage-tailor'] },
  'uncategorized::male entourage tailor': { primary: ['entourage-tailor'], secondary: ['grooms-tailor'] },
  'uncategorized::male entourage ties': { primary: ['ties', 'entourage-tailor'], secondary: ['grooms-tailor', 'wedding-essentials'] },
  'uncategorized::pre-cana seminar': { primary: ['officiant'], secondary: [] },
  'uncategorized::save the date': { primary: ['save-the-date', 'invitations-print', 'calligraphy-design'], secondary: [] },
  "uncategorized::team groom's tailor": { primary: ['entourage-tailor'], secondary: ['grooms-tailor'] },
  "uncategorized::team bride's couture": { primary: ['entourage-couture'], secondary: ['bridal-couture', 'fashion-stylist'] },
  'uncategorized::wedding ring': { primary: ['wedding-ring', 'wedding-essentials'], secondary: [] },
}

const CATEGORY_FALLBACK_TAGS: Record<string, SupplierTag[]> = {
  'prenuptial shoot': ['photography', 'editorial-photography', 'videography', 'prenup-hmu', 'bridal-hmu', 'fashion-stylist', 'prenup-clothing'],
  'preparation': ['bridal-hmu', 'entourage-hmu', 'grooming', 'bridal-couture', 'photography', 'editorial-photography', 'videography', 'content-creator', 'crew-meals', 'florist'],
  'ceremony': ['choir', 'strings', 'ceremony-band', 'event-styling', 'backdrop', 'florist', 'sounds-lights', 'photography', 'videography', 'mc-host'],
  'cocktail': ['food-stations', 'food-carts', 'mobile-bar', 'coffee-bar', 'strings', 'games-activities', 'photo-station', 'live-painting', 'event-styling'],
  'reception': ['catering', 'cake', 'mobile-bar', 'food-stations', 'lechon', 'ice-cream-gelato', 'event-styling', 'backdrop', 'florist', 'sounds-lights', 'led-wall', 'trussing', 'animated-international-shoot', 'reception-band', 'dj-percussion', 'mc-host', 'chinese-host', 'photo-station', 'gifts-favors'],
  'after party': ['dj-percussion', 'reception-band', 'games-activities', 'dance-instructor', 'food-carts', 'food-stations', 'mobile-bar', 'coffee-bar', 'sounds-lights', 'photography'],
}

export function getRequirementTargetTags(
  supplierType: string,
  supplierTitle?: string
): RequirementTagQuery {
  const typeLower = (supplierType || '').trim().toLowerCase()
  const titleLower = (supplierTitle || '').trim().toLowerCase()

  if (titleLower) {
    const exactKey = `${typeLower}::${titleLower}`
    if (EXACT_REQUIREMENT_TAGS[exactKey]) {
      return EXACT_REQUIREMENT_TAGS[exactKey]
    }

    // Crisp keyword mapping for custom requirement titles
    if (titleLower.includes('crew meal')) return { primary: ['crew-meals'], secondary: ['catering'] }
    if (titleLower.includes('cater')) return { primary: ['catering'], secondary: [] }
    if (titleLower.includes('cake')) return { primary: ['cake'], secondary: [] }
    if (titleLower.includes('lechon')) return { primary: ['lechon'], secondary: ['food-stations'] }
    if (titleLower.includes('ice cream') || titleLower.includes('gelato')) return { primary: ['ice-cream-gelato'], secondary: ['food-stations'] }
    if (titleLower.includes('food cart')) return { primary: ['food-carts'], secondary: ['food-stations'] }
    if (titleLower.includes('food station') || titleLower.includes('snack')) return { primary: ['food-stations'], secondary: ['food-carts', 'lechon', 'ice-cream-gelato'] }
    if (titleLower.includes('coffee')) return { primary: ['coffee-bar'], secondary: ['mobile-bar'] }
    if (titleLower.includes('alcohol') || titleLower.includes('wine') || titleLower.includes('spirit')) return { primary: ['wines-spirits'], secondary: ['mobile-bar'] }
    if (titleLower.includes('mobile bar') || titleLower.includes('cocktail') || titleLower.includes('beverage')) return { primary: ['mobile-bar', 'coffee-bar'], secondary: ['wines-spirits'] }

    if (titleLower.includes('photo station') || titleLower.includes('photobooth') || titleLower.includes('photo booth')) return { primary: ['photo-station'], secondary: ['photography'] }
    if (titleLower.includes('content creator')) return { primary: ['content-creator'], secondary: ['videography', 'photography'] }
    if (titleLower.includes('film photo')) return { primary: ['editorial-photography', 'photography'], secondary: [] }
    if (titleLower.includes('photo')) return { primary: ['photography', 'editorial-photography'], secondary: [] }
    if (titleLower.includes('video')) return { primary: ['videography'], secondary: [] }
    if (titleLower.includes('animation')) return { primary: ['animated-international-shoot'], secondary: ['led-wall'] }

    if (titleLower.includes('entourage') && (titleLower.includes('hair') || titleLower.includes('make') || titleLower.includes('hmu'))) return { primary: ['entourage-hmu'], secondary: ['bridal-hmu'] }
    if (titleLower.includes('grooming')) return { primary: ['grooming'], secondary: [] }
    if (titleLower.includes('hair') || titleLower.includes('make') || titleLower.includes('hmu')) return { primary: ['bridal-hmu'], secondary: ['entourage-hmu'] }

    if (titleLower.includes('groom') && (titleLower.includes('tailor') || titleLower.includes('suit') || titleLower.includes('barong'))) return { primary: ['grooms-tailor', 'entourage-tailor'], secondary: [] }
    if (titleLower.includes('male entourage') || titleLower.includes('tailor') || titleLower.includes('barong')) return { primary: ['entourage-tailor'], secondary: ['grooms-tailor'] }
    if (titleLower.includes('flower girl')) return { primary: ['flower-girl-couture'], secondary: ['entourage-couture'] }
    if (titleLower.includes('entourage') && (titleLower.includes('couture') || titleLower.includes('formal') || titleLower.includes('gown'))) return { primary: ['entourage-couture'], secondary: ['bridal-couture', 'fashion-stylist'] }
    if (titleLower.includes('bridal') && (titleLower.includes('couture') || titleLower.includes('gown') || titleLower.includes('dress'))) return { primary: ['bridal-couture'], secondary: ['fashion-stylist'] }
    if (titleLower.includes('shoe')) return { primary: ['shoes'], secondary: [] }
    if (titleLower.includes('tie')) return { primary: ['ties', 'entourage-tailor'], secondary: ['wedding-essentials'] }
    if (titleLower.includes('clothing')) return { primary: ['fashion-stylist', 'prenup-clothing', 'prep-clothing'], secondary: ['bridal-couture', 'entourage-couture'] }

    if (titleLower.includes('truss')) return { primary: ['trussing'], secondary: ['sounds-lights'] }
    if (titleLower.includes('led') || titleLower.includes('projector')) return { primary: ['led-wall'], secondary: ['sounds-lights'] }
    if (titleLower.includes('sound') || titleLower.includes('light')) return { primary: ['sounds-lights'], secondary: ['trussing', 'led-wall'] }
    if (titleLower.includes('bouquet') || titleLower.includes('florist') || titleLower.includes('flower')) return { primary: ['florist'], secondary: ['event-styling'] }
    if (titleLower.includes('backdrop') || titleLower.includes('decor')) return { primary: ['backdrop', 'event-styling'], secondary: ['florist'] }
    if (titleLower.includes('event stylist')) return { primary: ['event-styling'], secondary: ['florist', 'backdrop'] }
    if (titleLower.includes('stylist')) return { primary: typeLower === 'prenuptial shoot' ? ['fashion-stylist'] : ['event-styling'], secondary: [] }

    if (titleLower.includes('choir')) return { primary: ['choir'], secondary: [] }
    if (titleLower.includes('string')) return { primary: ['strings'], secondary: [] }
    if (titleLower.includes('dj')) return { primary: ['dj-percussion'], secondary: [] }
    if (titleLower.includes('band') || titleLower.includes('musician')) return { primary: ['choir', 'strings', 'ceremony-band', 'reception-band'], secondary: [] }
    if (titleLower.includes('mc') || titleLower.includes('host') || titleLower.includes('emcee')) return { primary: ['mc-host', 'chinese-host'], secondary: [] }
    if (titleLower.includes('dance')) return { primary: ['dance-instructor'], secondary: [] }
    if (titleLower.includes('entertainment')) return { primary: ['reception-band', 'dj-percussion', 'games-activities', 'live-painting', 'photo-station'], secondary: [] }

    if (titleLower.includes('save the date') || titleLower.includes('invitation') || titleLower.includes('print') || titleLower.includes('calligraph')) return { primary: ['invitations-print', 'save-the-date', 'calligraphy-design'], secondary: [] }
    if (titleLower.includes('proposal box')) return { primary: ['proposal-box', 'gifts-favors'], secondary: [] }
    if (titleLower.includes('ring')) return { primary: ['wedding-ring', 'wedding-essentials'], secondary: [] }
    if (titleLower.includes('favor') || titleLower.includes('gift')) return { primary: ['gifts-favors', 'embroidery-specialty'], secondary: [] }
    if (titleLower.includes('registry')) return { primary: ['registry'], secondary: [] }
    if (titleLower.includes('paint')) return { primary: ['live-painting'], secondary: [] }

    if (titleLower.includes('venue')) return { primary: ['venue'], secondary: [] }
    if (titleLower.includes('accommodation') || titleLower.includes('hotel')) return { primary: ['accommodation'], secondary: [] }
    if (titleLower.includes('shuttle') || titleLower.includes('car') || titleLower.includes('transport')) return { primary: ['transportation'], secondary: [] }
    if (titleLower.includes('coordinator')) return { primary: ['coordinator'], secondary: [] }
    if (titleLower.includes('officiant') || titleLower.includes('pre-cana')) return { primary: ['officiant'], secondary: [] }
  }

  return {
    primary: CATEGORY_FALLBACK_TAGS[typeLower] ?? [],
    secondary: [],
  }
}
