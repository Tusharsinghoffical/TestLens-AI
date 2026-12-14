# Privacy Policy — TestLens AI Chrome Extension

**Effective Date:** December 14, 2026

## Data Collection & Scope

The TestLens AI Chrome Extension operates **only** on `https://meet.google.com/*`, `https://*.zoom.us/*`, and `https://teams.microsoft.com/*`. It never runs on other websites and never collects browsing history.

### What the Extension Processes

1. **User-Initiated Screenshots**: Tab or region screenshots are captured only when you explicitly click **Shot** or **Region**, and are sent directly to your local TestLens AI Desktop application over Chrome Native Messaging.
2. **Screen-Share State**: Detects when `getDisplayMedia` starts or ends in the meeting tab so the desktop widget can display `"Sharing detected"`.
3. **Local Preferences**: Widget screen coordinates and Developer Mode opt-in state are stored locally in `chrome.storage.local`.
4. **Optional Developer Mode (Off by Default)**: When explicitly enabled after reviewing the privacy explainer in Options, the extension captures `console.error` messages, URL pathnames (with query strings stripped), HTTP status codes `>= 400`, and timestamps. Cookies, authorization headers, and request/response bodies are **never** collected or transmitted.

## Data Sharing

The extension communicates exclusively with your locally installed TestLens AI Desktop app (`com.testlens.desktop`). It does not transmit data to third-party analytics or ad networks.
