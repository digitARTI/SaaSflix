import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const keyLength = 64;
const passwordHashPrefix = 'scrypt:v1';

export function hashPassword(password: string, salt: Buffer = randomBytes(16)): string {
  const derivedKey = scryptSync(password, salt, keyLength);
  return `${passwordHashPrefix}:${salt.toString('hex')}:${derivedKey.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [algorithm, version, saltHex, keyHex] = storedHash.split(':');

  if (`${algorithm}:${version}` !== passwordHashPrefix || saltHex === undefined || keyHex === undefined) {
    return false;
  }

  const salt = Buffer.from(saltHex, 'hex');
  const expectedKey = Buffer.from(keyHex, 'hex');
  const actualKey = scryptSync(password, salt, expectedKey.length);

  return expectedKey.length === actualKey.length && timingSafeEqual(expectedKey, actualKey);
}

