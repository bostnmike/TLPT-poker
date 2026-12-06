-- Private reader configuration. The existing receipt and timer state is untouched.
CREATE TABLE manual_venmo_check (
 id INTEGER PRIMARY KEY CHECK (id = 1),
 reader_url TEXT,
 requested_at INTEGER NOT NULL DEFAULT 0
);

-- Every installation starts with manual checks disabled until the reader verifies its connection.
INSERT INTO manual_venmo_check (id) VALUES (1);
