// The columns of `commandes` the admin function reads: all but the label file
// (`etiquette`, a PDF), which only the reprint reads. A `SELECT *` would load it
// for every order of a list or an export. A test compares this list with the table.

export const ADMIN_ORDER_COLUMNS = [
  'id',
  'public_id',
  'statut',
  'mode_livraison',
  'langue',
  'lignes_produits',
  'montant_total',
  'frais_livraison',
  'email_client',
  'telephone_client',
  'adresse_nom',
  'adresse_ligne1',
  'adresse_ligne2',
  'adresse_code_postal',
  'adresse_ville',
  'adresse_pays',
  'point_relais_id',
  'point_relais_nom',
  'point_relais_adresse',
  'point_relais_code_postal',
  'point_relais_ville',
  'livraison_nom',
  'livraison_ligne1',
  'livraison_ligne2',
  'livraison_code_postal',
  'livraison_ville',
  'livraison_pays',
  'livraison_email',
  'livraison_telephone',
  'stripe_payment_intent_id',
  'email_confirmation_envoye_le',
  'numero_suivi',
  'date_expedition',
  'email_expedition_envoye_le',
  'transporteur',
  'numero_expedition',
  'poids_grammes',
  'etiquette_creee_le',
  'date_creation',
  'date_mise_a_jour',
] as const;

/** For a SELECT or a RETURNING clause. */
export const ADMIN_ORDER_COLUMN_LIST = ADMIN_ORDER_COLUMNS.join(', ');
