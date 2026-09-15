# Design System: Google Flagship (Material Design 3)

Shadow follows Google's **Material Design 3 (Material You)** desktop and companion application aesthetic, drawing inspiration from Google Pixel System UI, Google Gemini, Google Chrome, and Google Workspace (Meet Companion & Recorder).

---

## 1. Aesthetic Foundations

- **No AI-Wrapper Slop**: Purged of generic AI clichés—no cosmic purple/violet gradients, no cyberpunk drafting grids, no harsh 0px brutalist wireframes, no mystery-meat sparkle wands, and no robotic prompt copy.
- **First-Party Desktop Utility**: The interface reads as an official, dignified, high-polish Google utility: crisp typography, soft frosted-glass elevation, organic rounded geometry, and calm neutral surfaces.
- **Glassmorphic Tonal Surfaces**: Built on native Chromium `-webkit-backdrop-filter: blur(28px) saturate(190%)` over Google's dark surface palette.

---

## 2. Color System (Material 3 Dark Theme)

| Token | Value | Role |
| :--- | :--- | :--- |
| `--md-canvas` | `#131314` | Deep background baseline |
| `--md-surface` | `rgba(30, 31, 32, 0.88)` | Floating panel surface with frosted glass blur |
| `--md-surface-modal` | `#1e1f20` | Modal dialog surface |
| `--md-surface-container` | `#242527` | Cards, composer bar, chips |
| `--md-surface-container-high` | `#2c2d30` | Active areas, secondary containers |
| `--md-surface-container-highest` | `#353639` | Hover states, keycap badges |
| `--md-on-surface` | `#e3e3e3` | High-emphasis text (87% white) |
| `--md-on-surface-variant` | `#c4c7c5` | Medium-emphasis hints, subtitles, secondary labels |
| `--md-outline` | `rgba(255, 255, 255, 0.12)` | Component borders |
| `--md-primary` | `#a8c7fa` | Google Blue 200 (primary focus, active highlights) |
| `--md-primary-container` | `#0842a0` | Primary container fill (Assist chip, active segments) |
| `--md-on-primary-container` | `#d3e3fd` | Text on primary container |
| `--md-state-success` | `#81c995` | Google Green (Ready, connected) |
| `--md-state-warning` | `#fdd663` | Google Yellow (Working, cooldown) |
| `--md-state-error` | `#f28b82` | Google Red (Error, panic, mic off) |

---

## 3. Typography Hierarchy

- **UI & Prose Font Stack**:
  ```css
  --font-sans: 'Google Sans', 'Google Sans Text', Roboto, -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  ```
  Applied across the entire interface (headers, action chips, transcript prose, settings, onboarding).

- **Code & Technical Font Stack**:
  ```css
  --font-mono: 'Roboto Mono', 'SF Mono', 'JetBrains Mono', ui-monospace, Menlo, monospace;
  ```
  Strictly scoped to `<pre><code>` blocks, inline `<code>`, and `<span class="keycap">` shortcut badges.

---

## 4. Component Patterns

- **Action Chips**:
  - Full-pill geometry (`border-radius: 9999px`, height: 32px).
  - Outlined style for secondary actions (`Suggest reply`, `Follow-up`, `Recap`).
  - Filled tonal style for the primary action (`Assist`).
- **Composer / Prompt Bar**:
  - Styled after Google Search / Gemini prompt bar (`border-radius: 16px`, background `#242527`).
  - Send button: Circular action button with upward Material arrow (`icon('arrow-up')`).
  - Focus state: Smooth 1px Google Blue border & focus ring.
- **Toolbar Rail**:
  - Pill-shaped container (`border-radius: 9999px`, background `#1a1b1c`).
  - Material circular icon buttons with subtle hover feedback.
  - Live status indicator: Tonal pill with smooth pulsing status dot.
- **Dialogs (Settings & Onboarding)**:
  - Generous `border-radius: 28px` with deep M3 elevation shadows.
  - M3 Segmented Buttons with Google Blue active selection.
  - M3 Navigation Tab pills.
  - Onboarding wizard with smooth pill progress stepper dots.
