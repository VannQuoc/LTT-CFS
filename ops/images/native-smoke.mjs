import assert from 'node:assert/strict';
import uws from 'uWebSockets.js';
import sharp from 'sharp';
import argon2 from 'argon2';
import ort from 'onnxruntime-node';

const socket = await new Promise((resolve, reject) => {
  uws
    .App()
    .get('/', (response) => response.end('ok'))
    .listen('127.0.0.1', 0, (listener) => {
      if (listener) resolve(listener);
      else reject(new Error('uWebSockets.js failed to listen'));
    });
});
try {
  const port = uws.us_socket_local_port(socket);
  assert.equal(await (await fetch('http://127.0.0.1:' + port)).text(), 'ok');
} finally {
  uws.us_listen_socket_close(socket);
}

const image = await sharp({
  create: { width: 1, height: 1, channels: 3, background: 'red' },
})
  .png()
  .toBuffer();
assert.equal((await sharp(image).metadata()).format, 'png');
assert(
  await argon2.verify(await argon2.hash('runtime smoke'), 'runtime smoke'),
);

// ONNX ModelProto (IR 8, opset 13), single float Identity node.
const model = Buffer.from(
  '08084202100d3a370a100a017812017922084964656e746974791201675a0f0a0178120a0a08080112040a020801620f0a0179120a0a08080112040a020801',
  'hex',
);
const session = await ort.InferenceSession.create(model, {
  executionProviders: ['cpu'],
  intraOpNumThreads: 1,
  interOpNumThreads: 1,
});
try {
  const output = await session.run({ x: new ort.Tensor('float32', [42], [1]) });
  assert.deepEqual([...output.y.data], [42]);
} finally {
  await session.release();
}
console.log('Native smoke passed for Node ' + process.version);
