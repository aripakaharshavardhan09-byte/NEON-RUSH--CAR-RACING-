/**
 * Client re-export of shared vehicle & track catalogs so existing imports stay compatible.
 */
export { CAR_CATALOG, RACE_MODES, DEFAULT_CUSTOMIZATION, FINISH_TYPES, SPOILER_STYLES, WHEEL_STYLES, EXHAUST_STYLES, computeVehicleStats, sanitizeCustomization } from '../../../shared/vehicles.js';
export { TRACK_CATALOG, TRACK_IDS, getTrackDef, getTrackGeometry, getSpawnPositionForTrack, validateTrack } from '../../../shared/tracks.js';
