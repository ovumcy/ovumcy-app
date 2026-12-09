### Fixed

- **One damaged entry no longer erases your local data.** At startup the app checks that its
  stored encryption key still opens your data, and it used to reset everything when the one entry
  it looked at in a list (day logs, symptoms) was damaged. It now checks several entries per list
  and resets only when none of them opens, so a single bad entry is dropped on its own and the
  rest of your data stays.
