export const maxPdfBytes = 3 * 1024 * 1024;
export function checkPdf(bytes) {
  if (!bytes.length || bytes.length > maxPdfBytes) throw Error("Choose a PDF up to 3 MB.");
  const text = new TextDecoder("latin1").decode(bytes);
  if (!/^%PDF-(1\.[0-7]|2\.0)/.test(text) || !/%%EOF\s*$/.test(text) || !/\/Type\s*\/Page\b/.test(text)) {
    throw Error("Choose a readable PDF. Try printing your document to a new PDF first.");
  }
  // Reject active content and encrypted or packed objects we cannot inspect here.
  const names = text.replace(/#([0-9a-f]{2})/gi, (_, code) => String.fromCharCode(parseInt(code,16)));
  if (/\/(?:Encrypt|ObjStm|JS|JavaScript|EmbeddedFiles?|Launch|RichMedia|XFA|SubmitForm|ImportData|AA|GoToR)\b/i.test(names)) {
    throw Error("Use a simple, unlocked PDF. Try Print and then Save as PDF to remove interactive features.");
  }
}
export function decodePdf(data) {
  if (typeof data !== "string" || data.length > Math.ceil(maxPdfBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw Error("Invalid PDF. Re-select your CV.");
  }
  const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
  checkPdf(bytes);
  return bytes;
}
