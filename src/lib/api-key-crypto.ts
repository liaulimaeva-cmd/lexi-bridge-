
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
  const secret = process.env["API_KEY_ENCRYPTION_SECRET"];

  if (!secret || !/^[0-9a-fA-F]{64}$/.test(secret)) {
    throw new Error("API key encryption secret is not configured correctly.");
  }

  return Buffer.from(secret, "hex");
}

export function encryptApiKey(apiKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, getEncryptionKey(), iv);

  const encrypted = Buffer.concat([
    cipher.update(apiKey, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(".");
}

export function decryptApiKey(encryptedValue: string): string {
  const parts = encryptedValue.split(".");

  if (parts.length !== 3) {
    throw new Error("Invalid encrypted API key format.");
  }

  const [iv, authTag, encrypted] = parts;
  if (!iv || !authTag || !encrypted) {
    throw new Error("Invalid encrypted API key format.");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    getEncryptionKey(),
    Buffer.from(iv, "base64"),
  );

  decipher.setAuthTag(Buffer.from(authTag, "base64"));

  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
