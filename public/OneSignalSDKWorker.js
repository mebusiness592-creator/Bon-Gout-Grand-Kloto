importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");

// Réponse réseau transparente : permet aussi au navigateur de reconnaître
// le service worker du site pour l'installation PWA, sans remplacer OneSignal.
self.addEventListener("fetch", (event) => {
  if (event.request.method === "GET") {
    event.respondWith(fetch(event.request));
  }
});
