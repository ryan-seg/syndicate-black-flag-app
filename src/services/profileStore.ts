const LAST_PROFILE_NAME_KEY = 'alibi_profile_name_last';
const UID_PROFILE_PREFIX = 'alibi_profile_name_';

function cleanName(name?: string | null): string | null {
  if (!name || typeof name !== 'string') return null;
  const trimmed = name.trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Retrieve the player's saved profile display name linked to their UID
 * (falling back to the last saved profile name on this device).
 */
export function getSavedProfileName(uid?: string | null): string | null {
  try {
    if (uid) {
      const byUid = cleanName(localStorage.getItem(`${UID_PROFILE_PREFIX}${uid}`));
      if (byUid) return byUid;
    }
    return cleanName(localStorage.getItem(LAST_PROFILE_NAME_KEY));
  } catch {
    return null;
  }
}

/**
 * Persist the player's display name linked to their UID locally.
 */
export function saveLocalProfileName(name: string, uid?: string | null): string | null {
  const cleaned = cleanName(name);
  if (!cleaned) return null;
  try {
    if (uid) {
      localStorage.setItem(`${UID_PROFILE_PREFIX}${uid}`, cleaned);
    }
    localStorage.setItem(LAST_PROFILE_NAME_KEY, cleaned);
  } catch {
    // ignore storage errors
  }
  return cleaned;
}
