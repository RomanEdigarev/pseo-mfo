import { domainToASCII } from 'node:url';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  normalizeDomainList,
  normalizeInn,
  normalizeSearchText,
  parseCbrDate,
  toUnicodeDomain,
} from '../normalize';
import { parseBlacklistXmlBuffer } from '../parse-blacklist-xml';
import { parseMfoXlsxBuffer } from '../parse-mfo-xlsx';
import { validateSyncThresholds } from '../../../../scripts/seo/sync-cbr-mfo';

function encodeWindows1251(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code >= 0x0410 && code <= 0x044f) {
      bytes.push(code - 0x0410 + 0xc0);
    } else if (code === 0x0401) {
      bytes.push(0xa8); // Ё
    } else if (code === 0x0451) {
      bytes.push(0xb8); // ё
    } else {
      bytes.push(0x3f); // '?'
    }
  }
  return new Uint8Array(bytes);
}

describe('CBR normalization helpers', () => {
  it('normalizes domains, punycode .рф, shared platforms, tilda.ws subdomains, and filters placeholders', () => {
    const empty = normalizeDomainList('нет; отсутствует, - , не имеет, словобезточки');
    expect(empty).toEqual({ domains: [], etld1: [], socialHandles: [] });

    const mixed = normalizeDomainList(
      'https://www.Займер.рф/loan/, lk.migcredit.ru; t.me/ScamZaim, https://vk.com/club12345/, https://bad-clone.tilda.ws/page, https://tilda.ws, ok.ru/group/999, taplink.cc/kreditpro, wa.me/79001112233, bit.ly/3xyz',
    );

    const zaymerPunycode = domainToASCII('займер.рф');
    expect(mixed.domains).toContain(zaymerPunycode);
    expect(mixed.domains).toContain('lk.migcredit.ru');
    expect(mixed.domains).toContain('bad-clone.tilda.ws');
    expect(mixed.domains).not.toContain('t.me');
    expect(mixed.domains).not.toContain('vk.com');
    expect(mixed.domains).not.toContain('ok.ru');
    expect(mixed.domains).not.toContain('tilda.ws');
    expect(mixed.domains).not.toContain('taplink.cc');
    expect(mixed.domains).not.toContain('wa.me');
    expect(mixed.domains).not.toContain('bit.ly');

    expect(mixed.etld1).toContain(zaymerPunycode);
    expect(mixed.etld1).toContain('migcredit.ru');
    expect(mixed.etld1).not.toContain('tilda.ws');
    expect(mixed.etld1).not.toContain('vk.com');
    expect(mixed.etld1).not.toContain('t.me');

    expect(mixed.socialHandles).toEqual(
      expect.arrayContaining([
        't.me/scamzaim',
        'vk.com/club12345',
        'ok.ru/group/999',
        'taplink.cc/kreditpro',
        'wa.me/79001112233',
        'bit.ly/3xyz',
      ]),
    );

    expect(toUnicodeDomain(zaymerPunycode)).toBe('займер.рф');
  });

  it('normalizes INN leading zeros, dates, and search text', () => {
    expect(normalizeInn(278123456)).toBe('0278123456');
    expect(normalizeInn('7325 081 622')).toBe('7325081622');
    expect(parseCbrDate('01.03.2027')).toBe('2027-03-01');
    expect(parseCbrDate(44927)).toBe('2023-01-01');
    expect(parseCbrDate('2026-12-28T17:26:42.067')).toBe('2026-12-28');
    expect(normalizeSearchText('ООО МФК «Лёгкие Деньги»')).toBe('легкие деньги');
  });
});

