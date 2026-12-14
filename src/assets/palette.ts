/** Tacubaya visual tokens. Keep the CSS theme in tailwind.css in sync. */
export const URBAN = '#28384B'
export const URBAN_SECONDARY = '#6B7F8F'
export const VEGETATION = '#4F8F73'
export const VEGETATION_SECONDARY = '#BFDCC4'
export const WATER = '#2C8ED6'
export const WATER_SECONDARY = '#A9D8F5'
export const EQUIPMENT = '#8A6BBE'
export const EQUIPMENT_SECONDARY = '#E3D9F6'
export const ALERT = '#E4573D'
export const ALERT_SECONDARY = '#F7C6B6'

/** Neutral palette */
export const WHITE = '#f6f6f6'
export const LIGHTER = '#f6f6f6'
export const LIGHT = EQUIPMENT_SECONDARY
export const GREY = URBAN_SECONDARY
export const DARK = URBAN
export const DARKER = '#172331'
export const DARKEST = '#000000'

/** Accent */
export const ACCENT = WATER_SECONDARY
export const NFI_GREEN = VEGETATION_SECONDARY

/** Delta / comparison signals */
export const DELTA_POSITIVE = NFI_GREEN
export const DELTA_NEGATIVE = ALERT
export const DELTA_NEUTRAL = LIGHTER

/** Gradient-ramp identity colours */
export const DEEP_BLUE = URBAN
export const AURORA = EQUIPMENT
export const EARTH = URBAN_SECONDARY
export const FOREST = VEGETATION
export const EMBER = ALERT
export const EMERALD = VEGETATION_SECONDARY
export const AMETHYST = EQUIPMENT
export const SUNSET = ALERT
export const SOLAR = WATER_SECONDARY
export const ICE = EQUIPMENT_SECONDARY

/**
 * Domain-specific extensions — not part of the core role palette but
 * sanctioned for specific semantic uses where no brand colour fits.
 */
/** Proxemic "personal" zone (Hall 1966) — caution. */
export const PROXEMIC_PERSONAL = ALERT_SECONDARY
/** Proxemic "intimate" zone (Hall 1966) — alert red. */
export const PROXEMIC_INTIMATE = ALERT
