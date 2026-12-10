### Changed

- **CSV export matches the web app column for column.** The shared columns now follow the web order and names, with `Yes`/`No`, `None` and capitalised labels; temperature is always written in °C with two decimals (header `BBT (C)`), even when the app shows °F. Weight, blood pressure and kick count stay, after the shared columns. Formula neutralisation now also covers text after a `;`, invisible leading characters and full-width operators. The JSON export and restore are unchanged.
