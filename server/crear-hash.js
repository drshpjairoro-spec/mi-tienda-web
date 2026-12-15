"use strict";
// Genera ADMIN_PASSWORD_HASH (scrypt). Uso: node server/crear-hash.js  (y escribe la contraseña)
const crypto = require("crypto");
const readline = require("readline");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question("Contraseña de administrador (mínimo 12 caracteres): ", (clave) => {
  rl.close();
  if (clave.length < 12) {
    console.error("Muy corta: usa al menos 12 caracteres.");
    process.exit(1);
  }
  const N = 32768, r = 8, p = 1;
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(clave, sal, 32, { N, r, p, maxmem: 128 * 1024 * 1024 });
  console.log(`\nCopia esta línea en server/.env o en las variables del hosting:\n\nADMIN_PASSWORD_HASH=scrypt$${N}$${r}$${p}$${sal.toString("base64")}$${hash.toString("base64")}\n`);
});
