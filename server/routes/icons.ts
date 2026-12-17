// Icon search for the logo editor, behind requireDashboardAuth like every /api route.
// Only custom-brand-icons icons (set "cbi") are served, after the SVG filter:
// no request to an icon CDN, from the server or the browser.
import { Router } from 'express';
import { asyncHandler, createError } from '../middleware/errorHandler.js';
import { getIconCatalog } from '../services/iconSets.js';
import { MAX_QUERY_LENGTH, parseSearchLimit, searchIcons, type IconLookup } from '../services/iconSearch.js';
import { isIconName, isIconSet, isSafeIconBody, type IconData } from '../../src/utils/iconSvg.js';

// Last check before an icon leaves the server, whatever the source of the catalog.
const safe = (icon: IconData | null) => icon && isSafeIconBody(icon.body) ? icon : null;

export function createIconsRouter(catalog: () => Promise<IconLookup> = getIconCatalog) {
  const router = Router();

  // GET /api/icons/search?q=sonnette&limit=30
  router.get('/search', asyncHandler(async (req, res) => {
    const { q } = req.query;
    const limit = parseSearchLimit(req.query.limit);
    if (typeof q !== 'string' || !q.trim() || q.length > MAX_QUERY_LENGTH || limit === null) {
      throw createError('Recherche invalide', 400, 'INVALID_ICON_SEARCH');
    }
    const result = searchIcons(await catalog(), q, limit).map(safe).filter(icon => icon !== null);
    res.set('Cache-Control', 'private, max-age=300').json({ success: true, result });
  }));

  // GET /api/icons/cbi/aqara-g4: one chosen icon, cached by the browser.
  router.get('/:set/:name', asyncHandler(async (req, res) => {
    const { set, name } = req.params;
    if (!isIconSet(set) || !isIconName(name)) throw createError('Icône invalide', 400, 'INVALID_ICON');
    const icon = safe((await catalog()).get(set, name));
    if (!icon) throw createError('Icône introuvable', 404, 'ICON_NOT_FOUND');
    res.set('Cache-Control', 'private, max-age=604800').json({ success: true, result: icon });
  }));

  return router;
}

export default createIconsRouter();
