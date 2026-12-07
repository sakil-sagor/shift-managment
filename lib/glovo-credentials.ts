import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const FORMAT_VERSION = "v1";

export class GlovoCredentialKeyError extends Error {
  constructor() {
    super("Glovo credential key is not configured");
    this.name = "GlovoCredentialKeyError";
  }
}

export class GlovoCredentialDecryptError extends Error {
  constructor() {
    super("Glovo credential could not be decrypted");
    this.name = "GlovoCredentialDecryptError";
  }
}

function readKey(): Buffer {
  const configured = (process.env.GLOVO_CREDENTIAL_KEY ?? "").replace(
    /\s+/g,
    "",
  );

  if (configured.length === 0) {
    throw new GlovoCredentialKeyError();
  }

  const key = Buffer.from(configured, "base64");

  if (key.length !== KEY_BYTES) {
    throw new GlovoCredentialKeyError();
  }

  return key;
}

function encodePart(value: Buffer): string {
  return value.toString("base64url");
}

function decodePart(value: string): Buffer {
  return Buffer.from(value, "base64url");
}

export function encryptGlovoPassword(plaintext: string): string {
  const key = readKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  if (authTag.length !== AUTH_TAG_BYTES) {
    throw new GlovoCredentialDecryptError();
  }

  return [
    FORMAT_VERSION,
    encodePart(iv),
    encodePart(authTag),
    encodePart(ciphertext),
  ].join(".");
}

export function decryptGlovoPassword(payload: string): string {
  const key = readKey();
  const [version, ivPart, tagPart, cipherPart, extra] = payload.split(".");

  if (
    extra !== undefined ||
    version !== FORMAT_VERSION ||
    !ivPart ||
    !tagPart ||
    !cipherPart
  ) {
    throw new GlovoCredentialDecryptError();
  }

  const iv = decodePart(ivPart);
  const authTag = decodePart(tagPart);
  const ciphertext = decodePart(cipherPart);

  if (
    iv.length !== IV_BYTES ||
    authTag.length !== AUTH_TAG_BYTES ||
    ciphertext.length === 0
  ) {
    throw new GlovoCredentialDecryptError();
  }

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch (error) {
    if (error instanceof GlovoCredentialKeyError) {
      throw error;
    }

    throw new GlovoCredentialDecryptError();
  }
}
