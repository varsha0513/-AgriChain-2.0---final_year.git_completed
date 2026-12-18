const SUPPORTED_LANGUAGES = ['en-US', 'ta-IN', 'en', 'ta'];

const NUMBER_WORDS = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
  thousand: 1000,
  ஒன்று: 1,
  இரண்டு: 2,
  மூன்று: 3,
  நான்கு: 4,
  ஐந்து: 5,
  ஆறு: 6,
  ஏழு: 7,
  எட்டு: 8,
  ஒன்பது: 9,
  பத்து: 10,
  இருபது: 20,
  முப்பது: 30,
  நாற்பது: 40,
  ஐம்பது: 50,
  நூறு: 100,
  ஆயிரம்: 1000,
};

const CATEGORY_KEYWORDS = {
  Seeds: ['seed', 'seeds', 'விதை', 'விதைகள்'],
  Fertilizers: ['fertilizer', 'fertiliser', 'manure', 'உரம்', 'உரங்கள்'],
  Pesticides: ['pesticide', 'insecticide', 'பூச்சிக்கொல்லி', 'பூச்சி மருந்து'],
  Equipment: ['equipment', 'tractor', 'tool', 'machine', 'கருவி', 'இயந்திரம்', 'டிராக்டர்'],
  Other: ['other', 'மற்றவை'],
};

const ORGANIC_KEYWORDS = ['organic', 'இயற்கை', 'ஆர்கானிக்'];
const NEAR_ME_KEYWORDS = ['near me', 'nearby', 'close by', 'அருகில்', 'அருகிலுள்ள'];
const CHEAPEST_KEYWORDS = ['cheapest', 'lowest price', 'least expensive', 'மலிவான', 'குறைந்த விலை'];
const NEWEST_KEYWORDS = ['newest', 'latest', 'புதிய'];
const PRICE_CURRENCY = ['₹', 'rs', 'rupees', 'rupee', 'ரூபாய்', 'ரூபா'];

const UNIT_KEYWORDS = {
  kg: ['kg', 'kilogram', 'kilograms', 'கிலோ', 'கிலோகிராம்'],
  tons: ['ton', 'tons', 'tonne', 'tonnes', 'டன்', 'டன் அளவு'],
  pieces: ['piece', 'pieces', 'packet', 'packets', 'பாக்கெட்', 'துண்டு'],
  liters: ['liter', 'liters', 'litre', 'litres', 'லிட்டர்'],
  bag: ['bag', 'bags', 'மூட்டை', 'பை'],
};

