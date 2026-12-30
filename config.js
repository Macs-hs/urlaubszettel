/* Zugangsdaten des Firebase-Projekts „urlaubszettel“. Diese Werte sind nicht geheim, geschützt wird über die Regeln in Firebase. */
window.UZ_CONFIG = {
  apiKey: "AIzaSyCYNTM3qB0MEv019lVjnk46wKQPOtTIMIM",
  authDomain: "urlaubszettel.firebaseapp.com",
  projectId: "urlaubszettel",
  storageBucket: "urlaubszettel.firebasestorage.app",
  messagingSenderId: "358915825262",
  appId: "1:358915825262:web:35af9f1aa75d8b19a0907f"
};
/* Cloudflare-Verbindung (server/worker.js), gemeinsam mit dem Bürozettel. Leer: Drive wird etwa stündlich neu verbunden, Kalender geht dann nicht. */
window.UZ_SERVER = "https://buerozettel.macsstudios.workers.dev";
