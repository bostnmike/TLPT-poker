-- Private reader configuration. The existing receipt and timer state is untouched.
CREATE TABLE manual_venmo_check (
 id INTEGER PRIMARY KEY CHECK (id = 1),
 reader_url TEXT NOT NULL,
 requested_at INTEGER NOT NULL DEFAULT 0
);
