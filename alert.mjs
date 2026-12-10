
import { AllkeyshopService } from "allkeyshop-api";
import { readFile, writeFile } from "node:fs/promises";

const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;

if (!token || !repository) {
  throw new Error("Configuration GitHub manquante.");
}

const [owner, repo] = repository.split("/");

async function createNotification(title, body) {
  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/issues`,
    {
      method: "POST",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title,
        body,
        assignees: ["quentinoid-06"]
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `Erreur GitHub ${response.status}: ${
        data.message || "Création de notification impossible."
      }`
    );
  }

  console.log(`Notification créée : ${data.html_url}`);
}

let previous = {
  initialized: false,
  offers: {}
};

try {
  previous = JSON.parse(
    await readFile("state.json", "utf8")
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const service = new AllkeyshopService({
  currency: "eur",
  platform: "",
  store: ""
});

console.log("Recherche des offres Palworld...");

const result = await service.search("Palworld");

if (!result || !Array.isArray(result.offers)) {
  throw new Error("Réponse AllKeyShop invalide.");
}

const currentOffers = {};
const alerts = [];

for (const offer of result.offers) {
  const price = Number(offer.minDiscountPrice);

  if (!Number.isFinite(price) || price >= 10) {
    continue;
  }

  const merchant = offer.merchant || "Boutique inconnue";
  const edition = offer.edition || "Édition inconnue";
  const region = offer.region || "Région inconnue";

  const key = [
    merchant,
    edition,
    region
  ].join("||");

  currentOffers[key] = { price };

  const oldPrice = Number(previous.offers?.[key]?.price);

  const isNew =
    !Number.isFinite(oldPrice) ||
    price < oldPrice;

  if (isNew) {
    alerts.push({
      merchant,
      edition,
      region,
      price,
      lastSeen: offer.lastSeen || "Non précisé"
    });
  }
}

// Première notification : vérification du système.
if (!previous.githubNotificationSetupSent) {
  await createNotification(
    "Palworld : notifications GitHub activées",
    "Le système de surveillance Palworld est connecté à GitHub.\n\n" +
    "Cette notification confirme que les alertes peuvent être attribuées à ton compte.\n\n" +
    "Seuil : moins de 10 €.\n" +
    "Plateforme : PC.\n" +
    "Boutiques : toutes celles disponibles dans AllKeyShop."
  );
}

// Notification des nouvelles offres ou des baisses de prix.
if (alerts.length > 0) {
  const message = alerts.map(offer =>
    `Prix relevé : ${offer.price.toFixed(2)} €\n` +
    `Boutique : ${offer.merchant}\n` +
    `Édition : ${offer.edition}\n` +
    `Région : ${offer.region}\n` +
    `Dernière observation : ${offer.lastSeen}`
  ).join("\n\n--------------------\n\n");

  await createNotification(
    `🎮 PALWORLD : ${alerts.length} offre(s) sous 10 €`,
    message +
    "\n\nComparer les offres :\n" +
    "https://www.allkeyshop.com/blog/buy-palworld-cd-key-compare-prices/\n\n" +
    "Vérifie toujours le prix final sur la boutique avant achat."
  );
}

await writeFile(
  "state.json",
  JSON.stringify({
    initialized: true,
    githubNotificationSetupSent: true,
    offers: currentOffers
  }, null, 2) + "\n"
);

console.log(`${alerts.length} nouvelle(s) alerte(s).`);
