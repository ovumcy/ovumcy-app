# Privacy Policy

Last updated: 2026-12-31. Published at `https://ovumcy.com/privacy`.

> **Not launched yet.** The Ovumcy app and Ovumcy Cloud have not been released to the public,
> and nothing can be bought in them. The parts of this policy about the app, purchases, sync
> and Ovumcy Cloud apply only from their launch. If you test them before launch, this text
> applies to you from your first use. The parts about the ovumcy.com website, its access log
> and attack detection apply now. The self-hosted web app, which you can run today, is not
> covered here: its data stays on the server it runs on.

Ovumcy keeps your health data on your device. It leaves the device only if you turn on
sync or partner sharing, and then only in encrypted form.

**Who is responsible.** Maksim Kapranov, an individual developer, Slanački Put 74K/16,
11060 Belgrade, Serbia, is the controller for the processing described here.
Contact: support@ovumcy.app.

**Scope.** This policy covers the Ovumcy mobile app for Android and iOS (package
`app.ovumcy.mobile`) and, where you use it, Ovumcy Cloud: the account service at
`managed.ovumcy.cloud` and the sync service at `sync.ovumcy.cloud`. A sync server you run
yourself is controlled by you, not by us.

**The short version.**
- Tracking, predictions, statistics and JSON/CSV export work with no account and no network.
- The app contains no analytics, advertising, crash-reporting or attribution SDKs. On Android
  it contains Google's billing library, needed for purchases (see Buying through Google Play).
- If you use sync, your health data is encrypted on your device before upload. The server
  stores ciphertext and cannot decrypt it.
- Purchases go through Google Play or the App Store. We never see your card details.

## What data is processed, and where

| Where | What | Who can read it |
| --- | --- | --- |
| Your device | Everything you enter: periods and cycles, symptoms (including your own symptom names), mood, notes, sexual activity, basal temperature, cervical mucus, ovulation and pregnancy tests, cycle factors, weight, blood pressure, pregnancy, postpartum and screening answers, reminder labels, an optional crisis-support contact, your usage goal and optional age group, and settings. Also the time of your last planned period and fertile-window reminder with the cycle it belongs to | Only you. Record contents are encrypted with a key kept in the device's secure keystore; a few index fields, such as the date of some pregnancy records, are not encrypted |
| Your device's notification store | Reminder text and its scheduled time. Text is generic unless you choose to show a custom label. The time can reveal predicted dates or a pregnancy | Your operating system |
| Sync server (optional) | Your encrypted backup with its size, checksum, version and update times; each device's ID, the label you give it, when it was added and when it last connected; for each sign-in a hash of its token, the device it belongs to, and when it began, was last used and ends; your data key, itself encrypted under your recovery phrase, and a short fingerprint derived from the phrase; your login and a password hash | The operator sees these technical details, not your health data. The recovery phrase is never sent to the server, so neither we nor a self-hosted server can decrypt the backup |
| Ovumcy Cloud account (optional) | An account ID the server generates at random, which is your login; hashes of your password and recovery code; your two-factor secret, encrypted; hashes of session tokens, with when each sign-in began, was last used and ends; subscription and entitlement status (plan, billing period, status, price, period dates, store references); Google Play purchase records (a hash of each purchase token, the token itself encrypted while it may still be needed, with product, plan, state and end date) and a random store reference (see Buying through Google Play); partner invite and grant records; a log of security-relevant account actions | We can, to run the service. It contains no health data in readable form |
| Partner sharing (optional) | An encrypted, reduced copy of your cycle data for the person you invite. At summary level, only a cycle summary computed on your device: current cycle day, next-period estimate, average and last cycle length, average period length and number of logged days, plus your age group and cycle settings; no day-by-day entries. At full level, your age group, cycle settings and last period start, plus day-by-day entries: period days, flow, mood, ovulation tests, cycle factors, symptoms and notes, and also sexual activity, temperature and cervical mucus unless you hide them or turn their tracking off. Pregnancy tests, pregnancy, postpartum and screening data, weight, blood pressure and your crisis-support contact are never shared | The partner you invite. The server stores the copy encrypted and cannot read it |
| Google Play / App Store | Your purchase and payment details | The store, under its own privacy policy. We never receive your card details. For an Ovumcy Cloud subscription we receive the purchase details described under Buying through Google Play. The app sends us nothing about a pregnancy & postpartum module purchase; Google may notify our server of one, for example when it is refunded or revoked. As the seller, we also see the store's sales reports and order records |

