// Byte cap enforced by the platform file pickers BEFORE the file content is
// read into memory. It has to stay above anything the app itself exports, or a
// backup cannot be restored: thirty years of days that each hold a full-length
// note in a two-byte script come to about 46 MiB. Kept apart from import-service
// so the pickers do not load the import walker.
export const MAX_IMPORT_FILE_BYTES = 64 * 1024 * 1024;
