// Affiche des clés neuves à copier dans la configuration. À garder secrètes.
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";
const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\nROBOT_SECRET=${randomBytes(32).toString("hex")}`);
