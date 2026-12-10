
import { AllkeyshopService } from "allkeyshop-api";
import nodemailer from "nodemailer";
import { readFile, writeFile } from "node:fs/promises";

const {
  GMAIL_USER,
  GMAIL_APP_PASSWORD,
  ALERT_EMAIL
} = process.env;

if (!GMAIL_USER || !GMAIL_APP_PASSWORD || !ALERT_EMAIL) {
  throw new Error("Configuration Gmail incomplète.");
}

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: GMAIL_USER,
    pass: GMAIL_APP_PASSWORD.replace(/\s/g, "")
  }
});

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
    !previous.initialized ||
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

if (!previous.initialized) {
  await transporter.sendMail({
    from: GMAIL_USER,
    to: ALERT_EMAIL,
    subject: "Palworld : surveillance activée",
    text:
      "La surveillance automatique de Palworld est activée.\n\n" +
      "Seuil : moins de 10 EUR.\n" +
      "Plateforme : PC.\n" +
      "Boutiques : toutes les boutiques disponibles dans AllKeyShop."
  });
}

if (alerts.length > 0) {
  const message = alerts.map(offer =>
    `Prix relevé : ${offer.price.toFixed(2)} EUR\n` +
    `Boutique : ${offer.merchant}\n` +
    `Édition : ${offer.edition}\n` +
    `Région : ${offer.region}\n` +
    `Dernière observation : ${offer.lastSeen}`
  ).join("\n\n--------------------\n\n");

  await transporter.sendMail({
    from: GMAIL_USER,
    to: ALERT_EMAIL,
    subject: "PALWORLD : OFFRE SOUS 10 EUR !",
    text:
      "Une nouvelle offre Palworld répond à ton seuil :\n\n" +
      message +
      "\n\nComparer les offres :\n" +
      "https://www.allkeyshop.com/blog/buy-palworld-cd-key-compare-prices/\n\n" +
      "Attention : vérifie le prix final sur la boutique avant achat."
  });
}

await writeFile(
  "state.json",
  JSON.stringify({
    initialized: true,
    offers: currentOffers
  }, null, 2) + "\n"
);

console.log(
  `${alerts.length} nouvelle(s) alerte(s).`
);
