# Decrypting the `ENC` Authorization header

Extracts `idmember` (reseller code), `token`, and `date` from the custom `ENC`
header. Mirrors the production implementation in `src/auth.rs` (Everluck-compatible
protocol).

## Inputs

**Header** (sent by the parent app / reused by the SPA):

```text
Authorization: ENC Key="<base64>", Signature="<base64>"
```

| Field | Decoded value |
| --- | --- |
| `Key` | Raw key material bytes (request-scoped) |
| `Signature` | RSA-OAEP (SHA-1) encrypted JSON payload (encrypted with the brand RSA public key) |

**Brand secret** (`[[brands]].key` in `config.toml`, server-side only):

Whatever base64-decodes to:

```text
[ 16-byte IV ][ 64-byte HMAC ][ AES ciphertext (multiple of 16 bytes) ]
```

- IV: AES-CBC initialization vector.
- HMAC: HMAC-SHA3-512 over the ciphertext bytes.
- Ciphertext: AES-256-CBC / PKCS#7 padded PEM RSA private key (PKCS#1 or PKCS#8).

`Key` in the header is **not** the configured brand secret. The brand secret is
a blob that only the holder of matching `Key` material can unlock.

## Algorithm

1. **Parse header.** Require prefix `ENC `. Extract the quoted `Key` and
   `Signature` values (any order; both may also appear as
   `Key="..."` / `Signature="..."`). Base64-decode both. Tolerate whitespace and
   missing `=` padding.
2. **Decode brand secret.** Base64-decode `[[brands]].key`. Require
   `len > 80`; split into `iv = blob[0:16]`,
   `expected_hmac = blob[16:80]`, `ciphertext = blob[80:]`. Require
   `ciphertext` non-empty and a multiple of 16 bytes.
3. **Derive HMAC key** from the raw `Key` bytes:
   `hmac_key = base64_decode(lowercase_hex(sha512(raw_key)))`.
   The hex digest string (128 ASCII chars) is itself base64-decoded — do **not**
   hex-decode it. This quirk is required for Everluck compatibility.
4. **Verify HMAC before any AES work.**
   `HMAC-SHA3-512(key = hmac_key, msg = ciphertext)` must equal
   `expected_hmac` (64 bytes, constant-time compare). Abort on mismatch.
5. **Derive AES key** from raw `Key` bytes: use exactly 32 bytes, zero-padding
   if shorter or truncating if longer (PHP passphrase semantics):
   `aes_key = (raw_key + b"\0" * 32)[:32]`.
6. **Decrypt the RSA private key.** AES-256-CBC with `aes_key` and `iv`, then
   PKCS#7 unpad, then UTF-8 decode the PEM string. Load as an RSA private key
   (PKCS#1 `BEGIN RSA PRIVATE KEY` or PKCS#8 `BEGIN PRIVATE KEY`).
7. **Decrypt the payload.** RSA-OAEP with **SHA-1** (MGF1-SHA1) decrypt
   `Signature` using the private key from step 6, then parse the plaintext as
   UTF-8 JSON.
8. **Extract and validate.**
   - `idmember` -> reseller code (`dbo.reseller.kode`)
   - `token` -> opaque token (stored for caller use)
   - `date` -> `"YYYY-MM-DD HH:MM:SS"` freshness timestamp
   Reject if `idmember` or `token` is blank. Enforce freshness against the
   configured max age (default `auth_max_age_seconds = 300`).

## Reference implementation (Python 3, `cryptography`)

```python
import base64
import hashlib
import hmac
import json
import re

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.padding import PKCS7


def b64decode_loose(value: str) -> bytes:
    normalized = "".join(value.split())
    pad = (-len(normalized)) % 4
    return base64.b64decode(normalized + "=" * pad)


def parse_authorization(value: str) -> tuple[bytes, bytes]:
    if not value.startswith("ENC "):
        raise ValueError("unsupported authorization scheme")
    rest = value[4:]

    def field(name: str) -> bytes:
        match = re.search(rf'{re.escape(name)}="([^"]*)"', rest)
        if not match:
            raise ValueError("malformed authorization header")
        return b64decode_loose(match.group(1))

    return field("Key"), field("Signature")


def decrypt_payload(header: str, configured_secret: str) -> dict:
    key, signature = parse_authorization(header)

    blob = b64decode_loose(configured_secret)
    if len(blob) <= 80:
        raise ValueError("invalid configured secret")
    iv, authenticated = blob[:16], blob[16:]
    expected_hmac, ciphertext = authenticated[:64], authenticated[64:]
    if not ciphertext or len(ciphertext) % 16:
        raise ValueError("invalid configured secret")

    # Everluck-compatible derivation: SHA-512 -> lowercase hex -> base64-decode
    hmac_key = b64decode_loose(hashlib.sha512(key).hexdigest())
    mac = hmac.new(hmac_key, ciphertext, hashlib.sha3_512).digest()
    if not hmac.compare_digest(mac, expected_hmac):
        raise ValueError("secret authentication failed")

    # PHP passphrase semantics: raw key zero-padded/truncated to 32 bytes
    aes_key = (key + b"\0" * 32)[:32]
    decryptor = Cipher(algorithms.AES(aes_key), modes.CBC(iv)).decryptor()
    padded = decryptor.update(ciphertext) + decryptor.finalize()
    unpadder = PKCS7(128).unpadder()
    pem = unpadder.update(padded) + unpadder.finalize()

    private_key = serialization.load_pem_private_key(pem, password=None)
    plaintext = private_key.decrypt(
        signature,
        padding.OAEP(
            mgf=padding.MGF1(algorithm=hashes.SHA1()),
            algorithm=hashes.SHA1(),
            label=None,
        ),
    )

    payload = json.loads(plaintext)
    if not payload["idmember"].strip() or not payload["token"].strip():
        raise ValueError("invalid payload")
    return payload


# Usage:
# payload = decrypt_payload(request.headers["Authorization"], brand_secret_b64)
# reseller_code = payload["idmember"]
# token = payload["token"]
# date = payload["date"]
```

Verified against the fixture shape in `src/auth.rs` (RSA private key encrypted
with AES-CBC/PKCS#7, HMAC-SHA3-512 tag, RSA-OAEP-SHA1 payload), including
swapped `Key`/`Signature` field order.

## Gotchas

- Verify the HMAC **before** attempting AES decryption.
- `Key` in the header is raw bytes; the AES key is those bytes, not a hash.
- HMAC key derivation is deliberately unusual: SHA-512 hex string then base64.
- RSA OAEP uses **SHA-1** for both hash and MGF1, for protocol compatibility.
- Configured brand secret uses strict base64 in `config.rs`; header fields use
  loose base64 (whitespace/padding tolerant).
- Don't log the header, secret, decrypted private key, payload, or token.
- In this app the full header is embedded by the handshake into
  `<meta name="daily-checkin-auth" content="...">` and replayed on every API
  call (`frontend/src/dashboard-data.ts`).

## Repo source of truth

| Concern | Location |
| --- | --- |
| Header parsing, HMAC/AES/RSA decryption, key derivation | `src/auth.rs` |
| Handshake, freshness, reseller extraction, per-request auth | `src/http.rs` |
| Brand secret validation | `src/config.rs` (`validate_secret`) |
| Example brand secret format | `config.example.toml` (`[[brands]].key`) |
| Client-side header reuse | `frontend/src/dashboard-data.ts` |
