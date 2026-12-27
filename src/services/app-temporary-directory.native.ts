import { Paths } from "expo-file-system";

// expo-file-system names no temporary directory; on iOS it lies beside
// Library/Caches in the app's own container. Null elsewhere.
export function readAppTemporaryDirectoryURI(): string | null {
  const container = /^(file:\/\/.+\/)Library\/Caches\/?$/.exec(Paths.cache.uri)?.[1];
  return container ? `${container}tmp/` : null;
}

// iOS writes the same path with and without the /private prefix.
const withoutPrivate = (uri: string) => uri.replace(/^file:\/\/\/private\//, "file:///");

export function isInAppTemporaryDirectory(uri: string): boolean {
  const directory = readAppTemporaryDirectoryURI();
  return (
    directory !== null && withoutPrivate(uri).startsWith(withoutPrivate(directory))
  );
}
