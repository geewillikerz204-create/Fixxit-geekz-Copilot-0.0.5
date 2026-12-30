"use strict";

const SHOPPING_STORES = Object.freeze([
  {
    id: "amazon-ca",
    name: "Amazon.ca",
    group: "Global marketplaces",
    mark: "a",
    description: "Everyday tech, accessories, and more",
    homepage: "https://www.amazon.ca/",
  },
  {
    id: "aliexpress",
    name: "AliExpress",
    group: "Global marketplaces",
    mark: "A",
    description: "Global deals and accessories",
    homepage: "https://www.aliexpress.com/",
  },
  {
    id: "alibaba",
    name: "Alibaba",
    group: "Global marketplaces",
    mark: "阿",
    description: "Wholesale and business sourcing",
    homepage: "https://www.alibaba.com/",
  },
  {
    id: "temu",
    name: "Temu",
    group: "Global marketplaces",
    mark: "T",
    description: "Discover deals across categories",
    homepage: "https://www.temu.com/",
  },
  {
    id: "ebay-ca",
    name: "eBay Canada",
    group: "Global marketplaces",
    mark: "e",
    description: "New, used, and collectible tech",
    homepage: "https://www.ebay.ca/",
  },
  {
    id: "best-buy-ca",
    name: "Best Buy Canada",
    group: "Canadian electronics",
    mark: "BB",
    description: "Computers, phones, TVs, and appliances",
    homepage: "https://www.bestbuy.ca/",
  },
  {
    id: "canada-computers",
    name: "Canada Computers",
    group: "Canadian electronics",
    mark: "CC",
    description: "PC parts, laptops, and components",
    homepage: "https://www.canadacomputers.com/",
  },
  {
    id: "memory-express",
    name: "Memory Express",
    group: "Canadian electronics",
    mark: "ME",
    description: "Computer hardware and gaming gear",
    homepage: "https://www.memoryexpress.com/",
  },
  {
    id: "newegg-ca",
    name: "Newegg Canada",
    group: "Canadian electronics",
    mark: "N",
    description: "PC hardware and electronics",
    homepage: "https://www.newegg.ca/",
  },
  {
    id: "visions",
    name: "Visions Electronics",
    group: "Canadian electronics",
    mark: "V",
    description: "Audio, home theatre, and electronics",
    homepage: "https://www.visions.ca/",
  },
  {
    id: "staples-ca",
    name: "Staples Canada",
    group: "Canadian electronics",
    mark: "S",
    description: "Office tech, printers, and computers",
    homepage: "https://www.staples.ca/",
  },
  {
    id: "costco-ca",
    name: "Costco Canada",
    group: "Canadian electronics",
    mark: "C",
    description: "Electronics and member warehouse deals",
    homepage: "https://www.costco.ca/",
  },
  {
    id: "london-drugs",
    name: "London Drugs",
    group: "Canadian electronics",
    mark: "LD",
    description: "Computers, cameras, and consumer tech",
    homepage: "https://www.londondrugs.com/",
  },
  {
    id: "rogers",
    name: "Rogers",
    group: "Cellphones & mobile",
    mark: "R",
    description: "Phones, plans, and wireless service",
    homepage: "https://www.rogers.com/mobility/phones",
  },
  {
    id: "bell",
    name: "Bell",
    group: "Cellphones & mobile",
    mark: "B",
    description: "Phones, plans, and accessories",
    homepage: "https://www.bell.ca/Mobility/Smartphones_and_mobile_internet_devices",
  },
  {
    id: "telus",
    name: "TELUS",
    group: "Cellphones & mobile",
    mark: "T",
    description: "Phones and mobility plans",
    homepage: "https://www.telus.com/en/mobility/phones",
  },
  {
    id: "freedom-mobile",
    name: "Freedom Mobile",
    group: "Cellphones & mobile",
    mark: "F",
    description: "Phones and wireless plans",
    homepage: "https://www.freedommobile.ca/en-CA/devices",
  },
  {
    id: "mobile-klinik",
    name: "Mobile Klinik",
    group: "Cellphones & mobile",
    mark: "MK",
    description: "Certified pre-owned phones and repairs",
    homepage: "https://mobileklinik.ca/",
  },
  {
    id: "wirelesswave",
    name: "Wirelesswave",
    group: "Cellphones & mobile",
    mark: "W",
    description: "Phones and plans from Canadian carriers",
    homepage: "https://www.wirelesswave.ca/",
  },
]);

