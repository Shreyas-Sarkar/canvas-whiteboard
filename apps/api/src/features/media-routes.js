import express from 'express';
import { pipeline } from 'node:stream/promises';
import { verifyMediaLink } from '../services/media-links.js';
import { maxImageBytes, readImage, uploadPending } from '../services/object-storage.js';

export function mediaRoutes() {
  const router = express.Router();
  // Board access is checked before issuing a short-lived link for one object.
  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.method !== 'GET' && req.method !== 'PUT') return res.sendStatus(405);
    const key = req.path.slice(1);
    try {
      res.locals.media = await verifyMediaLink(req.query.token, req.method, key);
    } catch {
      return res.sendStatus(403);
    }
    next();
  });

  router.put('/{*path}', express.raw({ type: 'image/png', limit: maxImageBytes, inflate: false }), async (req, res) => {
    const { sub, size } = res.locals.media;
    if (!Buffer.isBuffer(req.body) || req.body.length !== size) return res.sendStatus(400);
    try {
      await uploadPending(sub, req.body);
      res.sendStatus(200);
    } catch {
      res.sendStatus(502);
    }
  });

  router.get('/{*path}', async (req, res) => {
    const { sub, disposition } = res.locals.media;
    try {
      const image = await readImage(sub);
      if (image.ContentType !== 'image/png' || image.ContentLength > maxImageBytes) {
        image.Body.destroy();
        return res.sendStatus(502);
      }
      res.type('image/png').set('Content-Disposition', disposition);
      await pipeline(image.Body, res);
    } catch (error) {
      if (!res.destroyed && !res.headersSent) res.sendStatus(error.$metadata?.httpStatusCode === 404 ? 404 : 502);
    }
  });
  return router;
}