Ovumcy Cloud does not ask for your email address and does not send email. You sign in with
the account ID shown when you create the account, together with your password. If you write
to us, we use your address only to answer you.

**Buying through Google Play.** On Android, purchases are sold by Google: Google Play is the
merchant, takes the payment and handles billing and refunds under its own terms and privacy
policy. For accounting and tax, Google gives us sales reports and order records. They show the
order number, product, price, the buyer's country and sometimes state, city and postcode, and
the device model; they do not include your card details.

The app uses Google's billing library for two purchases: the pregnancy & postpartum module,
bought once, and the Ovumcy Cloud subscription. It starts only where one of them is needed: the
pregnancy and postpartum start screens, the module's purchase screen, and the home screen while
a positive pregnancy test is logged and no pregnancy has been started; the Backup & sync screen
while you are signed in to Ovumcy Cloud, including when you buy or change a subscription there;
right after you create an Ovumcy Cloud account, sign in or recover it; and at app start while a
subscription purchase has not yet reached our server, or while a purchase of the module started
on this phone is not yet confirmed. Once started, it talks to the Play Store
app on your phone and may send Google diagnostic data about its own operation, under Google's
privacy policy; the app cannot turn this off. It never receives health data.

*The pregnancy & postpartum module.* The app gives the library only the product ID, with no
account identifier. The app stores no purchase record of its own, only a note that a purchase
was started, until it is confirmed. It asks Google Play on your
phone whether your store account owns the module each time it needs to know, and sends
nothing about this purchase to our servers.

*The Ovumcy Cloud subscription.* You buy it in the app while signed in to Ovumcy Cloud. The app
gives the library the plan you chose, the earlier purchase when you change plans, and your
account's store reference: a random value our server creates for each account, which is not
your account ID and cannot be derived from it. Google keeps it with the purchase, so that
another account cannot claim the purchase. After the purchase, the app sends our server the
purchase token Google Play gave it, and nothing else about the purchase; the app does not store
the token. Our server then asks Google about the purchase, and asks again whenever Google
notifies it that the subscription changed. Google tells us the subscription's state, product
and plan, start and end dates, whether it renews, the store reference, whether it is a test
purchase, its order number, and which earlier purchase it replaced. Our server stores, with
your account: a hash of the purchase token; the token itself, encrypted, only while it may
still be needed to confirm the purchase to Google or to check it again before it lapses, and
erased once the purchase is refunded or revoked, replaced by a plan change, or more than 7 days
past its end; the product, plan, state, end date, whether it is a test purchase, the hashes of
the purchase it replaced or was replaced by, and when Google confirmed it and we acknowledged
it; and your subscription status (see the table above). For each notification from Google it
stores only the notification's ID and when it arrived and was processed, for 32 days. The
purchase itself unlocks nothing in the app: only the subscription status on our server does.

If Google reports a purchase refunded or revoked before any account claimed it, we keep the
hash of its token, with no account link, so that it can never be claimed later. This can
include a refunded pregnancy & postpartum module purchase, which is never linked to an account.
When we refund an order ourselves, its Google order number, the time and the reason are written
to our administration log, which names no account.

**IP addresses.** When you use the app with Ovumcy Cloud or sync, your IP address is used
briefly, in memory, to limit request rates. The cloud and sync servers keep no access log, so
your IP address is not stored there.

The ovumcy.com website and its invitation pages do keep an access log: your IP address, the
time, the address requested, your browser's user agent and the host of the referring site. It
is used to detect and block attacks. The log is kept for 8 days on the server, and a copy
is kept for 8 days on a second server in Germany, rented from Hostinger, for statistics.

