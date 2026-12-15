import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import type { IncomingMessage } from 'node:http';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { HttpError } from '../errors.js';

export interface SkillSourceFetcher {
  fetch(url: string): Promise<string>;
}

export interface SkillSourceFetcherOptions {
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 64 * 1024;
const MAX_SKILL_BODY_CHARS = 8192;

const blockedAddresses = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blockedAddresses.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['2001:db8::', 32],
  ['64:ff9b::', 96],
] as const) {
  blockedAddresses.addSubnet(network, prefix, 'ipv6');
}

const isBlockedAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return blockedAddresses.check(address, 'ipv4');
  if (family === 6) {
    if (address.toLowerCase().startsWith('::ffff:')) return true;
    return blockedAddresses.check(address, 'ipv6');
  }
  return true;
};

const parseSourceUrl = (value: string): URL => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError('VALIDATION', 'Skill source URL is invalid');
  }
  if (url.protocol !== 'https:') throw new HttpError('VALIDATION', 'Skill source URL must use https');
  if (url.hostname === '') throw new HttpError('VALIDATION', 'Skill source URL has no host');
  if (url.username !== '' || url.password !== '') {
    throw new HttpError('VALIDATION', 'Skill source URL must not contain credentials');
  }
  if (url.port !== '') throw new HttpError('VALIDATION', 'Skill source URL must use the default port');
  return url;
};

const lookupFor = (addresses: readonly LookupAddress[]): LookupFunction => {
  return (_hostname, options, callback) => {
    if (options.all === true) {
      callback(null, [...addresses]);
      return;
    }
    const [first] = addresses;
    if (first === undefined) {
      callback(new Error('no address'), '');
      return;
    }
    callback(null, first.address, first.family);
  };
};

const fetchText = async (
  url: URL,
  addresses: readonly LookupAddress[],
  timeoutMs: number,
  maxBytes: number,
): Promise<string> => {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        headers: {
          accept: 'text/markdown, text/plain;q=0.9, application/octet-stream;q=0.5',
          'user-agent': 'intentra-skill-source',
        },
        lookup: lookupFor(addresses),
        signal: AbortSignal.timeout(timeoutMs),
      },
      resolve,
    );
    req.on('error', reject);
    req.end();
  });
  if (response.statusCode !== 200) {
    response.resume();
    throw new HttpError('UPSTREAM_FAILED', `Skill source responded with ${response.statusCode ?? 'no status'}`);
  }
  const contentType = String(response.headers['content-type'] ?? '').toLowerCase();
  if (contentType.startsWith('text/html')) {
    response.resume();
    throw new HttpError('UPSTREAM_FAILED', 'Skill source returned HTML instead of markdown');
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    bytes += buffer.length;
    if (bytes > maxBytes) {
      response.destroy();
      throw new HttpError('UPSTREAM_FAILED', 'Skill source exceeds the size limit');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
};

export function parseSkillSourceDocument(raw: string): string {
  let body = raw.replace(/^\uFEFF/, '');
  if (/^---\r?\n/.test(body)) {
    const closing = /\r?\n---[ \t]*(?:\r?\n|$)/.exec(body);
    if (closing === null) throw new HttpError('UPSTREAM_FAILED', 'Skill source has unclosed front matter');
    body = body.slice(closing.index + closing[0].length);
  }
  const normalized = body.trim();
  if (normalized === '') throw new HttpError('UPSTREAM_FAILED', 'Skill source body is empty');
  if (normalized.length > MAX_SKILL_BODY_CHARS) {
    throw new HttpError('UPSTREAM_FAILED', 'Skill source body exceeds 8192 characters');
  }
  return normalized;
}

export function createSkillSourceFetcher(options: SkillSourceFetcherOptions = {}): SkillSourceFetcher {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  return {
    async fetch(value) {
      const url = parseSourceUrl(value);
      const hostname =
        url.hostname.startsWith('[') && url.hostname.endsWith(']')
          ? url.hostname.slice(1, -1)
          : url.hostname;
      let addresses: LookupAddress[];
      try {
        addresses = await lookup(hostname, { all: true, verbatim: true });
      } catch {
        throw new HttpError('UPSTREAM_FAILED', 'Skill source host could not be resolved');
      }
      if (addresses.length === 0) throw new HttpError('UPSTREAM_FAILED', 'Skill source host has no address');
      if (addresses.some((entry) => isBlockedAddress(entry.address))) {
        throw new HttpError('VALIDATION', 'Skill source resolves to a private address');
      }
      try {
        return await fetchText(url, addresses, timeoutMs, maxBytes);
      } catch (error: unknown) {
        if (error instanceof HttpError) throw error;
        if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
          throw new HttpError('UPSTREAM_FAILED', 'Skill source request timed out');
        }
        throw new HttpError('UPSTREAM_FAILED', 'Skill source request failed');
      }
    },
  };
}
