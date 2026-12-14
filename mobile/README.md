# Shoko Mobile (iOS & Android — React Native / Expo)

Mobile companion app for **Shoko**, synchronizing your **Paper Library**, **PDFs & Reading Notes**, and **Research Projects** two-way with Shoko Desktop over **WebDAV** (Koofr, Nextcloud, InfiniCLOUD, or any standard WebDAV server).

## Quick Start

```bash
cd mobile
npm install
npx expo start
```

- Scan the QR code with **Expo Go** on iOS or Android, or press `i` (iOS Simulator) / `a` (Android Emulator).

## How Sync Works

1. On **Shoko Desktop**, open **Settings → Shoko Workspace Sync (WebDAV)**, enter your WebDAV folder URL (e.g., `https://app.koofr.net/dav/Koofr/shoko/`), credentials, and click **Sync Workspace Now**.
2. On **Shoko Mobile**, open the **Sync** tab, enter the same WebDAV URL and credentials (stored in iOS Keychain / Android Keystore via `expo-secure-store`), and tap **Sync Workspace Now**.
3. Metadata (`projects/**`, `library/index.yaml`, `library/annotations/*.yaml`) syncs immediately using a 3-way manifest (`shoko-manifest.json`) with smart conflict merging for papers, highlights, quick notes, and deadlines.
4. PDFs are downloaded **on demand** when you tap a paper and cached locally for offline reading.
