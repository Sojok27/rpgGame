// Copies the game's static files into www/, the folder Capacitor packages into the Android app.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const out = path.join(root, "www");

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const entry of ["index.html", "css", "js", "img"]) {
    fs.cpSync(path.join(root, entry), path.join(out, entry), { recursive: true });
}
console.log("www/ is ready");