describe('parseMfoXlsxBuffer', () => {
  it('parses active MFK/MKK and excluded sheets dynamically, handles spaces/IDN/Excel dates, and prioritizes active over excluded', async () => {
    const workbook = new ExcelJS.Workbook();

    // Sheet 1: Действующие (header at Row 5, like live CBR file)
    const activeSheet = workbook.addWorksheet('Действующие');
    activeSheet.addRow(['Государственный реестр микрофинансовых организаций']);
    activeSheet.addRow(['Дата формирования: 29.12.2026']);
    activeSheet.addRow([]);
    activeSheet.addRow([]);
    activeSheet.addRow([
      '№ п/п',
      'Регистрационный номер записи',
      'Дата внесения сведений о юридическом лице в государственный реестр микрофинансовых организаций',
      'Вид микрофинансовой организации',
      'Основной государственный регистрационный номер',
      'Идентификационный номер налогоплательщика',
      'Полное наименование',
      'Сокращенное наименование',
      'Адрес, указанный в едином государственном реестре юридических лиц',
      'Адреса официальных сайтов в информационно-телекоммуникационной сети "Интернет"',
      'Номер контактного телефона',
      'Адрес электронной почты',
    ]);
    activeSheet.addRow([
      1,
      '211 0573 000002',
      '08.07.2011',
      'Микрофинансовая компания',
      '1087325005899',
      '7325081622',
      'Общество с ограниченной ответственностью Микрофинансовая компания «Быстроденьги»',
      'ООО МФК «Быстроденьги»',
      'г. Москва, ул. Тестовая, д. 1',
      'https://www.bistrodengi.ru, https://быстроденьги.рф/',
      '+7 (800) 700-43-44',
      'info@bistrodengi.ru',
    ]);
    activeSheet.addRow([
      2,
      '2203045009999',
      44927, // Excel serial date 2023-01-01
      'Микрокредитная компания',
      '1227700123456',
      278123456, // numeric 9 digits -> leading zero restored
      'Общество с ограниченной ответственностью Микрокредитная компания «Северный Кредит»',
      'ООО МКК «Северный Кредит»',
      'г. Уфа, ул. Ленина, д. 10',
      'https://lk.sever-credit.ru; нет',
      '+7 (347) 200-00-00',
      'mail@sever-credit.ru',
    ]);

    // Sheet 2: Исключенные (header at Row 3, no websites/phone/email columns)
    const excludedSheet = workbook.addWorksheet('Исключенные');
    excludedSheet.addRow(['Исключённые организации']);
    excludedSheet.addRow([]);
    excludedSheet.addRow([
      '№ п/п',
      'Регистрационный номер записи',
      'Дата внесения сведений о юридическом лице в государственный реестр микрофинансовых организаций',
      'Дата внесения Банком России записи об исключении сведений о юридическом лице из государственного реестра микрофинансовых организаций',
      'Вид микрофинансовой организации',
      'Основной государственный регистрационный номер',
      'Идентификационный номер налогоплательщика',
      'Полное наименование',
      'Сокращенное наименование',
      'Адрес, указанный в едином государственном реестре юридических лиц',
    ]);
    // Duplicate of active regNumber -> must NOT overwrite active row
    excludedSheet.addRow([
      1,
      '2110573000002',
      '08.07.2011',
      '10.01.2020',
      'Микрофинансовая компания',
      '1087325005899',
      '7325081622',
      'ООО МФК «Быстроденьги»',
      'ООО МФК «Быстроденьги»',
      'г. Москва',
    ]);
    // Genuinely excluded MFO
    excludedSheet.addRow([
      2,
      '651403045005111',
      '14.04.2014',
      '15.05.2025',
      'Микрокредитная компания',
      '1147746001122',
      '7701999888',
      'Общество с ограниченной ответственностью Микрокредитная компания «Старый Займ»',
      'ООО МКК «Старый Займ»',
      'г. Москва, ул. Архивная, д. 5',
    ]);

    const buffer = await workbook.xlsx.writeBuffer();
    const parsed = await parseMfoXlsxBuffer(new Uint8Array(buffer as ArrayBuffer));

    expect(parsed.sheetsProcessed).toEqual(['Действующие', 'Исключенные']);
    expect(parsed.activeCount).toBe(2);
    expect(parsed.activeMfkCount).toBe(1);
    expect(parsed.activeMkkCount).toBe(1);
    expect(parsed.excludedCount).toBe(1);

    const mfk = parsed.rows.find((r) => r.regNumber === '2110573000002');
    expect(mfk).toBeDefined();
    expect(mfk?.status).toBe('active');
    expect(mfk?.mfoType).toBe('mfk');
    expect(mfk?.registeredAt).toBe('2011-07-08');
    expect(mfk?.excludedAt).toBeNull();
    const bistroRf = domainToASCII('быстроденьги.рф');
    expect(mfk?.officialDomains).toEqual(['bistrodengi.ru', bistroRf]);
    expect(mfk?.officialEtld1).toEqual(['bistrodengi.ru', bistroRf]);

    const mkk = parsed.rows.find((r) => r.regNumber === '2203045009999');
    expect(mkk).toBeDefined();
    expect(mkk?.mfoType).toBe('mkk');
    expect(mkk?.inn).toBe('0278123456');
    expect(mkk?.registeredAt).toBe('2023-01-01');
    expect(mkk?.officialDomains).toEqual(['lk.sever-credit.ru']);
    expect(mkk?.officialEtld1).toEqual(['sever-credit.ru']);

    const excluded = parsed.rows.find((r) => r.regNumber === '651403045005111');
    expect(excluded).toBeDefined();
    expect(excluded?.status).toBe('excluded');
    expect(excluded?.excludedAt).toBe('2025-05-15');
    expect(excluded?.officialDomains).toEqual([]);
  });
});

