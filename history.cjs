const { DatabaseSync } = require('node:sqlite')

function openHistory(filename) {
  const db = new DatabaseSync(filename)
  try {
    db.exec(`PRAGMA busy_timeout = 2500;
      CREATE TABLE IF NOT EXISTS downloads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL, success INTEGER NOT NULL, bytes INTEGER NOT NULL, finished INTEGER NOT NULL
      )`)
    const insert = db.prepare('INSERT INTO downloads (name, success, bytes, finished) VALUES (?, ?, ?, ?)')
    const rows = db.prepare('SELECT * FROM downloads WHERE id < ? ORDER BY id DESC LIMIT 101')
    const totals = db.prepare('SELECT count(*) AS count, count(CASE WHEN success=1 THEN 1 END) AS ok, coalesce(sum(bytes),0) AS bytes FROM downloads')
    return {
      add(name, success, bytes) {
        insert.run(name, success ? 1 : 0, success && Number.isSafeInteger(bytes) && bytes > 0 ? bytes : 0, Date.now())
      },
      page(before) {
        const items = rows.all(Number.isSafeInteger(before) && before > 0 ? before : Number.MAX_SAFE_INTEGER)
        const more = items.length > 100
        if (more) items.pop()
        return { items, more, totals: before ? null : totals.get() }
      },
      clear() { db.exec('DELETE FROM downloads') },
      close() { db.close() }
    }
  } catch (error) {
    db.close()
    throw error
  }
}

module.exports = {openHistory}