**Attack detection.** We run CrowdSec on our servers to block attacks. It records the IP
address and the type of attack for 7 days, on the Ovumcy server and on the second server.
We also send the attacker's IP address and the name of the detected attack
scenario to CrowdSec SAS in France.

**What we do not do.** We do not sell or rent data, show ads, profile you, or share data
with data brokers. The app requests no push-notification token and sends no telemetry of
its own; Google's billing library is described under Buying through Google Play.

**Device backups.** App data is excluded from Android and iOS system backups. To move to a
new phone, use JSON export and import, or sync.

**Where Ovumcy Cloud runs.** On a server rented from netcup GmbH, Emmy-Noether-Straße 10,
76131 Karlsruhe, Germany, in its data center in Nuremberg, Germany (EU), with no
content-delivery network in front of it. netcup processes the server's data on our behalf
under a data processing agreement (GDPR Art. 28) signed on 2026-11-25. Its sub-processors
under that agreement, Anexia Holding GmbH and Anexia Cloud Solutions GmbH, are also in the
EU (Austria and Germany). Encrypted backup copies are also kept on a second server in Germany,
rented from Hostinger International Ltd., 61 Lordou Vironos Street, 6023 Larnaca, Cyprus.
Hostinger processes the data on that server on our behalf under the data processing agreement
that is part of its terms (`https://www.hostinger.com/legal/dpa`). Its sub-processors are
listed in that agreement; some of them are based outside the EU. If we add a provider or
location, we will update this section first; if netcup changes its sub-processors, we will
update it when netcup tells us.

## Legal bases
- Health data in sync and partner sharing: your explicit consent, given when you turn the
  feature on (GDPR Art. 6(1)(a) and Art. 9(2)(a); Serbian Law on Personal Data Protection).
  You can withdraw it at any time with Settings → Backup & sync → *Withdraw consent*, by disconnecting sync,
  by revoking a partner or by deleting your account. After you withdraw it, no new backups or
  partner updates leave your device until you agree again. Revoking a partner deletes their
  copy from the server, and deleting your account deletes your data there (see Retention and
  Deleting your data).
- Cloud account and subscription: performance of the contract with you.
- Security and abuse prevention (rate limiting, proxy access logs, the account-action log): our legitimate
  interest in keeping the service safe and fair.
- Purchase records: legal obligations on accounting and tax, where they apply to us.

## Retention

- **On your device:** until you delete it. Ovumcy never removes records on a schedule.
- **Sessions:** a sign-in lasts up to 30 days, or up to 90 days between uses on a device
  that renews it. Expired session and reset records are removed daily.
- **Devices:** the sync server keeps a device's entry (ID, label and times) until you remove
  the device in Backup & sync, or until the account's data there is deleted. Removing a device
  ends the sync sign-ins that the server links to it. It erases nothing on that device: the
  diary stays there, and so does the key that opens your backup. A device signed in to Ovumcy
  Cloud also keeps that sign-in and can connect to sync again. Changing your password ends the
  sign-ins of all your other devices.
- **When a subscription ends:** sync stops at once. Your encrypted backup is kept for 60
  days in case you renew, then deleted. Your account stays until you delete it, or until
  12 months pass without use (see Accounts nobody signs in to).
- **Partner sharing:** revoking a partner deletes their copy from the server immediately.
  A record that access was revoked is kept so it cannot be restored by mistake. Anything the
  partner already downloaded may remain on their device. A partner account created only to
  view your data is deleted 30 days after its last access is revoked.
- **Backups:** the account database and the encrypted sync data are copied automatically every
  night. Each copy is encrypted before it is stored, and is kept on the Ovumcy server and on a
  second server in Germany, rented from Hostinger. Before upgrades the databases are also copied
  by hand and kept on the Ovumcy server. Copies are deleted about 30 days after they are made;
  until then, a deleted account can remain in copies made before the deletion.
- **Sales reports and order records:** the records Google gives us are kept for as long as
  accounting and tax law requires.
- **Google Play purchases on our server:** deleted with your account. The hash of a token
  Google reported refunded or revoked before any account claimed it names no account and is
  kept without a deletion date. The log entry of a refund we issue names no account either and
  is deleted 3 years after the refund.
