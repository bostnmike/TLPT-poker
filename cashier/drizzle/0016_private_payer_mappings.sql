CREATE TABLE private_payer_mappings (
  provider TEXT NOT NULL CHECK (provider IN ('venmo', 'paypal')),
  payer_key TEXT NOT NULL,
  payer_name TEXT NOT NULL,
  player_slug TEXT NOT NULL,
  player_name TEXT NOT NULL,
  replaced_key TEXT CHECK (replaced_key IS NULL OR (provider = 'venmo' AND replaced_key <> payer_key)),
  updated_at TEXT NOT NULL,
  actor TEXT NOT NULL,
  PRIMARY KEY (provider, payer_key),
  UNIQUE (provider, replaced_key)
);

CREATE TRIGGER private_payer_mappings_insert AFTER INSERT ON private_payer_mappings
BEGIN
  UPDATE register_revision SET revision = revision + 1 WHERE id = 1;
END;

CREATE TRIGGER private_payer_mappings_update AFTER UPDATE ON private_payer_mappings
BEGIN
  UPDATE register_revision SET revision = revision + 1 WHERE id = 1;
END;
