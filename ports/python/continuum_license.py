"""Licenses on Continuum records (docs/content.md "license"). Conformance section: license."""
import re

LICENSE_RE = re.compile(r"^(LicenseRef-[A-Za-z0-9.-]{1,64}|(?!LicenseRef-)[A-Za-z0-9][A-Za-z0-9.+-]{0,63})$")
_FREE = {"CC0-1.0", "Unlicense", "0BSD"}
_CREDIT = {"CC-BY-4.0", "CC-BY-3.0", "CC-BY-2.5", "CC-BY-2.0", "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib"}
_SHARE_ALIKE = {"CC-BY-SA-4.0", "CC-BY-SA-3.0", "CC-BY-SA-2.5", "CC-BY-SA-2.0"}


def is_license(v):
    return isinstance(v, str) and LICENSE_RE.fullmatch(v) is not None


def reuse_of(v):
    """free | credit | share-alike | ask (no license, unknown or invalid: ask the author)."""
    if not is_license(v):
        return "ask"
    if v in _FREE:
        return "free"
    if v in _CREDIT:
        return "credit"
    if v in _SHARE_ALIKE:
        return "share-alike"
    return "ask"
