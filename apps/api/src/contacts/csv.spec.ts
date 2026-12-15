import { it, expect } from 'vitest';
import { csvCell, readClients } from './csv.js';
const parse = (s: string) =>
  readClients(Buffer.from('name,email,phone\r\n' + s));
it('handles quoted names and international numbers', () => {
  expect(parse('"A, B",A@example.org,+351123456789').rows[0]).toEqual({
    name: 'A, B',
    email: 'a@example.org',
    phone: '+351123456789',
  });
  expect(csvCell(' =1+1')).toBe('"\' =1+1"');
});
it('reports duplicates, malformed fields and formula attempts', () => {
  expect(
    parse(
      'A,,1234567\nB,,1234567\n=2,,1234568\nBad,not-an-email,1234569\n"open,,1234567',
    ).errors.map((x) => x.line),
  ).toEqual([3, 4, 5, 6]);
  expect(() => parse('A,,1234567\n'.repeat(501))).toThrow();
  expect(() => readClients(Buffer.from([255]))).toThrow();
  expect(() => readClients(Buffer.alloc(262145))).toThrow();
});
