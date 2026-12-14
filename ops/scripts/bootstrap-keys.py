"""Generate bootstrap credentials and emit only the public NKeys."""
import base64
import binascii
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile

directory = Path(sys.argv[1])
public_file = Path(sys.argv[2])
os.umask(0o077)
roles = ("admin", "sample", "settings", "gateway", "identity", "content", "community", "moderation", "notification", "media", "campus", "messaging", "realtime")
ed25519_private_prefix = bytes.fromhex("302e020100300506032b657004220420")
ed25519_public_prefix = bytes.fromhex("302a300506032b6570032100")


def save(path, data):
    if not path.exists():
        fd, temporary = tempfile.mkstemp(dir=path.parent)
        try:
            with os.fdopen(fd, "wb") as file:
                file.write(data)
            try:
                os.link(temporary, path)
            except FileExistsError:
                pass
        finally:
            os.unlink(temporary)
    if path.is_symlink() or not path.is_file() or path.stat().st_uid != 0:
        raise ValueError(f"Expected root-owned regular file: {path.name}")
    if path.stat().st_mode & 0o077:
        raise ValueError(f"Expected mode 0600: {path.name}")
    return path.read_bytes()


def openssl(*args, data=None):
    result = subprocess.run(["openssl", *args], input=data,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    if result.returncode:
        raise ValueError("OpenSSL could not generate or read an Ed25519 key")
    return result.stdout


def public_key(private, encoding):
    result = openssl("pkey", "-inform", encoding, "-pubout", "-outform", "DER", data=private)
    if not result.startswith(ed25519_public_prefix) or len(result) != len(ed25519_public_prefix) + 32:
        raise ValueError("Expected Ed25519 public key")
    return result[-32:]


def with_crc(data):
    return data + binascii.crc_hqx(data, 0).to_bytes(2, "little")


def nkey(role):
    # NATS seed prefix 18, user prefix 20. CRC16-XMODEM, little endian.
    prefix = bytes((0x95, 0))
    path = directory / ("nats_" + role)
    encoded = save(path, base64.b32encode(with_crc(prefix + secrets.token_bytes(32))).rstrip(b"="))
    encoded = encoded.strip()
    decoded = base64.b32decode(encoded + b"=" * (-len(encoded) % 8))
    if len(decoded) != 36 or decoded[:2] != prefix or with_crc(decoded[:-2]) != decoded:
        raise ValueError(f"Invalid NATS user seed: {path.name}")
    raw = public_key(ed25519_private_prefix + decoded[2:-2], "DER")
    return base64.b32encode(with_crc(bytes((0xA0,)) + raw)).decode()


def jwk(role):
    path = directory / (role + "_signing_key")
    pem = save(path, b"" if path.exists() else openssl("genpkey", "-algorithm", "ED25519"))
    raw = public_key(pem, "PEM")
    return {
        "kty": "OKP", "crv": "Ed25519", "alg": "EdDSA", "use": "sig",
        "kid": role + "-" + hashlib.sha256(raw).hexdigest()[:24],
        "x": base64.urlsafe_b64encode(raw).rstrip(b"=").decode(),
    }


def notification_vapid():
    path = directory / "notification_vapid_key"
    save(path, b"" if path.exists() else openssl("genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:P-256"))


def main():
    if sys.argv[3:] == ["--content-only"]:
        for kind in ("database", "migrate"):
            save(directory / f"content_{kind}", secrets.token_hex(32).encode())
        save(directory / "content_cursor_key", secrets.token_urlsafe(32).encode())
        jwk("content")
        print(nkey("content"))
        return
    if sys.argv[3:] == ["--content-jwk"]:
        print(json.dumps(jwk("content")))
        return
    if sys.argv[3:] == ["--community-only"]:
        for kind in ("database", "migrate"):
            save(directory / f"community_{kind}", secrets.token_hex(32).encode())
        print(nkey("community"))
        return
    if sys.argv[3:] == ["--campus-only"]:
        for kind in ("database", "migrate"):
            save(directory / f"campus_{kind}", secrets.token_hex(32).encode())
        jwk("campus")
        print(nkey("campus"))
        return
    if sys.argv[3:] == ["--campus-jwk"]:
        print(json.dumps(jwk("campus")))
        return
    if sys.argv[3:] == ["--realtime-only"]:
        save(directory / "valkey_realtime", secrets.token_hex(32).encode())
        jwk("realtime")
        print(nkey("realtime"))
        return
    if sys.argv[3:] == ["--realtime-jwk"]:
        print(json.dumps(jwk("realtime")))
        return
    if sys.argv[3:] == ["--messaging-only"]:
        for kind in ("database", "migrate"):
            save(directory / f"messaging_{kind}", secrets.token_hex(32).encode())
        jwk("messaging")
        print(nkey("messaging"))
        return
    if sys.argv[3:] == ["--messaging-jwk"]:
        print(json.dumps(jwk("messaging")))
        return
    if sys.argv[3:] == ["--moderation-only"]:
        for kind in ("database", "migrate"):
            save(directory / f"moderation_{kind}", secrets.token_hex(32).encode())
        jwk("moderation")
        print(nkey("moderation"))
        return
    if sys.argv[3:] == ["--moderation-jwk"]:
        print(json.dumps(jwk("moderation")))
        return
    if sys.argv[3:] == ["--media-only"]:
        for kind in ("database", "migrate"):
            save(directory / f"media_{kind}", secrets.token_hex(32).encode())
        print(nkey("media"))
        return
    if sys.argv[3:] == ["--notification-only"]:
        for kind in ("database", "migrate"):
            save(directory / f"notification_{kind}", secrets.token_hex(32).encode())
        jwk("notification")
        notification_vapid()
        print(nkey("notification"))
        return
    if sys.argv[3:] == ["--notification-jwk"]:
        print(json.dumps(jwk("notification")))
        return
    passwords = ["pg_admin", "operator_token", "backup_cipher_pass", "repo_cipher_pass"]
    passwords += [f"{service}_{kind}" for service in ("sample", "settings", "identity", "content", "community", "moderation", "notification", "media", "campus", "messaging") for kind in ("database", "migrate")]
    passwords += ["valkey_sample", "valkey_settings", "valkey_gateway", "valkey_realtime"]
    for name in passwords:
        save(directory / name, secrets.token_hex(32).encode())
    for name in ("auth_hash", "refresh_encryption", "mfa_encryption"):
        save(directory / f"identity_{name}_key", secrets.token_urlsafe(32).encode())
    save(directory / "content_cursor_key", secrets.token_urlsafe(32).encode())
    base_keys = [jwk(role) for role in ("jwt", "sample", "settings", "gateway")]
    keys = {"keys": [*base_keys, jwk("moderation"), jwk("notification"), jwk("content"), jwk("campus"), jwk("messaging"), jwk("realtime")]}
    notification_vapid()
    encoded = (json.dumps(keys) + "\n").encode()
    jwks = json.loads(save(public_file, encoded))
    if jwks in tuple({"keys": keys["keys"][:end]} for end in range(len(base_keys), len(keys["keys"]))):
        with tempfile.NamedTemporaryFile(dir=public_file.parent, delete=False) as temporary:
            temporary.write(encoded)
        os.replace(temporary.name, public_file)
    elif jwks != keys:
        raise ValueError("Existing JWKS does not match bootstrap signing keys")
    for role in roles:
        print(nkey(role))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError):
        sys.exit("Could not generate or validate internal bootstrap credentials.")
