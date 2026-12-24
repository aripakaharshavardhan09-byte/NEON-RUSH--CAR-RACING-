import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const db = new DatabaseSync(process.env.DB_PATH || 'arena.sqlite');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS drivers(id TEXT PRIMARY KEY,name TEXT,car TEXT,updated INTEGER);
CREATE TABLE IF NOT EXISTS races(id INTEGER PRIMARY KEY,track TEXT,started INTEGER,ended INTEGER,results TEXT);
CREATE TABLE IF NOT EXISTS entries(race INTEGER,driver TEXT,player TEXT,PRIMARY KEY(race,player));
CREATE INDEX IF NOT EXISTS by_driver ON entries(driver,race);`);
const id = p => createHash('sha256').update(p.sessionId).digest('hex');
export function saveDriver(p) {
  db.prepare('INSERT OR REPLACE INTO drivers VALUES(?,?,?,?)').run(id(p),p.name,JSON.stringify(p.car),Date.now());
}
export function history(p) {
  return db.prepare('SELECT track,started,results,player FROM races JOIN entries ON races.id=entries.race WHERE driver=? ORDER BY races.id DESC LIMIT 10').all(id(p))
    .map(row=>({track:row.track,date:row.started,result:JSON.parse(row.results).find(r=>r.playerId===row.player)}));
}
export function archive(room) {
  db.exec('BEGIN');
  try {
    const race=db.prepare('INSERT INTO races(track,started,ended,results) VALUES(?,?,?,?)')
      .run(room.trackId,room.raceStartTime,Date.now(),JSON.stringify(room.results)).lastInsertRowid;
    const insert=db.prepare('INSERT INTO entries VALUES(?,?,?)');
    for(const p of room.players.values()) if(!p.isBot) insert.run(race,id(p),p.id);
    db.exec('COMMIT');
  } catch(e) { db.exec('ROLLBACK'); console.error('Archive failed',e); }
}
