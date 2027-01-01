/**
 * Heuristic: is a filename "probably obfuscated" (a random/hashy name a release
 * group used to hide the real title)? Faithful port of SABnzbd's (GPL)
 * `deobfuscate_filenames.py` `is_probably_obfuscated`. Used to decide whether to
 * replace an archive's single inner-file name with the release name (the inner
 * *path* (the open selector) is never changed; only the display name is).
 *
 * source: https://github.com/sabnzbd/sabnzbd/blob/master/sabnzbd/deobfuscate_filenames.py
 */
export function isProbablyObfuscated(filename: string): boolean {
  // Basename without directory or extension.
  const base = filename.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');

  // --- Certainly obfuscated ---
  // 32 hex digits, e.g. b082fa0beaa644d3aa01045d5b8d0b36
  if (/^[a-f0-9]{32}$/.test(base)) return true;
  // 40+ lower-case hex digits and/or dots
  if (/^[a-f0-9.]{40,}$/.test(base)) return true;
  // square brackets plus 30+ hex digits
  if (/[a-f0-9]{30}/.test(base) && (base.match(/\[\w+\]/g)?.length ?? 0) >= 2)
    return true;
  // starts with 'abc.xyz'
  if (/^abc\.xyz/.test(base)) return true;

  // --- Signals of a clear, non-obfuscated name ---
  const decimals = (base.match(/\p{Nd}/gu) ?? []).length;
  const upper = (base.match(/\p{Lu}/gu) ?? []).length;
  const lower = (base.match(/\p{Ll}/gu) ?? []).length;
  const spacesDots = (base.match(/[ ._]/g) ?? []).length; // space-like symbols

  // "Great Distro"
  if (upper >= 2 && lower >= 2 && spacesDots >= 1) return false;
  // "this is a download"
  if (spacesDots >= 3) return false;
  // "Beast 2020"
  if (upper + lower >= 4 && decimals >= 4 && spacesDots >= 1) return false;
  // "Catullus": starts capital, mostly lower-case
  if (
    base.length > 0 &&
    /\p{Lu}/u.test(base[0]) &&
    lower > 2 &&
    upper / lower <= 0.25
  )
    return false;

  // Default: obfuscated.
  return true;
}

/**
 * Search results need stronger evidence than the archive display heuristic:
 * even "S05E07.mkv" passes that test. Accept hashes, UUIDs and dense random
 * tokens, but keep readable release names and compact episode labels.
 */
export function isOpaqueVideoName(name: string): boolean {
  const stem = name.replace(/\.[a-z0-9]{2,5}$/i, '');
  if (/^(?:[a-f\d]{24,}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(stem))
    return true;
  if (
    !/^[a-z\d]{16,128}$/i.test(stem) ||
    /^(?:s\d+e|\d+x)\d|(?:s\d+e|\dx)\d+$|(?:480|720|1080|2160)p|[xh]26[45]|sample|trailer/i.test(
      stem
    ) ||
    /[a-z]{7}|[a-z]{4}.*[a-z]{4}/.test(stem) ||
    /chapter|season|episode|extras|part\d|disc\d/i.test(stem) ||
    !isProbablyObfuscated(name)
  )
    return false;

  // Require interleaved digits or repeated case changes throughout the
  // token. A compact title plus a year or episode code is not enough.
  const caseChanges = stem.match(/[a-z][A-Z]/g)?.length ?? 0;
  const digitRuns = stem.match(/\d+/g)?.length ?? 0;
  return (
    (caseChanges >= 4 &&
      digitRuns >= 1 &&
      !/(?:[A-Z][a-z]{2,}){2}/.test(stem)) ||
    ((digitRuns >= 5 || (digitRuns >= 3 && caseChanges >= 2)) &&
      !/s\d+e\d/i.test(stem))
  );
}
