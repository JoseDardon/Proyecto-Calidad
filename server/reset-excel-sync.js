const Database = require("better-sqlite3");
const db = new Database("./data.db");
db.prepare("DELETE FROM _migrations WHERE id='excel_standards_sync'").run();
console.log("Migración borrada, reinicia el servidor");
db.close();
