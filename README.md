# Tau Browser

Tau is an Electron-based browser. See the [official website](https://tau-browser.vercel.app/) for release information and downloads.

## Build and test

```sh
npm ci
npm test
npm run start
```

Build the Windows installer on Windows with `npm run dist`. Build macOS disk images on macOS with `npm run dist:mac`. A separate Apple Developer ID is required for the supported macOS auto-update path.

## Release verification

Run `node scripts/sign-update.cjs` after the Windows build with `TAU_UPDATE_PRIVATE_KEY_FILE` pointing to the protected private signing key outside the source tree. The script signs the installer metadata for both update channels and verifies each signature against the embedded public key. Publish the verified metadata alongside the final installer. The first signed-update-capable Windows release is installed manually.

The released source is tagged by version. See [SECURITY.md](SECURITY.md) for private vulnerability reports.
