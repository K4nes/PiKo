import { webcrypto } from "node:crypto";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function bytes(value: string): Uint8Array {
  return Uint8Array.from(Buffer.from(value, "base64"));
}

async function aesKey(secret: string, usage: "encrypt" | "decrypt") {
  const digest = await webcrypto.subtle.digest("SHA-256", encoder.encode(secret));
  return webcrypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [usage]);
}

export async function sealSecret(value: string, secret: string): Promise<string> {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const cipher = await webcrypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(secret, "encrypt"),
    encoder.encode(value),
  );
  return `${base64(iv)}.${base64(new Uint8Array(cipher))}`;
}

export async function openSecret(value: string, secret: string): Promise<string> {
  const [ivPart, cipherPart] = value.split(".");
  if (!ivPart || !cipherPart) throw new Error("The stored provider key is malformed.");
  const plain = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(ivPart) },
    await aesKey(secret, "decrypt"),
    bytes(cipherPart),
  );
  return decoder.decode(plain);
}
