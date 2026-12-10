### Fixed

- **Partner sharing survives an expired sign-in.** Partner calls (listing, inviting, revoking, uploading and reading a shared projection) now renew the session like other cloud calls instead of failing once the access token ages out. A just-issued invite whose key could not be saved on this device is cancelled, and the upload of a shared projection backs off when the server reports the grant revoked or gone.
