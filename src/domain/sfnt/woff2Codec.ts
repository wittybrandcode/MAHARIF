type Woff2TransformFn = (buffer: ArrayBuffer | Uint8Array) => Promise<Uint8Array>;

export const WOFF2_SIGNATURE_BYTES = [0x77, 0x4f, 0x46, 0x32] as const;

function toUint8Array(input: Uint8Array | ArrayBuffer): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

/**
 * Checks whether binary bytes start with the WOFF 2.0 `wOF2` magic header (`0x774F4632`).
 */
export function isWoff2Magic(input: Uint8Array | ArrayBuffer): boolean {
  const bytes = toUint8Array(input);
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x77 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x32
  );
}

/**
 * Checks whether binary bytes start with a supported SFNT table directory signature
 * (`0x00010000` TrueType, `'OTTO'` CFF, `'true'`, or `'typ1'`).
 */
export function isSfntMagic(input: Uint8Array | ArrayBuffer): boolean {
  const bytes = toUint8Array(input);
  if (bytes.byteLength < 12) return false;
  const tag =
    (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
  return (
    tag === 0x00010000 ||
    tag === 0x4f54544f || // OTTO
    tag === 0x74727565 || // true
    tag === 0x74797031 // typ1
  );
}

function resolveWoff2ModuleFunctions(mod: unknown): {
  compress?: Woff2TransformFn;
  decompress?: Woff2TransformFn;
} {
  if (!mod || typeof mod !== 'object') return {};
  const record = mod as {
    compress?: unknown;
    decompress?: unknown;
    default?: unknown;
  };
  if (typeof record.compress === 'function' || typeof record.decompress === 'function') {
    return {
      compress: typeof record.compress === 'function' ? (record.compress as Woff2TransformFn) : undefined,
      decompress:
        typeof record.decompress === 'function' ? (record.decompress as Woff2TransformFn) : undefined,
    };
  }
  if (typeof record.default === 'function') {
    return { decompress: record.default as Woff2TransformFn };
  }
  if (record.default && typeof record.default === 'object') {
    return resolveWoff2ModuleFunctions(record.default);
  }
  return {};
}

let encoderLoaderPromise: Promise<Woff2TransformFn> | null = null;
let decoderLoaderPromise: Promise<Woff2TransformFn> | null = null;

async function loadWoff2Compress(): Promise<Woff2TransformFn> {
  if (!encoderLoaderPromise) {
    encoderLoaderPromise = import('woff2-encoder')
      .then((mod) => {
        const { compress } = resolveWoff2ModuleFunctions(mod);
        if (!compress) {
          throw new Error('WOFF2 encoder module does not expose compress().');
        }
        return compress;
      })
      .catch((err) => {
        encoderLoaderPromise = null;
        throw err;
      });
  }
  return encoderLoaderPromise;
}

async function loadWoff2Decompress(): Promise<Woff2TransformFn> {
  if (!decoderLoaderPromise) {
    decoderLoaderPromise = import('woff2-encoder/decompress')
      .then((mod) => {
        const { decompress } = resolveWoff2ModuleFunctions(mod);
        if (!decompress) {
          throw new Error('WOFF2 decoder module does not expose decompress().');
        }
        return decompress;
      })
      .catch((err) => {
        decoderLoaderPromise = null;
        throw err;
      });
  }
  return decoderLoaderPromise;
}

/**
 * Lazy-loads the WOFF2 Brotli WASM encoder and compresses an SFNT font binary
 * (TrueType `.ttf` recommended for smallest Brotli output, or `.otf`) into WOFF 2.0 (`wOF2`).
 */
export async function encodeWoff2FromSfnt(
  sfntBytes: Uint8Array | ArrayBuffer,
): Promise<Uint8Array> {
  const bytes = toUint8Array(sfntBytes);
  if (bytes.byteLength === 0) {
    throw new Error('Cannot encode empty buffer to WOFF2.');
  }
  if (!isSfntMagic(bytes)) {
    throw new Error('Invalid SFNT header: expected TrueType or OpenType CFF bytes before WOFF2 encoding.');
  }

  const compress = await loadWoff2Compress();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const encoded = await compress(copy);

  if (!isWoff2Magic(encoded)) {
    throw new Error('WOFF2 encoder did not produce a valid wOF2 header.');
  }
  return encoded instanceof Uint8Array ? encoded : new Uint8Array(encoded);
}

/**
 * Lazy-loads the lightweight WOFF2 Brotli WASM decompressor and unpacks a `.woff2`
 * binary back into a standard SFNT container (`ArrayBuffer`-backed `Uint8Array`).
 */
export async function decodeWoff2ToSfnt(
  woff2Bytes: Uint8Array | ArrayBuffer,
): Promise<Uint8Array> {
  const bytes = toUint8Array(woff2Bytes);
  if (bytes.byteLength < 48 || !isWoff2Magic(bytes)) {
    throw new Error('Invalid WOFF2 font file: missing wOF2 signature.');
  }

  const decompress = await loadWoff2Decompress();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const decoded = await decompress(copy);
  const sfnt = decoded instanceof Uint8Array ? decoded : new Uint8Array(decoded);

  if (!isSfntMagic(sfnt)) {
    throw new Error('WOFF2 decompression succeeded, but output is not a valid SFNT container.');
  }
  return sfnt;
}
