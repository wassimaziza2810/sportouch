export function notFoundHandler(_req, res) {
  res.status(404).json({ message: 'Ressource introuvable.' });
}

export function errorHandler(err, _req, res, _next) {
  // Multer upload errors
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ message: 'Le fichier dépasse la taille maximale autorisée (3 Mo).' });
  }

  // Prisma known constraint errors
  if (err?.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : String(err.meta?.target || '');
    if (target.includes('email')) {
      return res.status(409).json({ message: 'Cette adresse e-mail est déjà utilisée.' });
    }
    if (target.includes('shopName') || target.includes('shopSlug')) {
      return res.status(409).json({ message: 'Ce nom de boutique est déjà utilisé.' });
    }
    if (target.includes('rneNumber')) {
      return res.status(409).json({ message: 'Ce numéro RNE est déjà enregistré.' });
    }
    return res.status(409).json({ message: 'Une ressource identique existe déjà.' });
  }

  if (err?.code === 'P2025') {
    return res.status(404).json({ message: 'Enregistrement introuvable.' });
  }

  const status = err?.status || err?.statusCode || 500;
  if (status >= 500) {
    console.error('[API Error]', err);
  }

  return res.status(status).json({
    message: status >= 500 ? 'Une erreur interne est survenue.' : err.message,
  });
}
