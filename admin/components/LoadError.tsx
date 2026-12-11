export function LoadError({ status }: { status: number }) {
  const message =
    status === 401 || status === 403
      ? 'Accès refusé. Rechargez la page pour vous reconnecter.'
      : status === 404
        ? 'Commande introuvable.'
        : 'Impossible de charger les données. Rechargez la page pour réessayer ou vous reconnecter.';
  return (
    <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-red-900">
      {message}
    </p>
  );
}
