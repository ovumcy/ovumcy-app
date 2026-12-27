### Fixed

- **A pregnancy module payment that ends later is confirmed at the next app start.** Google refunds a purchase the app has not confirmed for three days, and the app confirmed one only on a pregnancy screen. It now notes on the device that a purchase was begun and checks Google Play at app start until the purchase is confirmed or absent.
