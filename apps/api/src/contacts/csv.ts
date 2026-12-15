import { BadRequestException } from '@nestjs/common';
import { isEmail } from 'class-validator';

export type ClientRow = { name: string; email: string; phone: string };
function parseLine(line: string) {
  const fields: string[] = [];
  let value = '',
    quoted = false,
    closed = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (line[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === ',') {
      fields.push(value.trim());
      value = '';
      closed = false;
    } else if (closed) return null;
    else if (c === '"') {
      if (value) return null;
      quoted = true;
    } else value += c;
  }
  if (quoted) return null;
  fields.push(value.trim());
  return fields;
}
export function csvCell(value: string | null) {
  const text = (value ?? '').replace(/\p{Cc}/gu, ' ');
  const prefix = /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(text) ? "'" : '';
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}
export function readClients(content: Buffer) {
  if (!content.length || content.length > 262144)
    throw new BadRequestException('CSV size');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    throw new BadRequestException('UTF-8 required');
  }
  const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  if (
    lines.shift() !== 'name,email,phone' ||
    !lines.length ||
    lines.length > 500
  )
    throw new BadRequestException('Use name,email,phone and 1-500 rows');
  const rows: ClientRow[] = [],
    errors: { line: number; reason: string }[] = [];
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const fields = parseLine(line);
    const [name = '', address = '', number = ''] = fields ?? [];
    const email = address.toLowerCase(),
      phone = number.replace(/^'(?=\+\d)/, '');
    const keys = [email, phone.replace(/\D/g, '')].filter(Boolean);
    let reason = '';
    if (
      fields?.length !== 3 ||
      !name ||
      name.length > 120 ||
      /[\p{Cc}\p{Cf}]/u.test(line) ||
      /^[=+\-@＝＋－＠]/u.test(name) ||
      /^[=+\-@]/.test(email)
    )
      reason = 'invalid row';
    else if (email && (!isEmail(email) || email.length > 254))
      reason = 'invalid email';
    else if (!/^\+?[0-9]{7,15}$/.test(phone)) reason = 'invalid phone';
    else if (keys.some((key) => seen.has(key))) reason = 'duplicate';
    if (reason) errors.push({ line: index + 2, reason });
    else {
      keys.forEach((k) => seen.add(k));
      rows.push({ name, email, phone });
    }
  }
  return { rows, errors };
}
