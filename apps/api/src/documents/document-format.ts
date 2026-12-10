export function isPdf(content: Buffer) {
  return content.length >= 5 && content.toString('ascii', 0, 5) === '%PDF-';
}
