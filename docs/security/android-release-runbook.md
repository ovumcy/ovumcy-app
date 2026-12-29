# Android release runbook

The maintainer's procedure for cutting an Android release: signed tag → release workflow →
Play upload signed with the upload key. What a third party can check afterwards is in
[INDEPENDENT_VERIFICATION_GUIDE.md](INDEPENDENT_VERIFICATION_GUIDE.md); the claims and their
status are in [SUPPLY_CHAIN_SECURITY_REPORT.md](SUPPLY_CHAIN_SECURITY_REPORT.md).

Private keys (tag-signing key, upload keystore) stay on the maintainer's machine and its offline
backup. They are never committed, never stored in a CI secret, never pasted into a terminal
argument (passwords are typed at the tool's prompt), and the keystore lives outside every checkout.

## Repository guards

- **`release` environment.** The `attest` job of `.github/workflows/release-artifacts.yml` (the
  only job with `id-token: write`) runs in it. It needs the maintainer's approval and deploys only
  from tags matching `v*`.
- **Tag rulesets on `refs/tags/v*`.** Only repository admins can create a `v*` tag; nobody can move
  or delete one. A wrong tag is never fixed in place: the next release takes a new version number.

## 1. Tag-signing key (once)

SSH signing is the simpler option; GPG works the same way for `git tag -s`. Either way, the
public half goes to the GitHub account as a *signing* key and the private half never leaves the
machine.

**SSH:**

```sh
ssh-keygen -t ed25519 -C "ovumcy release tags" -f ~/.ssh/ovumcy_tag_signing   # set a passphrase
gh auth refresh -h github.com -s admin:ssh_signing_key
gh ssh-key add ~/.ssh/ovumcy_tag_signing.pub --type signing --title "ovumcy release tags"

git config gpg.format ssh
git config user.signingkey ~/.ssh/ovumcy_tag_signing.pub
git config tag.gpgSign true

# local verification of SSH-signed tags needs an allowed-signers file
echo "$(git config user.email) namespaces=\"git\" $(cat ~/.ssh/ovumcy_tag_signing.pub)" >> ~/.ssh/allowed_signers
git config gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers
```

**GPG:**

```sh
gpg --quick-generate-key "<name> <email>" ed25519 sign 2y   # <email> must be verified on the GitHub account
gpg --list-secret-keys --keyid-format long                  # note the key fingerprint
gh auth refresh -h github.com -s write:gpg_key
gpg --armor --export <fingerprint> | gh gpg-key add -
git config user.signingkey <fingerprint>
git config tag.gpgSign true
```

Keep an encrypted offline backup of the private key. If the key is lost or exposed, delete it
from the GitHub account and publish a new one; tags signed earlier stay verifiable only against
the old public key, so record the rotation in the release notes.

## 2. Release commit

On a branch from `main`:

- bump `expo.version` and `expo.android.versionCode` in `app.json`. `versionCode` must be greater
  than every build ever uploaded to Play: Play rejects a repeat, and the release AAB takes it from
  the committed file;
- add the release's `changelog.d/` fragments as usual;
- merge through the queue like any other change.

The Play upload is **not** an `eas build --profile production` artifact: that profile builds on
an unpinned image and auto-increments `versionCode` outside the commit, so its output is not
covered by the reproducibility claim.

## 3. Signed tag

```sh
git fetch origin
git switch --detach origin/main        # the merged release commit
git tag -s v1.2.3 -m "v1.2.3"
git tag -v v1.2.3                      # must report a good signature
git push origin v1.2.3
```

## 4. Release run

Actions → "Android release artifacts" → the run for the tag. `build` runs at once; `attest`
waits for review in the `release` environment. Approve it only when the run's tag and the commit
in its summary (`SOURCE`) are the ones just pushed. Then download and check the files:

```sh
gh run download <run-id> -n android-release -n android-release-signatures -D release-v1.2.3
scripts/verify-android-release.sh v1.2.3 release-v1.2.3   # one to three hours: rebuild included
```

## 5. Play upload signed with the upload key

The workflow's build carries the `production` profile's environment (`eas.json`, which holds
`EXPO_PUBLIC_ENTITLEMENT_PUBKEYS`) and runs the two checks `eas-build-pre-install` runs on EAS
(`verify-entitlement-pubkeys`, `verify-base-urls`) before `npm ci`. After the build,
`check-release-artifacts.mjs` fails the run unless both JS bundles embed every production
entitlement key id and the AAB carries the dependency report Play reads. A release build without
that key map would trust no entitlement key, and managed premium would fail closed. It also fails
when a bundle carries `src/test/opaque-reference.ts`, the test-only code with the server's half of
the coming sign-in.

The workflow's AAB carries a JAR signature from the Expo template's public debug keystore. Play
needs the upload key's signature instead, so the debug signature files are removed first:

```sh
cp release-v1.2.3/app-release.aab ovumcy-v1.2.3-play.aab
zip -d ovumcy-v1.2.3-play.aab 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/*.EC' 'META-INF/*.DSA'
jarsigner -keystore /path/outside/checkouts/upload.jks ovumcy-v1.2.3-play.aab <upload-key-alias>
jarsigner -verify -certs ovumcy-v1.2.3-play.aab
node scripts/gradle-verification/compare-android-archives.mjs release-v1.2.3/app-release.aab ovumcy-v1.2.3-play.aab
sha256sum ovumcy-v1.2.3-play.aab
```

`zip -d` warns about the patterns that match nothing; that is expected. The comparison must report no
difference outside `META-INF/`. The upload key is the one registered in Play
Console → App integrity; if EAS generated it, `eas credentials -p android` downloads the keystore.
`jarsigner` and `keytool` ship with the JDK; `jarsigner -verify` must name the upload certificate,
not the debug one.

Upload `ovumcy-v1.2.3-play.aab` to the internal testing track first, and keep its SHA-256 next to
the run's `SHA256SUMS`: the uploaded file differs from the attested AAB in its signature only, and
the comparison above is the record that ties them together.
