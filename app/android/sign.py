"""APK에 서명한다 (APK 서명 v2, RSA-SHA256). openssl만 있으면 된다.
사용법: python sign.py 열쇠.pem 인증서.pem 원본.apk 결과.apk"""
import hashlib, struct, subprocess, sys

key, cert, src, out = sys.argv[1:]
ssl = lambda args, data=None: subprocess.run(['openssl', *args], input=data, capture_output=True, check=True).stdout
pre = lambda b: struct.pack('<I', len(b)) + b
data = open(src, 'rb').read()
end = data.rfind(b'PK\x05\x06')
size, start = struct.unpack('<II', data[end + 12:end + 20])
assert start + size == end and data[start - 16:start] != b'APK Sig Block 42', '서명 안 된 APK가 아님'
parts = [data[:start], data[start:end], data[end:]]  # 파일들, 목차, 끝 표시

chunks = [p[i:i + (1 << 20)] for p in parts for i in range(0, len(p), 1 << 20)]
digest = hashlib.sha256(b'\x5a' + struct.pack('<I', len(chunks)) + b''.join(hashlib.sha256(b'\xa5' + pre(c)).digest() for c in chunks)).digest()
ALG = struct.pack('<I', 0x0103)
signed = pre(pre(ALG + pre(digest))) + pre(pre(ssl(['x509', '-in', cert, '-outform', 'DER']))) + pre(b'')
sig = ssl(['dgst', '-sha256', '-sign', key], signed)
pub = ssl(['pkey', '-in', key, '-pubout', '-outform', 'DER'])
value = pre(pre(pre(signed) + pre(pre(ALG + pre(sig))) + pre(pub)))
pair = struct.pack('<QI', len(value) + 4, 0x7109871a) + value
n = struct.pack('<Q', len(pair) + 24)
block = n + pair + n + b'APK Sig Block 42'
tail = bytearray(parts[2])
tail[16:20] = struct.pack('<I', start + len(block))
open(out, 'wb').write(parts[0] + block + parts[1] + bytes(tail))
print(out, 'SHA-256 인증서', hashlib.sha256(ssl(['x509', '-in', cert, '-outform', 'DER'])).hexdigest())
