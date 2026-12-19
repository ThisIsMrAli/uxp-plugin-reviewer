"""Read the CCX inventory. Optionally copy validated members into a browser-preview folder."""
import hashlib
import json
import stat
import sys
from pathlib import Path
from zipfile import BadZipFile, ZipFile


def inspect(file, target=None, expected=None):
    with file.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if target and digest != expected:
        raise ValueError("The CCX changed after the source check. Run check again.")
    with ZipFile(file) as archive:
        entries = archive.infolist()
        names = {}
        issues = []
        for item in entries:
            name = item.filename
            parts = name.rstrip("/").split("/")
            unsafe = (name.startswith("/") or "\\" in name or ":" in parts[0]
                      or any(part in ("", ".", "..") for part in parts))
            if unsafe:
                issues.append(f"Invalid archive path {name!r}")
            key = name.rstrip("/").casefold()
            if key in names:
                issues.append(f"Duplicate or case-colliding archive path {name!r}")
            names[key] = name
            if stat.S_ISLNK(item.external_attr >> 16):
                issues.append(f"Symbolic link in archive {name!r}")
            if item.flag_bits & 1:
                issues.append(f"Encrypted archive member {name!r}")
        member = next((item for item in entries if item.filename == "manifest.json"), None)
        manifest = None
        if member is None:
            issues.append("There is no manifest.json at the archive root")
        elif member.file_size > 1024 * 1024:
            issues.append("The root manifest exceeds the inspection limit")
        else:
            try:
                manifest = json.loads(archive.read(member).decode("utf-8-sig"))
            except (ValueError, RuntimeError, OSError) as error:
                issues.append(f"Cannot read the archive manifest: {error}")
        main_html = None
        main_digest = None
        main = manifest.get("main") if isinstance(manifest, dict) else None
        if isinstance(main, str):
            main = main.removeprefix("./")
            member = archive.NameToInfo.get(main)
            if member is not None and not member.is_dir() and member.file_size <= 16 * 1024 * 1024:
                try:
                    payload = archive.read(member)
                    main_digest = hashlib.sha256(payload).hexdigest()
                    if main.lower().endswith((".html", ".htm")) and len(payload) <= 1024 * 1024:
                        main_html = payload.decode("utf-8-sig")
                except (BadZipFile, ValueError, OSError, RuntimeError) as error:
                    issues.append(f"Cannot read the entry document: {error}")
        files = [item.filename for item in entries if not item.is_dir()]
        runtime_hashes = {}
        remaining = 48 * 1024 * 1024
        if not issues:
            for item in entries:
                if item.is_dir() or Path(item.filename).suffix.lower() not in (".js", ".mjs", ".cjs", ".css", ".html"):
                    continue
                if item.file_size > remaining:
                    break
                with archive.open(item) as member:
                    runtime_hashes[item.filename] = hashlib.file_digest(member, "sha256").hexdigest()
                remaining -= item.file_size
        if target:
            if issues:
                raise ValueError("CCX cannot be previewed: " + " ".join(issues))
            if len(entries) > 10000 or sum(item.file_size for item in entries) > 128 * 1024 * 1024:
                raise ValueError("The CCX exceeds the browser preview extraction budget.")
            for item in entries:
                if item.is_dir():
                    continue
                member = target.joinpath(*item.filename.split("/"))
                member.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(item) as source, member.open("xb") as output:
                    while block := source.read(1024 * 1024):
                        output.write(block)
    return {"manifest": manifest, "files": files, "mainHtml": main_html, "mainSha256": main_digest, "runtimeHashes": runtime_hashes, "issues": issues, "sha256": digest}


try:
    print(json.dumps(inspect(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else None, sys.argv[3] if len(sys.argv) > 3 else None)))
except (BadZipFile, OSError, ValueError, RuntimeError, NotImplementedError) as error:
    print(json.dumps({"error": str(error)}))
    sys.exit(1)
