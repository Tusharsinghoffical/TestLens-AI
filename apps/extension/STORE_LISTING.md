# Chrome Web Store Listing — TestLens AI

## Title

TestLens AI — Meeting QA Companion

## Short Summary (132 chars max)

Capture QA screenshots, detect screen sharing, and control the TestLens AI desktop recorder directly from Meet, Zoom, and Teams.

## Detailed Description

TestLens AI helps QA engineers and product teams document bugs during live testing meetings without switching windows.

**Key Features:**

- **Floating Shadow-DOM Controls**: A lightweight, draggable control pill on Google Meet, Zoom, and Microsoft Teams tabs with a live desktop connection status dot.
- **Instant Screenshot & Region Capture**: Capture the active meeting tab or select a specific region to attach directly to your TestLens AI session.
- **Desktop Recorder Control**: Pause/resume recording and mute/unmute your microphone in the TestLens AI Desktop app via Native Messaging.
- **Screen-Share Detection**: Automatically notifies TestLens AI Desktop when `getDisplayMedia` screen sharing starts or stops.
- **Optional Developer Mode**: Opt-in capture of `console.error` messages and failed HTTP requests (`status >= 400`) with timestamps — stripped of all headers, cookies, and bodies.

## Permission Justifications

- **`activeTab`**: Captures a screenshot of the currently visible meeting tab only when the user clicks Shot or Region.
- **`scripting`**: Injects the page-world `getDisplayMedia` detector on supported meeting domains.
- **`storage`**: Stores the user's floating widget position and Developer Mode preference locally (`chrome.storage.local`).
- **`nativeMessaging`**: Communicates with the locally installed TestLens AI Desktop application (`com.testlens.desktop`) for pause/mute controls and screenshot handoff.
- **Host Permissions (`meet.google.com`, `*.zoom.us`, `teams.microsoft.com`)**: Strictly scopes the companion widget to supported meeting platforms. No broad `<all_urls>` access is requested.
