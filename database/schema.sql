CREATE TABLE IF NOT EXISTS songs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    artist TEXT,
    song_key TEXT,
    capo INTEGER NOT NULL DEFAULT 0,
    my_capo INTEGER NOT NULL DEFAULT 0,
    basic_stroke TEXT NOT NULL DEFAULT '',
    mobile_scroll_speed INTEGER,
    pc_scroll_speed INTEGER,
    cover_image TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS song_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    song_id INTEGER NOT NULL,
    section TEXT,
    play_style TEXT NOT NULL DEFAULT 'ストローク',
    arpeggio TEXT NOT NULL DEFAULT '',
    stroke_pattern TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    FOREIGN KEY (song_id) REFERENCES songs(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chord_shapes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    song_id INTEGER NOT NULL,
    chord_name TEXT NOT NULL,
    shape_name TEXT,
    base_fret INTEGER DEFAULT 1,
    positions TEXT NOT NULL,
    fingers TEXT,
    FOREIGN KEY (song_id) REFERENCES songs(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS strokes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    song_id INTEGER NOT NULL,
    pattern TEXT,
    description TEXT,
    FOREIGN KEY (song_id) REFERENCES songs(id)
        ON DELETE CASCADE
);