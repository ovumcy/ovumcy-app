### Security

- **Verifiable Android release artifacts.** A tag's release APK and AAB are built in the pinned image and attested through Sigstore (SLSA build provenance, an SBOM attestation, cosign bundles, all in the public Rekor log). `scripts/verify-android-release.sh` and `docs/security/INDEPENDENT_VERIFICATION_GUIDE.md` let anyone check the attestations and rebuild the release from source.
