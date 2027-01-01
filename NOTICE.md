# Third-Party Notices

This file records attribution required by the licenses of third-party material
that Ovumcy App depends on. It is separate from the project's own license (see
[LICENSE](LICENSE)).

## caniuse-lite (browser support data)

Ovumcy App's web build resolves browser targets through Browserslist, which
consumes the `caniuse-lite` dataset.

- Package: `caniuse-lite`
- Data source: caniuse.com (https://caniuse.com/)
- License: Creative Commons Attribution 4.0 International (CC-BY-4.0)
  — https://creativecommons.org/licenses/by/4.0/

The support data is © the caniuse.com contributors and is used under CC-BY-4.0.
This project does not modify the dataset; it is redistributed as an unmodified
transitive dependency.

## Common-password list

`src/security/common-passwords.json` holds passwords that the app refuses for a new
account. It is the list of the Ovumcy servers, derived from SecLists.

- Project: SecLists (https://github.com/danielmiessler/SecLists), commit
  `9e869e944d309a0e779d73be15ad9aae8797601f`, files `rockyou-75.txt`,
  `rockyou-70.txt`, `phpbb.txt` and `myspace.txt` of
  `Passwords/Leaked-Databases/`
- Copyright: © 2018 Daniel Miessler
- License: MIT
  — https://github.com/danielmiessler/SecLists/blob/master/LICENSE

The entries are in lower case, each occurs once, and those shorter than 12
characters are left out.

## DejaVu Sans Condensed (doctor PDF font)

The doctor PDF export embeds a subset of DejaVu Sans Condensed (regular and
bold), bundled as `assets/fonts/DejaVuSansCondensed.ttf` and
`assets/fonts/DejaVuSansCondensed-Bold.ttf`.

- Project: DejaVu Fonts (https://dejavu-fonts.github.io/)
- Copyright: © 2003 Bitstream, Inc. (Bitstream Vera); © 2006 Tavmjong Bah
  (glyphs imported from Arev); DejaVu changes are in the public domain.
  Bitstream Vera is a trademark of Bitstream, Inc.
- License: Bitstream Vera Fonts license and Arev Fonts license — full text in
  [assets/fonts/LICENSE-DejaVu.txt](assets/fonts/LICENSE-DejaVu.txt). The
  upstream license's third section covers TeX Gyre DJV Math, which this app
  does not ship, and is omitted.

The fonts are unmodified and keep their DejaVu names. The app shows the same
notice on its About screen.
