// A time of day as it is typed. The digits-only keypad has no colon, so it is put
// in from the digits: "0700" and "730" become "07:00" and "07:30". A colon typed
// stays where it is.
export function formatTypedClockTime(raw: string): string {
  const text = raw.replace(/[^\d:]/g, "");
  if (/^\d{1,2}:\d{0,2}$/.test(text)) {
    return text;
  }
  const digits = text.replace(/:/g, "").slice(0, 4);
  if (digits.length < 3) {
    return digits;
  }
  const hourLength = Number(digits.slice(0, 2)) > 23 ? 1 : 2;
  const hours = digits.slice(0, hourLength).padStart(2, "0");
  return `${hours}:${digits.slice(hourLength, hourLength + 2)}`;
}
