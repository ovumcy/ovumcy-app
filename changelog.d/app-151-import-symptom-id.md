### Fixed

- **A backup file can no longer store oversized symptom ids.** A symptom reference that names nothing on the device or in the file is left out of the day when it is longer than any id the app uses, and one day keeps at most 200 of them. The rest of the day is restored, and the preview counts it as a day with unrecognised data.