- **Accounts nobody signs in to:** deleted 12 months after the last sign-in or use of a
  signed-in device, if the account has no active subscription and no access we granted it
  by hand.

<a id="delete-account"></a>
## Deleting your data

**Data on your device.**
- Settings → Danger zone → *Clear local data*. Type the confirmation word and confirm with
  your device security. This erases all local data and the keys that protect it.
- Pregnancy, postpartum and screening data can each be deleted separately.

**Your Ovumcy Cloud account, in the app.** Settings → Backup & sync → *Delete account*.
Confirm with your device security, then your password, and your two-factor code if it is on.
The server deletes your account immediately: your account ID, sessions, encrypted
backup, devices, recovery-key data, subscription and Google Play purchase records, and partner invites,
grants and shared copies. The app then erases its local data. If the server cannot confirm the
deletion, nothing is deleted and the app tells you.

**Your Ovumcy Cloud account, without the app.** Go to `https://ovumcy.cloud/account/delete`,
sign in with your account ID and password, and your two-factor code if it is on, then confirm.
The server deletes the account as described above, immediately. If you lost your password,
reset it first at `https://ovumcy.cloud/reset-password` with your account ID and recovery code.
You do not need the app for any of this.

**If you lost both your password and your recovery code.** Nobody can sign in to the account
any more, and we cannot tell who it belongs to. The server deletes an account automatically
once 12 months pass in which nobody signs in to it or uses a device signed in to it, if it
has no active subscription and no access we granted it by hand, in the same way as above.

We hold no email or other contact detail for your account, so we cannot check who sends a
request by email. An email asking us to delete an account is answered with these instructions
only; we never delete an account on an email request. Never send us your password or recovery
code.

**Your subscription.** Deleting your account does not cancel a Google Play or App Store
subscription. Cancel it first in your store account, or you may keep being charged.

**What remains after deletion.**
- Entries in another person's account log that mention you (for example, that you accepted
  their partner invite), with your identity replaced by "erased account".
- Backup copies made before the deletion, until they are deleted about 30 days after they were
  made (see Retention).
- Your purchase records at Google Play or the App Store, under their policies, and the sales
  reports and order records Google gave us (see Retention).

A sync server you run yourself is not covered: delete data there through your own server.

## Your rights
In the app you can view and correct every record, export your data as JSON or CSV, import
it from JSON, and use the deletion options above. You can also object to processing,
restrict it, withdraw consent, and complain to a supervisory authority: in Serbia the
Commissioner for Information of Public Importance and Personal Data Protection, or the
authority in your EU country. Write to support@ovumcy.app for anything the app does not
cover.

## Children
Ovumcy is intended for people aged 16 and over. If you believe someone younger has an
Ovumcy Cloud account, it can be deleted with its account ID and password as described under "Deleting your
data" above. Because we hold no contact details, we cannot verify
who owns an account, so an email about it is answered with these instructions.

## EU representative
We have not appointed a representative in the EU under GDPR Art. 27. You can contact us
directly at support@ovumcy.app. The controller is established in Serbia and offers the app to
people in the EU. Ovumcy Cloud stores health data only as ciphertext encrypted on the user's device;
the server holds no key that can decrypt it. The data the server can read is account data:
a randomly generated account ID, password and recovery-code hashes, an encrypted two-factor secret,
subscription status, Google Play purchase records and a random store reference, device IDs and
labels, the times of sign-ins and connections, partner grant records, and a log of account
actions. The service does no tracking or profiling and sends no email. IP addresses are used
only in memory for rate limiting.

## Security
Local records are encrypted with XChaCha20-Poly1305 under a key kept in the device's secure
keystore. Synced and partner-shared data are encrypted on your device before they leave it.
The Android and iOS apps refuse unencrypted HTTP; only a web build accepts it, for a
private-network address of a sync server you run yourself. Screenshots are blocked by default; you can allow them in Settings. No system
is perfectly secure; report security issues to the address in our security policy.

## Changes and contact
We will post changes here and update the date at the top; significant changes will also be
shown in the app. Questions: support@ovumcy.app.
