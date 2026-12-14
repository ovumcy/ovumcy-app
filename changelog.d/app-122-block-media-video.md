### Security

- **Android also blocks the video and selected-photos media permissions.** `READ_MEDIA_VIDEO` and
  `READ_MEDIA_VISUAL_USER_SELECTED` join the blocked list, so the release manifest requests no photo or
  video access and the Play "Photo and video permissions" declaration does not apply.
