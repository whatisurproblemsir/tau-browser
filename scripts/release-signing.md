# Verifying a Tau Windows release

Use the [official Cosign installation guide](https://docs.sigstore.dev/cosign/system_config/installation/). Use an identity approved for public release signing. Sigstore records the signer identity and signing metadata in a public transparency log. Use a dedicated release identity or a trusted release workflow identity.

From the browser repository, run:

```powershell
.\scripts\sign-release.ps1 -Cosign 'C:\Tools\cosign.exe' -Identity '<approved release identity>' -Issuer '<HTTPS OIDC issuer>'
```

The script selects only the versioned installer in `release/` that matches `package.json`. It keeps the original intact and verifies the exact signer and issuer before creating a local `release/verified-<build>/` directory. Publish only its two files, the installer and its signature bundle. Keep the expected identity and issuer on the official download page. Users should obtain these independently of the signature bundle.

```powershell
cosign verify-blob .\Tau-Setup-0.51.exe --bundle .\Tau-Setup-0.51.exe.sigstore.json --certificate-identity '<published release identity>' --certificate-oidc-issuer '<published HTTPS issuer>'
```

Sigstore verification is separate from Windows Authenticode. This procedure does not change SmartScreen behavior or add verification to Tau's automatic updater.
