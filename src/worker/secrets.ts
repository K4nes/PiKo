const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function bytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function aesKey(secret: string, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [usage]);
}

export async function sealSecret(value: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(secret, "encrypt"),
    encoder.encode(value),
  );
  return `${base64(iv)}.${base64(new Uint8Array(cipher))}`;
}

export async function openSecret(value: string, secret: string): Promise<string> {
  const [ivPart, cipherPart] = value.split(".");
  if (!ivPart || !cipherPart) throw new Error("The stored provider key is malformed.");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(ivPart) },
    await aesKey(secret, "decrypt"),
    bytes(cipherPart),
  );
  return decoder.decode(plain);
}
