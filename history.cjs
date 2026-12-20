const { DatabaseSync } = require('node:sqlite')
const {kindOf} = require('./converter.cjs')

function openHistory(filename) {
  const db = new DatabaseSync(filename)
  try {
    db.exec(`PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 2500;
      CREATE TABLE IF NOT EXISTS downloads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL, success INTEGER NOT NULL, bytes INTEGER NOT NULL, finished INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS download_files (
        id INTEGER PRIMARY KEY REFERENCES downloads(id) ON DELETE CASCADE,
        file TEXT NOT NULL, kind TEXT NOT NULL, digest TEXT
      )`)
    if (!db.prepare('PRAGMA table_info(download_files)').all().some(column=>column.name==='digest')) {
      db.exec('ALTER TABLE download_files ADD COLUMN digest TEXT')
    }
    const insert = db.prepare('INSERT INTO downloads (name, success, bytes, finished) VALUES (?, ?, ?, ?)')
    const rows = db.prepare('SELECT * FROM downloads WHERE id < ? ORDER BY id DESC LIMIT 101')
    const totals = db.prepare('SELECT count(*) AS count, count(CASE WHEN success=1 THEN 1 END) AS ok, coalesce(sum(bytes),0) AS bytes FROM downloads')
    const bind = db.prepare('INSERT OR REPLACE INTO download_files(id,file,kind,digest) VALUES (?,?,?,?)')
    db.function('fold', {deterministic:true}, value=>String(value??'').toLowerCase())
    db.function('file_kind', {deterministic:true}, value=>kindOf(value)||'')
    const source = db.prepare('SELECT d.*, f.file, f.kind, f.digest FROM downloads d LEFT JOIN download_files f USING(id) WHERE d.id=? AND d.success=1')
    const library = db.prepare(`SELECT d.id,d.name,d.bytes,d.finished,f.kind,f.file,f.digest FROM downloads d
      LEFT JOIN download_files f USING(id) WHERE d.success=1 AND d.id < ?
      AND (?='' OR coalesce(f.kind,file_kind(d.name))=? OR (?='sound' AND coalesce(f.kind,file_kind(d.name)) IN ('video','audio')))
      AND (instr(fold(d.name),fold(?))>0 OR instr(fold(f.file),fold(?))>0)
      ORDER BY d.id DESC LIMIT 51`)
    return {
      add(name, success, bytes, file, kind, digest=null) {
        db.exec('BEGIN')
        try {
          const {lastInsertRowid:id} = insert.run(name, success ? 1 : 0, success && Number.isSafeInteger(bytes) && bytes > 0 ? bytes : 0, Date.now())
          if (success && file && kind) bind.run(id,file,kind,digest)
          db.exec('COMMIT')
          return Number(id)
        } catch (error) { db.exec('ROLLBACK'); throw error }
      },
      source(id) { return source.get(id) },
      bindFile(id,file,kind,digest) { bind.run(id,file,kind,digest) },
      sources(before,kind,query) {
        const items=library.all(before,kind,kind,kind,query,query)
        const more=items.length>50
        if (more) items.pop()
        return {items,more}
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
