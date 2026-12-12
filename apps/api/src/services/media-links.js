import { createHmac } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

// A separate signing key scoped to Canvas media. Links survive Render restarts.
const signingKey = process.env.AWS_SECRET_ACCESS_KEY &&
  createHmac('sha256', process.env.AWS_SECRET_ACCESS_KEY).update('canvas/media/v1').digest();

export async function mediaUrl(key, { size, disposition }) {
  const upload = size !== undefined;
  const token = await new SignJWT(upload ? { size } : { disposition })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(key)
    .setAudience(upload ? 'PUT' : 'GET')
    .setExpirationTime(upload ? '2m' : '10m')
    .sign(signingKey);
  return '/api/media/' + key + '?token=' + token;
}

export async function verifyMediaLink(token, method, key) {
  const { payload } = await jwtVerify(token, signingKey, {
    algorithms: ['HS256'], audience: method, subject: key, requiredClaims: ['exp'],
  });
  return payload;
}
