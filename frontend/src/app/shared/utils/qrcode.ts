import type { QRCodeToDataURLOptions } from 'qrcode';

type QrCodeRuntime = typeof import('qrcode') & {
  default?: typeof import('qrcode');
};

export async function toQrDataUrl(
  value: string,
  options: QRCodeToDataURLOptions = {},
): Promise<string> {
  const module = (await import('qrcode')) as QrCodeRuntime;
  const runtime = module.default ?? module;
  return runtime.toDataURL(value, options);
}
