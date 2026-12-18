const { parseSpokenNumber, parseVoiceQuery, SUPPORTED_LANGUAGES } = require('../../services/voiceSearchService');

describe('Deterministic voice query parsing', () => {
  test('parses English product, price, unit, and sort filters', () => {
    const parsed = parseVoiceQuery({
      transcript: 'Show me organic seeds under 500 rupees per kg cheapest',
      language: 'en-US',
    });
    expect(parsed.language).toBe('en-US');
    expect(parsed.filters.category).toBe('Seeds');
    expect(parsed.filters.organic).toBe(true);
    expect(parsed.filters.maxPrice).toBe(500);
    expect(parsed.filters.unit).toBe('kg');
    expect(parsed.sort).toBe('price_asc');
    expect(parsed.requiresConfirmation).toBe(true);
    expect(parsed.actionsPerformed).toEqual([]);
    expect(parsed.confidence).toBeGreaterThan(0);
    expect(parsed.disclaimer).toMatch(/never places an order/i);
  });

  test('parses Tamil transcripts and detects the language', () => {
    const parsed = parseVoiceQuery({
      transcript: 'இயற்கை விதைகள் ஐநூறு ரூபாய்க்கு கீழ் கிலோ',
      language: 'ta-IN',
    });
    expect(parsed.language).toBe('ta-IN');
    expect(parsed.filters.category).toBe('Seeds');
    expect(parsed.filters.organic).toBe(true);
    expect(parsed.filters.unit).toBe('kg');
    expect(parsed.requiresConfirmation).toBe(true);
  });

  test('detects Tamil script when no language is supplied', () => {
    const parsed = parseVoiceQuery({ transcript: 'உரம் அருகில்' });
    expect(parsed.language).toBe('ta-IN');
    expect(parsed.filters.category).toBe('Fertilizers');
    expect(parsed.filters.nearMe).toBe(true);
  });

  test('parses spoken number words and numeric ranges', () => {
    expect(parseSpokenNumber('five')).toBe(5);
    expect(parseSpokenNumber('twenty five')).toBe(25);
    expect(parseSpokenNumber('one hundred twenty')).toBe(120);
    expect(parseSpokenNumber('two thousand five hundred')).toBe(2500);
    expect(parseSpokenNumber('இருபது')).toBe(20);

    const parsed = parseVoiceQuery({ transcript: 'fertilizer above 100 below 800' });
    expect(parsed.filters.minPrice).toBe(100);
    expect(parsed.filters.maxPrice).toBe(800);
    expect(parsed.filters.category).toBe('Fertilizers');
  });

  test('returns a safe empty result for blank speech', () => {
    const parsed = parseVoiceQuery({ transcript: '   ' });
    expect(parsed.confidence).toBe(0);
    expect(parsed.requiresConfirmation).toBe(true);
    expect(parsed.actionsPerformed).toEqual([]);
    expect(parsed.warnings[0]).toMatch(/No speech/i);
  });

  test('warns when Tamil is requested without Tamil script', () => {
    const parsed = parseVoiceQuery({ transcript: 'seeds', language: 'ta-IN' });
    expect(parsed.language).toBe('ta-IN');
    expect(parsed.warnings.some((warning) => /Tamil/i.test(warning))).toBe(true);
  });

  test('is deterministic for identical input', () => {
    const input = { transcript: 'tractor equipment under 5000', language: 'en' };
    expect(parseVoiceQuery(input)).toEqual(parseVoiceQuery(input));
  });

  test('exposes supported language identifiers', () => {
    expect(SUPPORTED_LANGUAGES).toEqual(['en-US', 'ta-IN', 'en', 'ta']);
  });
});
