import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { Mp3Encoder } = await import(pathToFileURL(path.resolve('.tools/node_modules/@breezystack/lamejs/dist/lamejs.js')).href);
function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not RIFF wav');
  let pos = 12, fmt = null, data = null;
  while (pos + 8 <= b.length) {
    const id = b.toString('ascii', pos, pos + 4);
    const size = b.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      fmt = { format: b.readUInt16LE(body), channels: b.readUInt16LE(body + 2), sampleRate: b.readUInt32LE(body + 4), bits: b.readUInt16LE(body + 14) };
    } else if (id === 'data') {
      data = b.subarray(body, body + size);
      break;
    }
    pos = body + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('missing fmt/data');
  const bytesPerSample = fmt.bits / 8;
  const frames = Math.floor(data.length / (bytesPerSample * fmt.channels));
  const samples = new Int16Array(frames);
  for (let f = 0; f < frames; f++) {
    let acc = 0;
    for (let c = 0; c < fmt.channels; c++) {
      const off = (f * fmt.channels + c) * bytesPerSample;
      let v;
      if (fmt.format === 3 && fmt.bits === 32) v = data.readFloatLE(off);
      else if (fmt.bits === 16) v = data.readInt16LE(off) / 32768;
      else if (fmt.bits === 24) v = (data.readIntLE(off, 3)) / 8388608;
      else throw new Error('unsupported wav format ' + JSON.stringify(fmt));
      acc += Math.max(-1, Math.min(1, v));
    }
    samples[f] = Math.round(Math.max(-1, Math.min(1, acc / fmt.channels)) * 32767);
  }
  return { sampleRate: fmt.sampleRate, samples };
}

function encodeMp3(slice, sampleRate, kbps = 96) {
  const enc = new Mp3Encoder(1, sampleRate, kbps);
  const out = [];
  for (let i = 0; i < slice.length; i += 1152) {
    const chunk = slice.subarray(i, Math.min(slice.length, i + 1152));
    const buf = enc.encodeBuffer(chunk);
    if (buf && buf.length) out.push(Buffer.from(buf));
  }
  const end = enc.flush();
  if (end && end.length) out.push(Buffer.from(end));
  const mp3 = Buffer.concat(out);
  if (mp3.length < 300) throw new Error('mp3 too small');
  return mp3;
}

const base = '3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game/assets';
const foley = readWav(path.join(base, 'foley.wav'));
console.log('foley sampleRate', foley.sampleRate, 'frames', foley.samples.length);
const rateScale = foley.sampleRate / 24000;
const cuts = [
  ['sfx-swing', 205776, 2328],
  ['sfx-hit', 0, 4032],
  ['sfx-break', 12456, 10800],
  ['sfx-finish', 213384, 14160],
  ['sfx-strain', 236424, 12720],
  ['sfx-crash', 249264, 29280],
];
const manifest = [];
for (const [id, startSample, lenSample] of cuts) {
  const s0 = Math.round(startSample * rateScale), n = Math.round(lenSample * rateScale);
  const slice = foley.samples.slice(s0, s0 + n);
  // tiny fade in/out to avoid clicks
  const fi = Math.min(slice.length, Math.round(foley.sampleRate * 0.005));
  const fo = Math.min(slice.length, Math.round(foley.sampleRate * 0.03));
  for (let i = 0; i < fi; i++) slice[i] = Math.round(slice[i] * (i / fi));
  for (let i = 0; i < fo; i++) slice[slice.length - 1 - i] = Math.round(slice[slice.length - 1 - i] * (i / fo));
  const mp3 = encodeMp3(slice, foley.sampleRate, 96);
  const file = `research-cache/sfx-out/${id}.mp3`;
  fs.writeFileSync(file, mp3);
  manifest.push({ id, file, bytes: mp3.length, seconds: +(n / foley.sampleRate).toFixed(3), head: mp3.subarray(0, 3).toString('hex') });
}
console.log(JSON.stringify(manifest, null, 2));

