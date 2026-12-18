---
description: Enforce Cover ID masking, role-blind UI/notifications, and 3-theme accessibility parity.
globs:
  - "src/components/**"
  - "src/services/notifications.ts"
---

# Stealth UI & Accessibility Parity Rules

## Cover ID Masking (`coverIdActive`)
- When `coverIdActive` is `true`, the screen must look indistinguishable from a loyal player's view to prevent shoulder-surfing.
- Gate all hidden-faction UI, covert cues, private marks/intel, specialist single-use buttons, and role-reveal triggers behind `!coverIdActive` (e.g., `const isHiddenView = secret?.faction === 'HIDDEN' && !coverIdActive`).
- Pass `coverIdActive` down to any child component that renders role-specific state or actions.

## Role-Blind UI & Notifications (`src/services/notifications.ts`)
- Local/web notifications (`getStealthPhaseNotification`, `getSmartDeadlineNudge`) must never reveal faction, role, covert chat, Danger Meter spikes, or early auto-advance.
- Avoid role-specific badges or colour-coded borders on shared/public views when Cover ID is active.

## 3-Theme Accessibility Parity
- Every component must remain legible and functional across all three `DisplayMode` settings (`data-display-mode` in `src/index.css`):
  1. **Game Theme** (`'theme'`)
  2. **Black on White** (`'light'`)
  3. **High Contrast Dark** (`'high_contrast'`)
- Use theme CSS custom properties and shared utility classes rather than hardcoded dark/light hex colours or low-contrast opacity combinations.
