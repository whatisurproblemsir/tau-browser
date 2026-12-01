# Tau security

Use **Security → Report a vulnerability** on this repository to report a bug privately. Include the Tau version, platform, and enough context to identify the component. Remove credentials, profile exports, and unrelated personal data.

Tau Windows releases use a signed update manifest. The trusted public key is in `src/main/update-public-key.pem`. Tau verifies the release channel, version, expiry, installer size, and SHA-512 before accepting an update. Keep the private signing key outside this repository.

Windows Defender SmartScreen evaluates Windows publisher and file reputation separately. The Tau update signature is independent of Windows Authenticode.

## Update-key rotation

For a planned rotation, use the current signing key to authorize a transition installer that embeds the new public key and points to a new feed. Keep the old feed serving only the transition until users migrate. Publish the new public key and the transition commit on the official site.

If the current key is lost or suspected compromised, stop posting updates to that feed. Announce the change through the website and public repository. Existing installations must install a freshly built version with the new trust root after verifying its fingerprint through an independent official channel.
