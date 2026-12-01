# Tau security

Use **Security → Report a vulnerability** on this repository to report a bug privately. Include the Tau version, platform, and enough context to identify the component. Remove credentials, profile exports, and unrelated personal data.

Tau Windows releases use a signed update manifest. The trusted public key is in `src/main/update-public-key.pem`. Tau verifies the release channel, version, expiry, installer size, and SHA-512 before accepting an update. Keep the private signing key outside this repository.

Windows Defender SmartScreen evaluates Windows publisher and file reputation separately. The Tau update signature is independent of Windows Authenticode.
