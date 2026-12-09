### Fixed

- **A deletion whose confirmation was lost no longer dead-ends.** If Delete account reached the server but the reply never came back, the retry used to say only "not connected" and left everything on the phone. It now asks whether to delete the data on this device and, if you agree, opens the local reset with its usual confirmation and device check. Nothing is deleted without that confirmation. All seven languages.
