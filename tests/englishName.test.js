import { describe, it, expect } from 'vitest';
import { pinyin } from 'pinyin-pro';
import { englishName, formatCoverage, isLatinText, nameCoverage, needsWikidataLabel } from '../src/lib/englishName.js';

const toPinyin = (han) => pinyin(han, { toneType: 'none', type: 'array' });
const kept = (name) => ({ display: name, original: null });

describe('isLatinText', () => {
  it('is true for Latin text, ignoring digits, punctuation and zero-width characters', () => {
    expect(isLatinText('Nordkette')).toBe(true);
    expect(isLatinText('Ofterschwang/​Gunzesried')).toBe(true);
    expect(isLatinText('Žari')).toBe(true);
    expect(isLatinText('Les 2 Alpes')).toBe(true);
  });

  it('is false for other scripts, mixed text, no letters and non-strings', () => {
    expect(isLatinText('Уязы-Тау')).toBe(false);
    expect(isLatinText('万龙')).toBe(false);
    expect(isLatinText('Mtグランビュー')).toBe(false);
    expect(isLatinText('')).toBe(false);
    expect(isLatinText('123 -')).toBe(false);
    expect(isLatinText(null)).toBe(false);
  });
});

describe('englishName', () => {
  it('leaves Latin names (incl. zero-width space, diacritics) unchanged', () => {
    expect(englishName('Nordkette', 'AT')).toEqual(kept('Nordkette'));
    expect(englishName('Ofterschwang/​Gunzesried', 'DE')).toEqual(kept('Ofterschwang/​Gunzesried'));
    expect(englishName('  Ski centar Žari ', 'RS')).toEqual(kept('Ski centar Žari'));
    expect(englishName('Foo, Bar', 'AT')).toEqual(kept('Foo, Bar'));
  });

  it('returns an empty display for a blank name', () => {
    expect(englishName('   ')).toEqual({ display: '', original: null });
  });

  describe('(a) uses an existing Latin part', () => {
    it.each([
      ['Уязы-Тау (Uyazy-Tau)', 'RU', 'Uyazy-Tau', 'Уязы-Тау'],
      ['阿寒ロイヤルバレイ, Akan Royal Valley', 'JP', 'Akan Royal Valley', '阿寒ロイヤルバレイ'],
      ['Mt Grand View (Mtグランビュースキー場)', 'JP', 'Mt Grand View', 'Mtグランビュースキー場'],
      ['首钢滑雪大跳台, Big Air Shougang, Биг-эйр Шоген, 首鋼滑雪大跳台', 'CN', 'Big Air Shougang', '首钢滑雪大跳台'],
    ])('%s', (name, country, display, original) => {
      expect(englishName(name, country, { toPinyin })).toEqual({ display, original });
    });
  });

  describe('(b) Cyrillic and Greek', () => {
    it('Russian BGN/PCGN: transliterates, never translates', () => {
      expect(englishName('Уязы-Тау', 'RU')).toEqual({ display: 'Uyazy-Tau', original: 'Уязы-Тау' });
      expect(englishName('Горнолыжный комплекс Х', 'RU').display).toBe('Gornolyzhnyy kompleks Kh');
      expect(englishName('Щучье', 'RU').display).toBe('Shchuchye');
    });

    it('Russian е/ё: ye/yo at word start, after a vowel or after й/ъ/ь, otherwise e/o', () => {
      expect(englishName('Елово', 'RU').display).toBe('Yelovo');
      expect(englishName('Поесть', 'RU').display).toBe('Poyest');
      expect(englishName('Подъезд', 'RU').display).toBe('Podyezd');
      expect(englishName('Белая', 'RU').display).toBe('Belaya');
      expect(englishName('Ёлка Чёрная', 'RU').display).toBe('Yolka Chornaya');
    });

    it('Ukrainian national system', () => {
      expect(englishName('Горбова', 'UA')).toEqual({ display: 'Horbova', original: 'Горбова' });
      expect(englishName('Їжакевич', 'UA').display).toBe('Yizhakevych');
      expect(englishName('Київ', 'UA').display).toBe('Kyiv');
      expect(englishName('Євген Яремче', 'UA').display).toBe('Yevhen Yaremche');
      expect(englishName('Буковель', 'UA').display).toBe('Bukovel');
    });

    it('Serbian official Latin', () => {
      expect(englishName('Бојанине воде', 'RS')).toEqual({ display: 'Bojanine vode', original: 'Бојанине воде' });
      expect(englishName('Ски центар Жари', 'RS').display).toBe('Ski centar Žari');
      expect(englishName('Љубовија Ђердап Џеп', 'BA').display).toBe('Ljubovija Đerdap Džep');
    });

    it('Macedonian adds ѓ, ќ and ѕ', () => {
      expect(englishName('Ѓорѓе Ќуќ Ѕвезда', 'MK').display).toBe('Gjorgje Kjukj Dzvezda');
    });

    it('Bulgarian streamlined system', () => {
      expect(englishName('Пампорово', 'BG').display).toBe('Pamporovo');
      expect(englishName('Щъркел Хижа', 'BG').display).toBe('Shtarkel Hizha');
    });

    it('Greek ELOT 743 / BGN-style ASCII', () => {
      expect(englishName('Χιονοδρομικό Κέντρο Περτουλίου', 'GR')).toEqual({
        display: 'Chionodromiko Kentro Pertouliou',
        original: 'Χιονοδρομικό Κέντρο Περτουλίου',
      });
      expect(englishName('Μπάνσκο Ντάλα Αύρα', 'GR').display).toBe('Bansko Dala Avra');
      expect(englishName('Αγγελος Γκάβος Άγκυρα', 'GR').display).toBe('Angelos Gavos Angyra');
    });

    it('Kyrgyz (default table)', () => {
      expect(englishName('Сноутюбинг Супара', 'KG').display).toBe('Snoutyubing Supara');
      expect(englishName('Көк-Жайык', 'KG').display).toBe('Kok-Zhayyk');
    });

    it('keeps the original when a letter is in no table', () => {
      expect(englishName('Горбова ქ', 'RU')).toEqual(kept('Горбова ქ'));
      expect(englishName('Їжак', 'RU')).toEqual(kept('Їжак'));
    });
  });

  describe('(c) Chinese', () => {
    it('joins pinyin per run and applies the glossary', () => {
      expect(englishName('万龙滑雪场', 'CN', { toPinyin })).toEqual({
        display: 'Wanlong Ski Resort',
        original: '万龙滑雪场',
      });
      expect(englishName('长白山国际滑雪度假区', 'CN', { toPinyin }).display).toBe(
        'Changbaishan International Ski Resort',
      );
    });

    it("puts an apostrophe before a non-first syllable starting with a, o or e (Xi'an)", () => {
      expect(englishName('西安滑雪场', 'CN', { toPinyin }).display).toBe("Xi'an Ski Resort");
    });

    it('keeps the original without toPinyin', () => {
      expect(englishName('万龙滑雪场', 'CN')).toEqual(kept('万龙滑雪场'));
    });

    it('keeps the original on unsupported punctuation', () => {
      expect(englishName('万龙·滑雪场', 'CN', { toPinyin })).toEqual(kept('万龙·滑雪场'));
    });

    it('does not route JP Han through pinyin', () => {
      expect(englishName('祇園山', 'JP', { toPinyin })).toEqual(kept('祇園山'));
    });
  });

  describe('(d) Japanese and Korean', () => {
    it('a Latin Wikidata label wins', () => {
      expect(englishName('祇園山スキー場', 'JP', { wikidataLabel: ' Gionyama Ski Area ' })).toEqual({
        display: 'Gionyama Ski Area',
        original: '祇園山スキー場',
      });
    });

    it('ignores a non-Latin label', () => {
      expect(englishName('祇園山スキー場', 'JP', { wikidataLabel: '祇園山' })).toEqual(kept('祇園山スキー場'));
    });

    it('romanises kana runs and applies the glossary', () => {
      expect(englishName('たかつえスキー場', 'JP')).toEqual({
        display: 'Takatsue Ski Area',
        original: 'たかつえスキー場',
      });
      expect(englishName('グランデコスノーリゾート', 'JP').display).toBe('Gurandeko Snow Resort');
      expect(englishName('かっちゃん', 'JP').display).toBe('Katchan');
      expect(englishName('しんあい きょうと', 'JP').display).toBe("Shin'ai Kyouto");
      expect(englishName('ハッピー ファミリー', 'JP').display).toBe('Happi Famiri');
    });

    it('keeps kanji-only names and names with an unknown kanji', () => {
      expect(englishName('祇園山', 'JP')).toEqual(kept('祇園山'));
      expect(englishName('祇園山スキー場', 'JP')).toEqual(kept('祇園山スキー場'));
      expect(englishName('ほげ国際スキー場', 'JP').display).toBe('Hoge International Ski Area');
    });

    it('Korean Revised Romanization with liaison', () => {
      expect(englishName('비발디파크', 'KR')).toEqual({ display: 'Bibaldipakeu', original: '비발디파크' });
      expect(englishName('용평', 'KR').display).toBe('Yongpyeong');
      expect(englishName('산악', 'KR').display).toBe('Sanak');
      expect(englishName('알프스 별리', 'KR').display).toBe('Alpeuseu Byeolli');
    });
  });

  describe('(e) Persian / Arabic script', () => {
    it('uses a Latin label, otherwise keeps the original', () => {
      expect(englishName('پیست اسکی دیزین', 'IR', { wikidataLabel: 'Dizin Ski Resort' })).toEqual({
        display: 'Dizin Ski Resort',
        original: 'پیست اسکی دیزین',
      });
      expect(englishName('پیست اسکی دیزین', 'IR')).toEqual(kept('پیست اسکی دیزین'));
    });
  });

  it('keeps Georgian, Hebrew and Armenian', () => {
    expect(englishName('გუდაური', 'GE')).toEqual(kept('გუდაური'));
    expect(englishName('חרמון', 'IL')).toEqual(kept('חרמון'));
    expect(englishName('Ծաղկաձոր', 'AM')).toEqual(kept('Ծաղկաձոր'));
  });

  it('never throws on odd input', () => {
    const throwing = () => {
      throw new Error('boom');
    };
    for (const name of ['()', ',', '(', ')', '\ud800', 'a\udfffб', '(Уязы', 'Уязы)', '万\ud800', 'ー', 'っ']) {
      expect(() => englishName(name, 'RU')).not.toThrow();
      expect(() => englishName(name, 'JP', { toPinyin })).not.toThrow();
      expect(() => englishName(name, 'CN', { toPinyin: throwing })).not.toThrow();
    }
    expect(englishName('万龙', 'CN', { toPinyin: throwing })).toEqual(kept('万龙'));
    expect(englishName(undefined)).toEqual({ display: '', original: null });
  });
});