const normalizeText = (value) =>
  String(value || '')
    .normalize('NFKC')
    .replace(/[.,!?;:"'`()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const parseSpokenNumber = (value) => {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const words = text.split(/\s+/);
  let total = 0;
  let current = 0;
  let matched = false;
  for (const word of words) {
    if (word === 'and') continue;
    const number = NUMBER_WORDS[word];
    if (number === undefined) continue;
    matched = true;
    if (number === 1000) {
      current = (current || 1) * 1000;
      total += current;
      current = 0;
    } else if (number === 100) {
      current = (current || 1) * 100;
    } else {
      current += number;
    }
  }
  return matched ? total + current : null;
};

const findUnit = (text) => {
  for (const [unit, keywords] of Object.entries(UNIT_KEYWORDS)) {
    for (const keyword of keywords) {
      if (text.includes(keyword)) return { unit, keyword };
    }
  }
  return null;
};

const detectLanguage = (language, transcript) => {
  const normalized = String(language || '').trim();
  if (SUPPORTED_LANGUAGES.includes(normalized)) {
    return normalized.startsWith('ta') ? 'ta-IN' : 'en-US';
  }
  const tamilPattern = /[\u0B80-\u0BFF]/;
  return tamilPattern.test(transcript) ? 'ta-IN' : 'en-US';
};

const parseVoiceQuery = (input = {}) => {
  const originalTranscript = String(input.transcript || '').slice(0, 500);
  const language = detectLanguage(input.language, originalTranscript);
  const text = normalizeText(originalTranscript).toLowerCase();
  const warnings = [];
  const matchedKeywords = [];

  if (!text) {
    return {
      language,
      transcript: originalTranscript,
      normalizedTranscript: '',
      filters: {},
      sort: 'relevance',
      confidence: 0,
      requiresConfirmation: true,
      actionsPerformed: [],
      warnings: ['No speech was recognized. Speak again or type a search query.'],
      matchedKeywords,
    };
  }

  let category = null;
  for (const [name, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    const keyword = keywords.find((entry) => text.includes(entry));
    if (keyword) {
      category = name;
      matchedKeywords.push(keyword);
      break;
    }
  }

  const organicKeyword = ORGANIC_KEYWORDS.find((entry) => text.includes(entry));
  if (organicKeyword) matchedKeywords.push(organicKeyword);

  const nearMeKeyword = NEAR_ME_KEYWORDS.find((entry) => text.includes(entry));
  if (nearMeKeyword) matchedKeywords.push(nearMeKeyword);

  let maxPrice = null;
  let minPrice = null;
  const priceMatch = text.match(
    /(?:under|below|less than|max(?:imum)?|upto|up to|குறைவாக|கீழ்|வரை)\s*(?:₹|rs\.?|rupees?|ரூபாய்)?\s*([\d\s]+)/i
  );
  if (priceMatch) {
    maxPrice = parseSpokenNumber(priceMatch[1]);
    if (maxPrice !== null) matchedKeywords.push(priceMatch[0].trim());
  }
  const aboveMatch = text.match(
    /(?:above|over|more than|min(?:imum)?|மேல்|அதிகமாக)\s*(?:₹|rs\.?|rupees?|ரூபாய்)?\s*([\d\s]+)/i
  );
  if (aboveMatch) {
    minPrice = parseSpokenNumber(aboveMatch[1]);
    if (minPrice !== null) matchedKeywords.push(aboveMatch[0].trim());
  }
  if (maxPrice === null) {
    const currencyFirst = text.match(/(?:₹|rs\.?|rupees?|ரூபாய்)\s*([\d\s]+)/i);
    if (currencyFirst) {
      maxPrice = parseSpokenNumber(currencyFirst[1]);
      if (maxPrice !== null) matchedKeywords.push(currencyFirst[0].trim());
    }
  }
  if (maxPrice !== null && minPrice !== null && minPrice > maxPrice) {
    warnings.push('The minimum price is higher than the maximum price; both filters were kept as spoken.');
  }

  const unitMatch = findUnit(text);
  let quantity = null;
  if (unitMatch) {
    matchedKeywords.push(unitMatch.keyword);
    const quantityMatch = text.match(
      new RegExp(`([\\d\\s]+|[a-z\\u0B80-\\u0BFF ]+?)\\s*${unitMatch.keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
    );
    if (quantityMatch) {
      quantity = parseSpokenNumber(quantityMatch[1]);
      if (quantity !== null) matchedKeywords.push(quantityMatch[0].trim());
    }
  }

  let sort = 'relevance';
  if (CHEAPEST_KEYWORDS.some((entry) => text.includes(entry))) {
    sort = 'price_asc';
    matchedKeywords.push(CHEAPEST_KEYWORDS.find((entry) => text.includes(entry)));
  } else if (NEWEST_KEYWORDS.some((entry) => text.includes(entry))) {
    sort = 'newest';
    matchedKeywords.push(NEWEST_KEYWORDS.find((entry) => text.includes(entry)));
  }

  let freeText = text;
  for (const keyword of matchedKeywords.filter(Boolean)) {
    if (PRICE_CURRENCY.some((currency) => keyword === currency)) continue;
    freeText = freeText.replace(keyword, ' ');
  }
  freeText = freeText
    .replace(/\b(?:find|show|search|buy|get|please|for|me|i want|need|some|the|a|an)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!category && !freeText && !organicKeyword && maxPrice === null && minPrice === null && !unitMatch) {
    warnings.push('The spoken query did not contain a product, category, or price filter.');
  }
  if (language === 'ta-IN' && !/[\u0B80-\u0BFF]/.test(originalTranscript)) {
    warnings.push('Tamil was requested but the transcript does not contain Tamil script.');
  }
  if (/microwave|oven|furniture|car\b|phone|laptop/i.test(text)) {
    warnings.push('This marketplace lists agricultural inputs only. The query may not match available categories.');
  }

  const filterCount = [
    category,
    organicKeyword,
    maxPrice,
    minPrice,
    unitMatch,
    nearMeKeyword,
    freeText,
  ].filter((value) => value !== null && value !== undefined && value !== false && value !== '').length;
  const confidence = Math.min(1, Math.round((filterCount / 5) * 100) / 100);

  return {
    language,
    transcript: originalTranscript,
    normalizedTranscript: text,
    filters: {
      category,
      organic: Boolean(organicKeyword),
      minPrice,
      maxPrice,
      quantity,
      unit: unitMatch?.unit || null,
      nearMe: Boolean(nearMeKeyword),
      text: freeText,
    },
    sort,
    confidence,
    requiresConfirmation: true,
    actionsPerformed: [],
    warnings,
    matchedKeywords: [...new Set(matchedKeywords.filter(Boolean))],
    disclaimer:
      'Voice input is parsed on the server with deterministic keyword rules. It never places an order, transfers funds, accepts a loan, or signs a transaction. Review the filters before searching.',
  };
};

module.exports = {
  SUPPORTED_LANGUAGES,
  CATEGORY_KEYWORDS,
  UNIT_KEYWORDS,
  parseSpokenNumber,
  parseVoiceQuery,
};
