### Added

- **Alcohol cycle factor.** A day can now be tagged "Alcohol", in all six languages, and the tag is exported (JSON `alcohol`, CSV) and accepted on import. Like illness and sleep disruption, a temperature reading on an alcohol day is left out of the temperature-shift detection, so it can neither hide a real shift nor fake one; it never changes the calendar predictions. Matches the self-hosted web app.
