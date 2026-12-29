-- 每个页面最多七行。新的一周覆盖同一格的当日数，保留该格累计值和首次记录日期。
CREATE TABLE IF NOT EXISTS reading_slots (
  page TEXT NOT NULL,
  slot INTEGER NOT NULL CHECK (slot BETWEEN 0 AND 6),
  day INTEGER NOT NULL,
  views INTEGER NOT NULL,
  started INTEGER NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (page, slot)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS reading_votes (
  page TEXT PRIMARY KEY,
  helpful INTEGER NOT NULL,
  votes INTEGER NOT NULL
) WITHOUT ROWID;
