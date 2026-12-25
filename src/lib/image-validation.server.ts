const imageDataUrlPattern = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export function isValidImageDataUrl(value: string, maximumBytes: number): boolean {
  const maximumDataUrlLength = Math.ceil((maximumBytes * 4) / 3) + 64;
  if (value.length > maximumDataUrlLength) return false;
  const match = imageDataUrlPattern.exec(value);
  if (!match) return false;

  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0 || bytes.length > maximumBytes) return false;
  return (
    (match[1] === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    (match[1] === "image/png" &&
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (match[1] === "image/webp" &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP")
  );
}
