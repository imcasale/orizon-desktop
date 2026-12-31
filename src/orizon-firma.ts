/*
Copyright (c) 2026 Orizon.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// Orizon: checks that a file was signed with the key of the Orizon packages (orizon.asc, the same key that signs
// the deb, rpm, pacman and Flatpak repositories). The private key never leaves the computer that makes the
// releases, so somebody who got into the web server could not send out an update of their own.
// Only what that key uses is supported: OpenPGP version 4, RSA, SHA-256 or SHA-512, detached binary signature.

import { createHash, createPublicKey, verify, type KeyObject } from "node:crypto";

/** Fingerprint of the key: a different orizon.asc next to the app is refused. */
const FINGERPRINT = "DCD12B0D07D128AF40015AC4690D189F110EBE60";

interface IPacket {
    tag: number;
    body: Buffer;
}

/** The first OpenPGP packet in the data. */
function firstPacket(data: Buffer): IPacket {
    const head = data[0];
    if (data.length < 3 || !(head & 0x80)) throw new Error("not an OpenPGP file");
    let tag: number;
    let start: number;
    let length: number;
    if (head & 0x40) {
        tag = head & 0x3f;
        const l = data[1];
        if (l < 192) [start, length] = [2, l];
        else if (l < 224) [start, length] = [3, ((l - 192) << 8) + data[2] + 192];
        else if (l === 255) [start, length] = [6, data.readUInt32BE(2)];
        else throw new Error("partial packets are not supported");
    } else {
        tag = (head >> 2) & 0x0f;
        const kind = head & 3;
        if (kind === 0) [start, length] = [2, data[1]];
        else if (kind === 1) [start, length] = [3, data.readUInt16BE(1)];
        else if (kind === 2) [start, length] = [5, data.readUInt32BE(1)];
        else throw new Error("packets without a length are not supported");
    }
    if (start + length > data.length) throw new Error("the packet is cut short");
    return { tag, body: data.subarray(start, start + length) };
}

/** Reads a multiprecision integer and returns it with the position after it. */
function readInteger(data: Buffer, at: number): [Buffer, number] {
    const end = at + 2 + ((data.readUInt16BE(at) + 7) >> 3);
    if (end > data.length) throw new Error("the number is cut short");
    return [data.subarray(at + 2, end), end];
}

function removeArmor(text: string): Buffer {
    const match = /-----BEGIN PGP PUBLIC KEY BLOCK-----\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]+?)-----END PGP/.exec(text);
    if (!match) throw new Error("not a public key");
    // the line that starts with = is only a checksum of the text
    const lines = match[1].split(/\r?\n/).filter((line) => line && !line.startsWith("="));
    return Buffer.from(lines.join(""), "base64");
}

function readKey(armored: string, fingerprint: string): { key: KeyObject; size: number } {
    const { tag, body } = firstPacket(removeArmor(armored));
    if (tag !== 6 || body[0] !== 4 || body[5] !== 1) throw new Error("unexpected kind of key");
    const head = Buffer.from([0x99, body.length >> 8, body.length & 0xff]);
    const found = createHash("sha1").update(head).update(body).digest("hex").toUpperCase();
    if (found !== fingerprint) throw new Error(`unexpected key ${found}`);
    const [n, afterN] = readInteger(body, 6);
    const [e] = readInteger(body, afterN);
    const jwk = { kty: "RSA", n: n.toString("base64url"), e: e.toString("base64url") };
    return { key: createPublicKey({ key: jwk, format: "jwk" }), size: n.length };
}

/**
 * Throws unless `signature` is a valid signature of `data` made with the Orizon key.
 * @param data - the signed file
 * @param signature - its detached signature, as written by `gpg --detach-sign`
 * @param armoredKey - the text of orizon.asc
 */
export function checkSignature(
    data: Buffer,
    signature: Buffer,
    armoredKey: string,
    fingerprint: string = FINGERPRINT,
): void {
    const { key, size } = readKey(armoredKey, fingerprint);
    const { tag, body } = firstPacket(signature);
    // version 4, signature of a file, RSA
    if (tag !== 2 || body[0] !== 4 || body[1] !== 0 || body[2] !== 1) throw new Error("unexpected kind of signature");
    const hash = ({ 8: "sha256", 10: "sha512" } as Record<number, string>)[body[3]];
    if (!hash) throw new Error("unexpected hash in the signature");
    const hashedEnd = 6 + body.readUInt16BE(4);
    const unhashedEnd = hashedEnd + 2 + body.readUInt16BE(hashedEnd);
    const [number] = readInteger(body, unhashedEnd + 2);
    if (number.length > size) throw new Error("the signature is too long");
    const padded = Buffer.concat([Buffer.alloc(size - number.length), number]);
    const trailer = Buffer.alloc(6);
    trailer.writeUInt16BE(0x04ff, 0);
    trailer.writeUInt32BE(hashedEnd, 2);
    const signed = Buffer.concat([data, body.subarray(0, hashedEnd), trailer]);
    if (!verify(hash, signed, key, padded)) throw new Error("the signature is not valid");
}