describe('needsWikidataLabel', () => {
  it('is true for JP Han, Kana, Hangul and Arabic script without a Latin part', () => {
    expect(needsWikidataLabel('祇園山', 'JP')).toBe(true);
    expect(needsWikidataLabel('たかつえ', 'JP')).toBe(true);
    expect(needsWikidataLabel('용평', 'KR')).toBe(true);
    expect(needsWikidataLabel('پیست اسکی دیزین', 'IR')).toBe(true);
  });

  it('is false for CN Han, Cyrillic and names with a Latin part', () => {
    expect(needsWikidataLabel('万龙滑雪场', 'CN')).toBe(false);
    expect(needsWikidataLabel('Уязы-Тау', 'RU')).toBe(false);
    expect(needsWikidataLabel('阿寒ロイヤルバレイ, Akan Royal Valley', 'JP')).toBe(false);
    expect(needsWikidataLabel('Nordkette', 'AT')).toBe(false);
  });
});

describe('nameCoverage / formatCoverage', () => {
  it('counts converted and kept names per country, sorted by count then code', () => {
    const coverage = nameCoverage([
      { name: 'Nordkette', country: 'AT' },
      { name: 'Uyazy-Tau', originalName: 'Уязы-Тау', country: 'RU' },
      { name: '祇園山', country: 'JP' },
      { name: '霧ヶ峰', country: 'JP' },
      { name: 'გუდაური', country: 'GE' },
      { name: 'חרמון' },
      { name: '万龙', country: 'CN' },
    ]);
    expect(coverage).toEqual({
      total: 7,
      converted: 1,
      keptNonLatin: 5,
      keptByCountry: { JP: 2, '??': 1, CN: 1, GE: 1 },
    });
    expect(Object.keys(coverage.keptByCountry)).toEqual(['JP', '??', 'CN', 'GE']);
    expect(formatCoverage(coverage)).toBe(
      'Names: 7 areas, 1 shown in English/Latin with the original kept, 5 kept in the original script\n' +
        'Kept non-Latin by country: JP 2, ?? 1, CN 1, GE 1',
    );
  });

  it('prints none when every name is Latin', () => {
    const coverage = nameCoverage([{ name: 'Nordkette', country: 'AT' }]);
    expect(coverage).toEqual({ total: 1, converted: 0, keptNonLatin: 0, keptByCountry: {} });
    expect(formatCoverage(coverage)).toMatch(/Kept non-Latin by country: none$/);
  });
});