describe('parseBlacklistXmlBuffer & sync threshold guardrails', () => {
  it('parses UTF-8 XML with BOM, extracts social_handles without platform roots, and retains liquidated entries', () => {
    const xml = `\uFEFF<?xml version="1.0" encoding="utf-8"?>
<BlackList>
  <RC>
    <Id>1001</Id>
    <DT>2026-11-15T00:00:00</DT>
    <Name>Нелегальный Кредитор «КэшПро»</Name>
    <INN>7700112233</INN>
    <ADDR>г. Москва, ул. Теневая, д. 2</ADDR>
    <Site>https://cashpro-bad.ru, https://t.me/cashpro_official, vk.com/cashpro_club</Site>
    <Sign>Признаки нелегального кредитора</Sign>
    <Closed>False</Closed>
    <DateUpdate>2026-12-20T10:15:00</DateUpdate>
  </RC>
  <RC>
    <Id>1002</Id>
    <DT>2025-03-10T00:00:00</DT>
    <Name>ООО «Пирамида-Плюс»</Name>
    <Site>https://piramida-old.ru</Site>
    <Sign>Признаки «финансовой пирамиды»</Sign>
    <Closed>True</Closed>
  </RC>
  <RC>
    <Id>1003</Id>
    <DT>2024-06-01T00:00:00</DT>
    <Name>Проект «Ликвид-Займ»</Name>
    <Site>https://likvid-zaim.ru</Site>
    <Sign>Признаки нелегального кредитора</Sign>
    <isLikvid>true</isLikvid>
  </RC>
</BlackList>`;

    const result = parseBlacklistXmlBuffer(new TextEncoder().encode(xml));
    expect(result.encoding).toBe('utf-8');
    expect(result.rows).toHaveLength(3);
    expect(result.liquidatedCount).toBe(2);

    const first = result.rows.find((r) => r.externalId === '1001');
    expect(first?.inn).toBe('7700112233');
    expect(first?.domains).toEqual(['cashpro-bad.ru']);
    expect(first?.socialHandles).toEqual(['t.me/cashpro_official', 'vk.com/cashpro_club']);
    expect(first?.isLiquidated).toBe(false);
    expect(first?.addedAt).toBe('2026-11-15');
    expect(first?.sourceUpdatedAt).toBe('2026-12-20');

    // Both <Closed>True</Closed> and <isLikvid>true</isLikvid> must remain in rows
    expect(result.rows.find((r) => r.externalId === '1002')?.isLiquidated).toBe(true);
    expect(result.rows.find((r) => r.externalId === '1003')?.isLiquidated).toBe(true);
  });

  it('decodes windows-1251 XML feeds accurately', () => {
    const xmlStr = `<?xml version="1.0" encoding="windows-1251"?>
<BlackList>
  <RC>
    <Id>2001</Id>
    <DT>2026-09-01</DT>
    <Name>Черный Кредитор</Name>
    <Site>https://black-creditor.ru</Site>
    <Sign>Признаки нелегального кредитора</Sign>
  </RC>
</BlackList>`;
    const bytes = encodeWindows1251(xmlStr);
    const result = parseBlacklistXmlBuffer(bytes);
    expect(result.encoding).toBe('windows-1251');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.name).toBe('Черный Кредитор');
    expect(result.rows[0]?.signs).toEqual(['Признаки нелегального кредитора']);
  });

  it('blocks sync when either feed falls below minimum safety thresholds', () => {
    expect(validateSyncThresholds(499, 25_000).ok).toBe(false);
    expect(validateSyncThresholds(10_000, 999).ok).toBe(false);
    expect(validateSyncThresholds(0, 0).ok).toBe(false);
    expect(validateSyncThresholds(10_300, 28_500)).toEqual({ ok: true });
  });
});