const SHOPPING_SEARCH_BUILDERS = Object.freeze({
  "amazon-ca": (query) => `https://www.amazon.ca/s?k=${encodeURIComponent(query)}`,
  aliexpress: (query) =>
    `https://www.aliexpress.com/w/wholesale-${encodeURIComponent(query)}.html`,
  alibaba: (query) =>
    `https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(query)}`,
  temu: (query) =>
    `https://www.temu.com/search_result.html?search_key=${encodeURIComponent(query)}`,
  "ebay-ca": (query) =>
    `https://www.ebay.ca/sch/i.html?_nkw=${encodeURIComponent(query)}`,
  "best-buy-ca": (query) =>
    `https://www.bestbuy.ca/en-ca/search?search=${encodeURIComponent(query)}`,
  "canada-computers": (query) =>
    `https://www.canadacomputers.com/en/search?query=${encodeURIComponent(query)}`,
  "memory-express": (query) =>
    `https://www.memoryexpress.com/Search/Products?Search=${encodeURIComponent(query)}`,
  "newegg-ca": (query) =>
    `https://www.newegg.ca/p/pl?d=${encodeURIComponent(query)}`,
  visions: (query) =>
    `https://www.visions.ca/search?query=${encodeURIComponent(query)}`,
  "staples-ca": (query) =>
    `https://www.staples.ca/search?query=${encodeURIComponent(query)}`,
  "costco-ca": (query) =>
    `https://www.costco.ca/CatalogSearch?keyword=${encodeURIComponent(query)}`,
  "london-drugs": (query) =>
    `https://www.londondrugs.com/search/?q=${encodeURIComponent(query)}`,
  rogers: () => "https://www.rogers.com/mobility/phones",
  bell: () => "https://www.bell.ca/Mobility/Smartphones_and_mobile_internet_devices",
  telus: () => "https://www.telus.com/en/mobility/phones",
  "freedom-mobile": () => "https://www.freedommobile.ca/en-CA/devices",
  "mobile-klinik": () => "https://mobileklinik.ca/",
  wirelesswave: () => "https://www.wirelesswave.ca/",
});

const APPROVED_EXTERNAL_HOSTS = new Set([
  "platform.openai.com",
  "aistudio.google.com",
  "console.anthropic.com",
  "ollama.com",
  ...SHOPPING_STORES.map((store) => new URL(store.homepage).hostname),
]);

function buildShoppingSearchUrl(storeId, query) {
  const store = SHOPPING_STORES.find((item) => item.id === storeId);
  const builder = SHOPPING_SEARCH_BUILDERS[storeId];
  if (!store || !builder) {
    throw new Error("Choose a supported shopping store.");
  }

  const normalizedQuery = String(query ?? "").trim().slice(0, 200);
  if (!normalizedQuery) {
    throw new Error("Enter a product or category to search.");
  }

  const result = new URL(builder(normalizedQuery));
  if (!isApprovedExternalUrl(result.href)) {
    throw new Error("The generated shopping search link is not approved.");
  }
  return result.href;
}

function isApprovedExternalUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    return false;
  }

  return url.protocol === "https:"
    && APPROVED_EXTERNAL_HOSTS.has(url.hostname.toLowerCase())
    && !url.username
    && !url.password
    && !url.port;
}

module.exports = {
  SHOPPING_STORES,
  buildShoppingSearchUrl,
  isApprovedExternalUrl,
};
