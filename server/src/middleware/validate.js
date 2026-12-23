export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || '_root';
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return res.status(400).json({
        message: 'Données invalides. Veuillez vérifier les champs saisis.',
        errors: fieldErrors,
      });
    }
    req.body = result.data;
    return next();
  };
}

export function validateIdParam(paramName = 'id') {
  return (req, res, next) => {
    const raw = req.params[paramName];
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return res.status(400).json({ message: 'Identifiant invalide.' });
    }
    req.params[paramName] = parsed;
    return next();
  };
}
